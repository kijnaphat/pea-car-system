import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./operations-ui.css";
import "./interface-theme.css";
import "./home-reference.css";
import "./components/fleet-bottom-nav.css";
import "./fizz-studio.css";
import { Suspense } from "react"; // ✅ 1. เพิ่มบรรทัดนี้
import GlobalBottomNav from "./components/GlobalBottomNav";

export const metadata: Metadata = {
  title: "FIZZ",
  description: "ระบบจัดการยานพาหนะ PEA",
  applicationName: "FIZZ",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      {
        url: "/favicon.ico?v=8",
        sizes: "16x16 32x32 48x48 64x64",
        type: "image/x-icon",
      },
      {
        url: "/favicon-32x32.png?v=8",
        sizes: "32x32",
        type: "image/png",
      },
    ],
    shortcut: "/favicon.ico?v=8",
    apple: [
      {
        url: "/apple-touch-icon.png?v=8",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "FIZZ",
    statusBarStyle: "default",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f2f3e7",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <body className="antialiased fizz-studio">
        {/* ✅ 2. ครอบ children ด้วย Suspense */}
        <Suspense fallback={<div className="p-10 text-center text-[#242424]">กำลังโหลดระบบ...</div>}>
          {children}
          <GlobalBottomNav />
        </Suspense>
      </body>
    </html>
  );
}
