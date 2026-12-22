export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    // min-h-dvh + tự cuộn: bàn phím điện thoại bật lên vẫn kéo được tới nút Đăng nhập.
    <main
      className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-6"
      style={{
        paddingTop: "max(1.5rem, env(safe-area-inset-top))",
        paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
      }}
    >
      {children}
    </main>
  );
}
