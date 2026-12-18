import type { Metadata, Viewport } from "next";
import AppearancePreview from "./AppearancePreview";
import "../src/styles/design-tokens.css";
import "../src/styles.css";

export const metadata: Metadata = {
  title: "高陞集团机电维修",
  description: "机电维修现场填报及维修部工作台",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "高陞維修",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#192e4d",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-HK" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <AppearancePreview />
        {children}
      </body>
    </html>
  );
}
