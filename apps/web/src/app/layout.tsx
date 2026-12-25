import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { Toaster } from "sonner";
import { applyAccentTokens } from "@/lib/accent-tokens";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "TODA POS",
  description: "He thong POS nha hang cho van hanh, bep va thanh toan",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TODA POS",
  },
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  // Nâu espresso — màu thanh trạng thái, khớp nền biểu tượng và manifest
  themeColor: "#2e211a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            // Mặc định 'light' + '#07494c' phải khớp stores/theme-store.ts.
            __html: `(function(){var e=document.documentElement;try{var t=localStorage.getItem('toda_theme')||'light';var a=localStorage.getItem('toda_accent')||'#07494c';e.classList.add(t);(${applyAccentTokens.toString()})(e,a,t==='dark');var m=navigator.userAgent.match(/Chrome\\/(\\d+)/);if(m&&+m[1]<100){e.classList.add('legacy-webview');}}catch(x){e.classList.add('light');}})();`,
          }}
        />
      </head>
      <body className={beVietnamPro.className}>
        <Providers>
          {children}
          <Toaster position="top-right" richColors />
        </Providers>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
