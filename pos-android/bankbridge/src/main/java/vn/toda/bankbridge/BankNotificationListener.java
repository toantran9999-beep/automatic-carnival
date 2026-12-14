package vn.toda.bankbridge;

import android.app.Notification;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Đọc thông báo đẩy của app ngân hàng rồi chuyển NGUYÊN VĂN về máy chủ.
 *
 * Cố ý KHÔNG bóc tách số tiền hay mã đơn ở đây: ngân hàng đổi câu chữ thì chỉ
 * phải sửa regex trên máy chủ rồi deploy, khỏi build lại APK và cài tay lên máy
 * chủ quán. Việc duy nhất của điện thoại là chuyển tiếp và thử lại.
 */
public class BankNotificationListener extends NotificationListenerService {

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || sbn.getNotification() == null) return;

            String pkg = sbn.getPackageName();
            // Hàng rào riêng tư: thông báo của app khác không bao giờ rời máy.
            // Chỉ ghi lại TÊN GÓI ở máy để còn biết app ngân hàng tên là gì —
            // đoán sai tên gói thì app im lặng không làm gì và không ai hiểu vì sao.
            if (!Bridge.isAllowedPackage(this, pkg)) {
                Bridge.noteIgnoredPackage(this, pkg);
                return;
            }

            Bundle extras = sbn.getNotification().extras;
            if (extras == null) return;

            String title = str(extras.getCharSequence(Notification.EXTRA_TITLE));
            String text = str(extras.getCharSequence(Notification.EXTRA_TEXT));
            // bigText hay chứa BẢN ĐẦY ĐỦ trong khi `text` chỉ là dòng rút gọn
            // hiện ngoài màn khoá — thiếu nó là mất luôn mã TODA-…
            String bigText = str(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));

            JSONArray lineArr = new JSONArray();
            CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null) {
                for (CharSequence line : lines) lineArr.put(str(line));
            }

            String all = title + " " + text + " " + bigText + " " + lineArr.toString();

            /*
             * Hàng rào riêng tư quan trọng nhất. Ngân hàng báo qua Zalo nên app
             * theo dõi là Zalo — nếu chỉ lọc theo tên gói thì MỌI tin nhắn riêng
             * tư cũng bị đẩy lên máy chủ. Không khớp từ khoá là dừng ngay tại
             * đây, không ghi nội dung đi đâu cả.
             */
            if (!Bridge.matchesKeywords(this, all)) {
                Bridge.noteDropped(this);
                return;
            }

            JSONObject item = new JSONObject();
            item.put("packageName", pkg);
            item.put("postedAt", sbn.getPostTime());
            item.put("title", title);
            item.put("text", text);
            item.put("bigText", bigText);
            if (lineArr.length() > 0) item.put("textLines", lineArr);
            // Chẩn đoán trễ (bản 1.2): `when` là mốc app ngân hàng tự gắn cho thông
            // báo, `postedAt` là lúc hệ thống đăng nó lên máy. Đem hai mốc này so
            // với giờ VCB ghi trong nội dung thì biết trễ nằm ở VCB hay ở máy.
            item.put("when", sbn.getNotification().when);
            Bridge.putDeviceState(this, item);

            // Android hay bắn lặp cùng một thông báo — trùng thì thôi, khỏi gửi đôi.
            if (Bridge.enqueue(this, item)) Bridge.flushAsync(this);
        } catch (Exception e) {
            Bridge.log(this, "Lỗi đọc thông báo: " + e.getMessage());
        }
    }

    /**
     * Android hay tự ngắt trình nghe thông báo (cập nhật app, dọn RAM, trình
     * tiết kiệm pin của hãng). KHÔNG gọi requestRebind là app chết câm: không
     * báo lỗi gì cả, chỉ đơn giản là không đơn nào tự chốt nữa.
     */
    @Override
    public void onListenerDisconnected() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            requestRebind(new android.content.ComponentName(this, BankNotificationListener.class));
        }
        Bridge.log(this, "Bị ngắt kết nối — đang xin nối lại");
    }

    @Override
    public void onListenerConnected() {
        Bridge.log(this, "Trình nghe thông báo đã sẵn sàng");
        // Android dựng lại trình nghe cũng là dịp dựng lại dịch vụ nổi: hai thứ
        // này giữ nhau, mất một cái là cái kia kéo về.
        if (Bridge.isConfigured(this)) BridgeService.start(this);
        Bridge.flushAsync(this);
    }

    private static String str(CharSequence cs) {
        return cs == null ? "" : cs.toString();
    }
}
