package vn.toda.bankbridge;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Cấu hình + hàng đợi + gửi lên máy chủ.
 *
 * Hàng đợi ghi thẳng xuống SharedPreferences chứ KHÔNG giữ trong RAM: Android
 * giết tiến trình nền bất cứ lúc nào, mà mỗi mục nằm đây là một lần khách đã
 * thực sự trả tiền. Mất một mục là một bàn không được dọn.
 */
public final class Bridge {

    private static final String PREFS = "toda_bridge";
    private static final String K_API = "api";
    private static final String K_BRANCH = "branchId";
    private static final String K_KEY = "key";
    private static final String K_PKGS = "pkgs";
    private static final String K_QUEUE = "queue";
    private static final String K_LOG = "log";
    private static final String K_SEEN = "seenPkgs";
    private static final String K_KEYWORDS = "keywords";
    private static final String K_DROPPED = "droppedCount";
    private static final String K_SENT = "recentSentIds";
    /** Nhớ chừng này mã thông báo vừa gửi để không gửi lại khi Android bắn lặp. */
    private static final int MAX_SENT_IDS = 50;

    /**
     * MẶC ĐỊNH ĐỂ TRỐNG = nhận mọi thông báo của app đang theo dõi.
     *
     * Cố ý không đặt sẵn từ khoá: app theo dõi là app NGÂN HÀNG, mọi thông báo
     * của nó đều là việc tiền nong. Đặt sẵn "Số dư TK" mà ngân hàng lại viết câu
     * khác là bộ lọc lặng lẽ chặn đúng thứ mình cần bắt — hỏng kiểu không ai
     * biết vì sao.
     *
     * Chỉ nên điền từ khoá khi theo dõi một app NHẮN TIN (Zalo…), vì khi đó lọc
     * theo tên gói sẽ kéo theo cả tin nhắn riêng tư.
     */
    private static final String DEFAULT_KEYWORDS = "";

    private static final String PATH_BANK_PUSH = "/api/payments/webhooks/bank-push";
    private static final String PATH_PING = "/api/payments/webhooks/bridge-ping";

    private static final int JOB_ID = 8801;
    /** Chặn hàng đợi phình vô hạn khi máy chủ chết dài ngày. */
    private static final int MAX_QUEUE = 200;
    private static final int MAX_LOG = 20;

    private static final Object LOCK = new Object();

    /**
     * MỘT luồng duy nhất được đẩy hàng đợi.
     *
     * ⚠️ Rà 15/12/2026: bản 1.1 mở `new Thread(flush)` cho MỖI thông báo, mà
     * Android hay bắn `onNotificationPosted` hai lần cho cùng một thông báo → hai
     * luồng cùng đọc mục đầu, cùng gửi (171 lượt gửi đôi trong 30 ngày), rồi mỗi
     * luồng `remove(0)` một lần → khi hai lượt chuyển khoản về sát nhau, luồng thứ
     * hai xoá luôn mục CHƯA GỬI đứng sau. Xếp hàng một luồng thì hết cả hai.
     */
    private static final ExecutorService FLUSHER = Executors.newSingleThreadExecutor();

    /** Báo kết quả sau khi đẩy xong (chạy trên luồng đẩy, KHÔNG phải luồng giao diện). */
    public interface Done {
        void run(boolean drained);
    }

    private Bridge() {
    }

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ---------------------------------------------------------------- cấu hình

    /**
     * Nạp chuỗi cấu hình chép từ trang Cài đặt → Chi nhánh (base64 của JSON).
     * Trả về null nếu chuỗi hỏng, để màn hình chính báo lỗi thay vì lưu bừa.
     */
    public static String applyConfigBlob(Context ctx, String blob) {
        try {
            String json = new String(Base64.decode(blob.trim(), Base64.DEFAULT), StandardCharsets.UTF_8);
            JSONObject o = new JSONObject(json);
            String api = o.optString("api", "").replaceAll("/+$", "");
            String branchId = o.optString("branchId", "");
            String key = o.optString("key", "");
            if (api.isEmpty() || branchId.isEmpty() || key.isEmpty()) return null;

            StringBuilder pkgs = new StringBuilder();
            JSONArray arr = o.optJSONArray("pkgs");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    if (pkgs.length() > 0) pkgs.append(",");
                    pkgs.append(arr.optString(i, "").trim());
                }
            }
            if (pkgs.length() == 0) pkgs.append("com.VCB");

            prefs(ctx).edit()
                    .putString(K_API, api)
                    .putString(K_BRANCH, branchId)
                    .putString(K_KEY, key)
                    .putString(K_PKGS, pkgs.toString())
                    .apply();
            return api;
        } catch (Exception e) {
            return null;
        }
    }

    public static boolean isConfigured(Context ctx) {
        SharedPreferences p = prefs(ctx);
        return !p.getString(K_API, "").isEmpty()
                && !p.getString(K_BRANCH, "").isEmpty()
                && !p.getString(K_KEY, "").isEmpty();
    }

    public static String apiUrl(Context ctx) {
        return prefs(ctx).getString(K_API, "");
    }

    /**
     * Tên gói app ngân hàng được phép gửi đi.
     *
     * Đây là hàng rào riêng tư: mọi thông báo KHÁC trên máy — tin nhắn, Zalo,
     * ảnh — không bao giờ rời khỏi điện thoại.
     */
    public static String[] allowedPackages(Context ctx) {
        String raw = prefs(ctx).getString(K_PKGS, "com.VCB");
        String[] parts = raw.split(",");
        for (int i = 0; i < parts.length; i++) parts[i] = parts[i].trim();
        return parts;
    }

    /**
     * Đổi danh sách app theo dõi ngay trên điện thoại.
     *
     * Có cái này để lúc phát hiện tên gói ngân hàng khác dự đoán thì sửa tại chỗ,
     * khỏi phải quay về máy tính tạo lại khóa rồi dán lại chuỗi cấu hình.
     */
    public static void setAllowedPackages(Context ctx, String csv) {
        prefs(ctx).edit().putString(K_PKGS, csv == null ? "" : csv.trim()).apply();
    }

    public static boolean isAllowedPackage(Context ctx, String pkg) {
        if (pkg == null) return false;
        for (String allowed : allowedPackages(ctx)) {
            if (!allowed.isEmpty() && allowed.equalsIgnoreCase(pkg)) return true;
        }
        return false;
    }

    // ---------------------------------------------------------------- hàng đợi

    /**
     * Mã nhận diện một thông báo theo NỘI DUNG (không tính giờ đăng), giống cách
     * máy chủ chống trùng: Android đăng lại/cập nhật cùng một thông báo thì mã
     * y hệt.
     */
    static String contentId(JSONObject item) {
        String raw = item.optString("packageName") + "|" + item.optString("title") + "|"
                + item.optString("text") + "|" + item.optString("bigText") + "|"
                + item.optString("textLines");
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 12; i++) sb.append(String.format("%02x", h[i]));
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(raw.hashCode());
        }
    }

    /**
     * @return false nếu thông báo này đã nằm trong hàng đợi hoặc vừa gửi xong —
     * Android bắn lặp, gửi lại chỉ tổ thêm một lượt "already_paid" trên máy chủ.
     */
    public static boolean enqueue(Context ctx, JSONObject item) {
        synchronized (LOCK) {
            String id = contentId(item);
            try {
                item.put("id", id);
            } catch (Exception ignored) {
            }
            JSONArray queue = readArray(ctx, K_QUEUE);
            for (int i = 0; i < queue.length(); i++) {
                JSONObject q = queue.optJSONObject(i);
                if (q != null && id.equals(q.optString("id"))) return false;
            }
            JSONArray sent = readArray(ctx, K_SENT);
            for (int i = 0; i < sent.length(); i++) {
                if (id.equals(sent.optString(i))) return false;
            }
            queue.put(item);
            // Bỏ mục cũ nhất khi tràn — mục cũ nhất cũng là mục ít cứu được nhất
            // (phiếu đã quá hạn 60 phút thì máy chủ cũng từ chối).
            while (queue.length() > MAX_QUEUE) queue.remove(0);
            writeArray(ctx, K_QUEUE, queue);
            return true;
        }
    }

    /** Đẩy hàng đợi trên luồng đẩy duy nhất. Gọi bao nhiêu lần cũng chỉ xếp hàng. */
    public static void flushAsync(Context ctx) {
        flushAsync(ctx, null);
    }

    public static void flushAsync(Context ctx, Done done) {
        final Context app = ctx.getApplicationContext();
        FLUSHER.execute(() -> {
            boolean drained = false;
            try {
                drained = flush(app);
            } catch (Exception e) {
                log(app, "Lỗi đẩy hàng đợi: " + e.getMessage());
            }
            if (done != null) {
                try {
                    done.run(drained);
                } catch (Exception ignored) {
                }
            }
        });
    }

    public static int queueSize(Context ctx) {
        synchronized (LOCK) {
            return readArray(ctx, K_QUEUE).length();
        }
    }

    /**
     * Đẩy hết hàng đợi. Gặp mục nào gửi hỏng thì DỪNG và giữ nguyên phần còn
     * lại — thường là mất mạng hoặc máy chủ sập, cố thêm chỉ tốn pin.
     *
     * ⚠️ Chỉ gọi từ luồng đẩy (`flushAsync`). Gọi thẳng từ luồng khác là quay lại
     * đúng lỗi gửi đôi/xoá nhầm của bản 1.1.
     *
     * @return true nếu đã đẩy sạch.
     */
    private static boolean flush(Context ctx) {
        if (!isConfigured(ctx)) return false;
        while (true) {
            JSONObject head;
            synchronized (LOCK) {
                JSONArray queue = readArray(ctx, K_QUEUE);
                if (queue.length() == 0) return true;
                head = queue.optJSONObject(0);
                if (head == null) {
                    queue.remove(0);
                    writeArray(ctx, K_QUEUE, queue);
                    continue;
                }
            }

            int code = postWithRetry(ctx, head);
            if (code >= 200 && code < 300) {
                synchronized (LOCK) {
                    // Xoá ĐÚNG mục vừa gửi, không xoá theo vị trí: trong lúc gửi
                    // hàng đợi có thể đã đổi (tràn MAX_QUEUE bỏ mục đầu…).
                    String sentStr = head.toString();
                    JSONArray queue = readArray(ctx, K_QUEUE);
                    for (int i = 0; i < queue.length(); i++) {
                        JSONObject q = queue.optJSONObject(i);
                        if (q != null && sentStr.equals(q.toString())) {
                            queue.remove(i);
                            break;
                        }
                    }
                    writeArray(ctx, K_QUEUE, queue);
                    String id = head.optString("id");
                    if (!id.isEmpty()) {
                        JSONArray sent = readArray(ctx, K_SENT);
                        sent.put(id);
                        while (sent.length() > MAX_SENT_IDS) sent.remove(0);
                        writeArray(ctx, K_SENT, sent);
                    }
                }
                log(ctx, "Đã gửi: " + shorten(head.optString("text")));
            } else {
                // 401 cũng giữ lại: sai khóa là lỗi cấu hình, sửa xong phải đẩy
                // được hết chỗ tiền đã nhận chứ không được vứt đi.
                log(ctx, "Gửi hỏng (" + (code == 0 ? "mất mạng" : "HTTP " + code)
                        + "), còn " + queueSize(ctx) + " chờ");
                scheduleRetry(ctx);
                return false;
            }
        }
    }

    /**
     * Thử gửi vài lần ngay tại chỗ trước khi bỏ vào hàng đợi chờ lượt sau.
     *
     * ⚠️ Vì sao cần: ngày 31/07 một giao dịch 18.000đ nằm kẹt **23 phút** — lần
     * gửi đầu hỏng do chập mạng, rồi JobScheduler của Android KHÔNG chạy (MIUI
     * bóp tiến trình nền rất mạnh), mãi tới khi có thông báo kế tiếp kích hoạt
     * mới đẩy đi được. Trong lúc đó thu ngân đã phải bấm tay.
     *
     * Chập mạng vài giây là chuyện thường ở quán, nên thử lại ngay tại đây chữa
     * được gần hết. Hàng đợi + JobScheduler vẫn giữ làm lớp cuối.
     */
    private static int postWithRetry(Context ctx, JSONObject item) {
        final int[] chos = {0, 2_000, 5_000, 10_000};
        int code = 0;
        for (int cho : chos) {
            if (cho > 0) {
                try {
                    Thread.sleep(cho);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
            code = post(ctx, PATH_BANK_PUSH, item);
            if (code >= 200 && code < 300) return code;
            // Sai khóa thì thử lại bao nhiêu lần cũng vậy — để dành cho lượt sau,
            // sau khi người dùng sửa cấu hình.
            if (code == 401) return code;
        }
        return code;
    }

    /** @return mã HTTP, hoặc 0 nếu không nối được. */
    private static int post(Context ctx, String path, JSONObject item) {
        SharedPreferences p = prefs(ctx);
        HttpURLConnection conn = null;
        try {
            URL url = new URL(p.getString(K_API, "") + path);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("X-Toda-Branch", p.getString(K_BRANCH, ""));
            conn.setRequestProperty("X-Toda-Bridge-Key", p.getString(K_KEY, ""));
            OutputStream os = conn.getOutputStream();
            os.write(item.toString().getBytes(StandardCharsets.UTF_8));
            os.flush();
            os.close();
            return conn.getResponseCode();
        } catch (Exception e) {
            return 0;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // ---------------------------------------------------------------- nhịp thở

    /**
     * Báo về máy chủ "tôi còn sống".
     *
     * ⚠️ Vì sao phải có: cầu nối chỉ lên tiếng khi có tiền vào, nên **im vì chết**
     * và **im vì vắng khách** nhìn y hệt nhau. Ngày 04/08/2026 nó im 9 tiếng liền
     * (12:51 → 21:38), hai lượt chuyển khoản lúc 20:40 phải bấm tay mà không ai
     * biết là app đã hỏng.
     *
     * Cố ý KHÔNG thử lại: nhịp sau cách đây 5 phút, đó chính là lần thử lại. Nằm
     * đợi 17 giây trong `postWithRetry` chỉ để báo còn sống là tốn pin vô ích.
     *
     * Cũng cố ý KHÔNG ghi nhật ký khi thành công — mỗi 5 phút một dòng thì vòng
     * nhật ký 20 dòng sẽ đẩy trôi hết mọi thứ đáng đọc.
     */
    public static boolean sendHeartbeat(Context ctx) {
        if (!isConfigured(ctx)) return false;
        try {
            JSONObject beat = new JSONObject();
            beat.put("appVersion", appVersion(ctx));
            beat.put("queueSize", queueSize(ctx));
            beat.put("listenerOk", hasNotificationAccess(ctx));
            putDeviceState(ctx, beat);
            String bankPkg = allowedPackages(ctx)[0];
            if (Build.VERSION.SDK_INT >= 23 && !bankPkg.isEmpty()) {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                if (pm != null) beat.put("bankAppBatteryExempt", pm.isIgnoringBatteryOptimizations(bankPkg));
            }
            int code = post(ctx, PATH_PING, beat);
            if (code == 401) log(ctx, "Nhịp thở bị từ chối: sai khóa cầu nối");
            return code >= 200 && code < 300;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Tình trạng máy lúc này: đang sạc không, có đang ngủ sâu (Doze) không, có
     * bật tiết kiệm pin không, đang dùng mạng gì.
     *
     * Vì sao cần: rà 15/12/2026 thấy 12% thông báo VCB tới điện thoại trễ hơn 1
     * phút (buổi tối tới 30%). Khúc đó nằm giữa VCB và app DigiBiz, code mình
     * không với tới. Gắn tình trạng máy vào từng gói thì mới biết trễ là do máy
     * ngủ/hãm pin (chữa bằng cài đặt) hay do phía VCB (đành chịu).
     */
    public static void putDeviceState(Context ctx, JSONObject o) {
        try {
            Intent bat = ctx.getApplicationContext()
                    .registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (bat != null) {
                int plugged = bat.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                o.put("charging", plugged != 0);
                int level = bat.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = bat.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (level >= 0 && scale > 0) o.put("battery", Math.round(level * 100f / scale));
            }
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                o.put("powerSave", pm.isPowerSaveMode());
                if (Build.VERSION.SDK_INT >= 23) o.put("deviceIdle", pm.isDeviceIdleMode());
            }
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkInfo ni = cm == null ? null : cm.getActiveNetworkInfo();
            o.put("net", ni == null || !ni.isConnected() ? "none"
                    : ni.getType() == ConnectivityManager.TYPE_WIFI ? "wifi" : "cell");
        } catch (Exception ignored) {
        }
    }

    public static String appVersion(Context ctx) {
        try {
            return ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    /**
     * Có quyền đọc thông báo chưa.
     *
     * Phải tự đọc danh sách của hệ thống vì Android không cho hỏi quyền này bằng
     * hộp thoại như quyền thường.
     */
    public static boolean hasNotificationAccess(Context ctx) {
        try {
            String enabled = android.provider.Settings.Secure.getString(
                    ctx.getContentResolver(), "enabled_notification_listeners");
            return enabled != null && enabled.contains(ctx.getPackageName());
        } catch (Exception e) {
            return false;
        }
    }

    /** Hẹn thử lại khi có mạng trở lại. */
    public static void scheduleRetry(Context ctx) {
        try {
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(ctx, RetryJobService.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .setMinimumLatency(30_000)
                    .setOverrideDeadline(15 * 60_000)
                    .build();
            js.schedule(job);
        } catch (Exception ignored) {
        }
    }

    // ------------------------------------------------------------- lọc nội dung

    /** Bỏ dấu + thường hoá để so từ khoá không phụ thuộc cách gõ. */
    private static String flatten(String s) {
        if (s == null) return "";
        String n = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "");
        return n.replace('đ', 'd').replace('Đ', 'D').toLowerCase();
    }

    public static String keywords(Context ctx) {
        return prefs(ctx).getString(K_KEYWORDS, DEFAULT_KEYWORDS);
    }

    public static void setKeywords(Context ctx, String csv) {
        prefs(ctx).edit().putString(K_KEYWORDS, csv == null ? "" : csv.trim()).apply();
    }

    /**
     * Thông báo có phải tin báo biến động số dư không.
     *
     * Đây là hàng rào riêng tư QUAN TRỌNG NHẤT khi ngân hàng báo qua Zalo: lọc
     * theo tên gói là cả tin nhắn cá nhân cũng lọt lên máy chủ. Để trống danh
     * sách từ khoá = nhận hết, chỉ nên làm khi app theo dõi đúng là app ngân hàng.
     */
    public static boolean matchesKeywords(Context ctx, String text) {
        String raw = keywords(ctx);
        if (raw == null || raw.trim().isEmpty()) return true;
        String flat = flatten(text);
        for (String kw : raw.split(",")) {
            String k = flatten(kw.trim());
            if (!k.isEmpty() && flat.contains(k)) return true;
        }
        return false;
    }

    public static void noteDropped(Context ctx) {
        prefs(ctx).edit().putInt(K_DROPPED, prefs(ctx).getInt(K_DROPPED, 0) + 1).apply();
    }

    public static int droppedCount(Context ctx) {
        return prefs(ctx).getInt(K_DROPPED, 0);
    }

    // ------------------------------------------------- app đã thấy nhưng bỏ qua

    /**
     * Ghi lại TÊN GÓI của thông báo bị bỏ qua, kèm số lần.
     *
     * Đây là công cụ chẩn đoán chính: đoán sai tên gói app ngân hàng thì app im
     * lặng không làm gì, không cách nào biết vì sao. Nhìn danh sách này là thấy
     * ngay app ngân hàng đang mang tên gói nào mà điền cho đúng.
     *
     * Chỉ giữ TÊN GÓI, tuyệt đối không giữ nội dung — và không bao giờ gửi đi
     * đâu cả, chỉ hiện trên màn hình máy anh.
     */
    public static void noteIgnoredPackage(Context ctx, String pkg) {
        if (pkg == null || pkg.isEmpty()) return;
        synchronized (LOCK) {
            try {
                JSONObject seen = new JSONObject(prefs(ctx).getString(K_SEEN, "{}"));
                if (seen.length() >= 40 && !seen.has(pkg)) return; // chặn phình vô hạn
                seen.put(pkg, seen.optInt(pkg, 0) + 1);
                prefs(ctx).edit().putString(K_SEEN, seen.toString()).apply();
            } catch (Exception ignored) {
            }
        }
    }

    public static String ignoredPackagesText(Context ctx) {
        synchronized (LOCK) {
            try {
                JSONObject seen = new JSONObject(prefs(ctx).getString(K_SEEN, "{}"));
                if (seen.length() == 0) return "(chưa thấy thông báo nào từ app khác)";
                StringBuilder sb = new StringBuilder();
                java.util.Iterator<String> it = seen.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    if (sb.length() > 0) sb.append("\n");
                    sb.append("• ").append(k).append("  (").append(seen.optInt(k)).append(" lần)");
                }
                return sb.toString();
            } catch (Exception e) {
                return "(lỗi đọc)";
            }
        }
    }

    public static void clearIgnoredPackages(Context ctx) {
        prefs(ctx).edit().remove(K_SEEN).apply();
    }

    // ---------------------------------------------------------------- nhật ký

    public static void log(Context ctx, String line) {
        synchronized (LOCK) {
            JSONArray log = readArray(ctx, K_LOG);
            log.put(android.text.format.DateFormat.format("HH:mm:ss", System.currentTimeMillis())
                    + "  " + line);
            while (log.length() > MAX_LOG) log.remove(0);
            writeArray(ctx, K_LOG, log);
        }
    }

    public static String logText(Context ctx) {
        synchronized (LOCK) {
            JSONArray log = readArray(ctx, K_LOG);
            StringBuilder sb = new StringBuilder();
            for (int i = log.length() - 1; i >= 0; i--) sb.append(log.optString(i)).append("\n");
            return sb.length() == 0 ? "(chưa có gì)" : sb.toString();
        }
    }

    public static void clearLog(Context ctx) {
        prefs(ctx).edit().remove(K_LOG).apply();
    }

    // ---------------------------------------------------------------- tiện ích

    private static JSONArray readArray(Context ctx, String key) {
        try {
            return new JSONArray(prefs(ctx).getString(key, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static void writeArray(Context ctx, String key, JSONArray arr) {
        prefs(ctx).edit().putString(key, arr.toString()).apply();
    }

    private static String shorten(String s) {
        if (s == null) return "";
        return s.length() <= 60 ? s : s.substring(0, 60) + "…";
    }
}
