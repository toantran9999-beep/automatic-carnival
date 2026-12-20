"use client";

import { useRef } from "react";
import { Loader2, Sparkles, Upload } from "lucide-react";
import { useGenerateMenuImage } from "@/hooks/use-ai-images";
import { useUploadImage } from "@/hooks/use-uploads";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Hai nút "Tải ảnh" / "Tạo ảnh AI" cho món hoặc danh mục.
 * Ảnh tải lên được máy chủ thu nhỏ sang WebP (normalizeImage) nên chụp thẳng bằng
 * điện thoại cũng được, không phải tự nén.
 *
 * `compact`: chỉ hiện nút dạng chữ, dùng trong menu ⋮ của dòng món.
 */
export function ImageUploadButton({
  currentUrl,
  onUploaded,
  productName,
  description,
  categoryName,
  onGeneratedPrompt,
  uploadType = "menu",
  compact = false,
}: {
  currentUrl?: string | null;
  onUploaded: (url: string) => void;
  productName?: string;
  description?: string;
  categoryName?: string;
  onGeneratedPrompt?: (prompt: string) => void;
  uploadType?: "menu" | "category";
  compact?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadImage = useUploadImage();
  const generateMenuImage = useGenerateMenuImage();
  const canGenerateAiImage = uploadType === "menu" && !!productName?.trim();
  const busy = uploadImage.isPending || generateMenuImage.isPending;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await uploadImage.mutateAsync({ file, type: uploadType });
      onUploaded(result.url);
      toast.success("Đã tải ảnh lên");
    } catch (err: any) {
      toast.error(err.message || "Tải ảnh không được");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleGenerateAiImage = async () => {
    if (!canGenerateAiImage) {
      toast.error("Nhập tên món trước rồi mới tạo ảnh AI");
      return;
    }
    try {
      const result = await generateMenuImage.mutateAsync({
        name: productName!.trim(),
        description: description?.trim() || undefined,
        categoryName: categoryName?.trim() || undefined,
      });
      onUploaded(result.url);
      onGeneratedPrompt?.(result.prompt);
      toast.success("Đã tạo ảnh AI cho món");
    } catch (err: any) {
      toast.error(err.message || "Tạo ảnh AI không được");
    }
  };

  const btn = compact
    ? "inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-foreground hover:text-accent-text disabled:opacity-50"
    : "inline-flex h-11 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";

  return (
    <div className={cn("flex flex-wrap items-center", compact ? "gap-3" : "gap-2")}>
      <button type="button" className={btn} onClick={() => fileRef.current?.click()} disabled={busy}>
        {uploadImage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {uploadImage.isPending ? "Đang tải…" : currentUrl ? "Đổi ảnh" : "Tải ảnh"}
      </button>
      {uploadType === "menu" && (
        <button
          type="button"
          className={btn}
          onClick={handleGenerateAiImage}
          disabled={!canGenerateAiImage || busy}
          title="Tạo ảnh AI từ tên món"
        >
          {generateMenuImage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {generateMenuImage.isPending ? "Đang tạo…" : "Ảnh AI"}
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  );
}
