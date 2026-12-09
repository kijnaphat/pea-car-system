import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./operations-ui.css";
import "./interface-theme.css";
import "./home-reference.css";
import "./components/fleet-bottom-nav.css";
import { Suspense } from "react"; // ✅ 1. เพิ่มบรรทัดนี้
import GlobalBottomNav from "./components/GlobalBottomNav";

export const metadata: Metadata = {
  title: "THAMAKA SMART CAR",
  description: "ระบบจัดการยานพาหนะ PEA",
  applicationName: "THAMAKA SMART CAR",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      {
        url: "/favicon.ico?v=6",
        sizes: "64x64",
        type: "image/x-icon",
      },
      {
        url: "/favicon-32x32.png?v=6",
        sizes: "32x32",
        type: "image/png",
      },
    ],
    shortcut: "/favicon.ico?v=6",
    apple: [
      {
        url: "/apple-touch-icon.png?v=7",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "THAMAKA SMART CAR",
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
  themeColor: "#f6f6f6",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <body className="antialiased">
        {/* ✅ 2. ครอบ children ด้วย Suspense */}
        <Suspense fallback={<div className="p-10 text-center text-[#242424]">กำลังโหลดระบบ...</div>}>
          {children}
          <GlobalBottomNav />
        </Suspense>
      </body>
    </html>
  );
}
