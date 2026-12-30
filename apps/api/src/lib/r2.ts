import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { mkdir, writeFile, readdir, stat, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

/**
 * Kho ảnh Cloudflare R2, KHÔNG bắt buộc. Quán đang để trống các biến này nên ảnh nằm ở đĩa
 * máy chủ (xem `writeLocalOrR2`); điền đủ bốn biến thì ảnh mới sang R2.
 */
const env = process.env;
const R2 = {
  account: env.R2_ACCOUNT_ID ?? "",
  keyId: env.R2_ACCESS_KEY_ID ?? "",
  secret: env.R2_SECRET_ACCESS_KEY ?? "",
  bucket: env.R2_BUCKET_NAME || "restai-images",
  publicUrl: env.R2_PUBLIC_URL ?? "",
};

const THUMB_WIDTH = 320;
/** Cạnh dài nhất của ảnh gốc sau khi chuẩn hoá — đủ nét cho hộp thoại món, không hơn. */
const MAX_IMAGE_EDGE = 1280;

let client: S3Client | undefined;
/** Nối R2 khi thật sự cần tới. */
const s3 = () =>
  (client ??= new S3Client({
    region: "auto",
    endpoint: `https://${R2.account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2.keyId, secretAccessKey: R2.secret },
  }));

async function uploadToR2(Key: string, Body: Uint8Array, ContentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: R2.bucket, Key, Body, ContentType }));
}

export async function existsInR2(key: string): Promise<boolean> {
  try {
    await s3().send(new HeadObjectCommand({ Bucket: R2.bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function readFromR2(key: string): Promise<Uint8Array> {
  const res = await s3().send(new GetObjectCommand({ Bucket: R2.bucket, Key: key }));
  const bytes = await res.Body!.transformToByteArray();
  return bytes;
}

export function hasR2Config(): boolean {
  return !!(R2.account && R2.keyId && R2.secret && R2.publicUrl);
}

function localBaseDir(): string {
  return process.env.LOCAL_UPLOAD_DIR || path.join("apps", "web", "public", "uploads");
}

/** Ghi 1 file vào R2 hoặc đĩa cục bộ (tuỳ cấu hình), trả về URL công khai. */
export async function writeLocalOrR2(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<string> {
  if (hasR2Config()) {
    await uploadToR2(key, body, contentType);
    return `${R2.publicUrl}/${key}`;
  }
  const abs = path.join(localBaseDir(), key);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, body);
  const publicBase = process.env.PUBLIC_UPLOAD_URL || "/uploads";
  return `${publicBase}/${key}`;
}

/** Suy key thumbnail từ key gốc: abc.jpg -> abc.thumb.jpg (giữ nguyên đuôi). */
export function toThumbKey(key: string): string {
  const dot = key.lastIndexOf(".");
  const slash = key.lastIndexOf("/");
  if (dot <= slash) return key;
  return `${key.slice(0, dot)}.thumb${key.slice(dot)}`;
}

export function isThumbKey(key: string): boolean {
  return /\.thumb\.[a-z0-9]+$/i.test(key);
}

/**
 * Chuẩn hoá ảnh TRƯỚC khi lưu: xoay theo EXIF, thu về tối đa 1280px, xuất WebP.
 *
 * ⚠️ Vì sao bắt buộc: ảnh chụp điện thoại là 4032×3024 — khi hiện lên, WebView
 * giải nén ra 4032×3024×4 byte = 47 MB RAM cho MỘT ô 152px. 12 ảnh như vậy từng
 * làm máy POS Android đơ hẳn ở trang thực đơn (19/10/2026). Dung lượng tải chỉ là
 * nửa câu chuyện; thứ giết máy rẻ là RAM giải nén, nên phải cắt CỠ ĐIỂM ẢNH.
 *
 * GIF giữ nguyên (có thể là ảnh động). Lỗi thì trả lại ảnh gốc — thà nặng còn
 * hơn mất ảnh của chủ quán.
 */
export async function normalizeImage(
  body: Uint8Array,
  contentType: string,
): Promise<{ bytes: Uint8Array; contentType: string; ext: string }> {
  if (contentType === "image/gif") return { bytes: body, contentType, ext: "gif" };
  try {
    const bytes = await sharp(body)
      .rotate()
      .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return { bytes, contentType: "image/webp", ext: "webp" };
  } catch (err) {
    console.error("[r2] Chuẩn hoá ảnh thất bại, giữ nguyên ảnh gốc:", err);
    const ext = contentType.split("/")[1]?.replace("jpeg", "jpg") || "bin";
    return { bytes: body, contentType, ext };
  }
}

/** Sinh bản thu nhỏ ~320px, giữ định dạng gốc. Trả về null nếu lỗi (không được làm fail upload gốc). */
export async function generateThumbnail(
  body: Uint8Array,
  contentType: string,
): Promise<{ bytes: Buffer; contentType: string } | null> {
  try {
    const image = sharp(body).resize({ width: THUMB_WIDTH, withoutEnlargement: true });
    if (contentType === "image/png") {
      return { bytes: await image.png().toBuffer(), contentType: "image/png" };
    }
    if (contentType === "image/webp") {
      return { bytes: await image.webp().toBuffer(), contentType: "image/webp" };
    }
    if (contentType === "image/gif") {
      return { bytes: await image.png().toBuffer(), contentType: "image/png" };
    }
    return { bytes: await image.jpeg({ quality: 78 }).toBuffer(), contentType: "image/jpeg" };
  } catch (err) {
    console.error("[r2] Sinh thumbnail thất bại:", err);
    return null;
  }
}

/**
 * Lưu file ảnh: dùng R2 nếu đã cấu hình, ngược lại lưu CỤC BỘ (volume uploads)
 * và phục vụ qua PUBLIC_UPLOAD_URL (Caddy /uploads). Trả về URL công khai.
 * Đồng thời sinh + lưu thêm bản thumbnail ~320px (best-effort, lỗi không fail upload gốc).
 */
export async function storeUpload(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<string> {
  const url = await writeLocalOrR2(key, body, contentType);

  try {
    const thumb = await generateThumbnail(body, contentType);
    if (thumb) {
      await writeLocalOrR2(toThumbKey(key), thumb.bytes, thumb.contentType);
    }
  } catch (err) {
    console.error("[r2] Lưu thumbnail thất bại:", err);
  }

  return url;
}

/** Liệt kê toàn bộ key ảnh đã lưu (R2 hoặc đĩa cục bộ), dùng cho script backfill. */
export async function listAllKeys(): Promise<string[]> {
  if (hasR2Config()) {
    const keys: string[] = [];
    let continuationToken: string | undefined;
    do {
      const res = await s3().send(
        new ListObjectsV2Command({
          Bucket: R2.bucket,
          ContinuationToken: continuationToken,
        }),
      );
      for (const obj of res.Contents ?? []) {
        if (obj.Key) keys.push(obj.Key);
      }
      continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (continuationToken);
    return keys;
  }

  const base = localBaseDir();
  const keys: string[] = [];
  async function walk(dir: string) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(abs);
      } else if (entry.isFile()) {
        keys.push(path.relative(base, abs).split(path.sep).join("/"));
      }
    }
  }
  await walk(base);
  return keys;
}

export async function existsUpload(key: string): Promise<boolean> {
  if (hasR2Config()) {
    return existsInR2(key);
  }
  try {
    await stat(path.join(localBaseDir(), key));
    return true;
  } catch {
    return false;
  }
}

export async function readUpload(key: string): Promise<Uint8Array> {
  if (hasR2Config()) {
    return readFromR2(key);
  }
  return readFile(path.join(localBaseDir(), key));
}
