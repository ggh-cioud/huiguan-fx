import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "./theme";
import { themeInitScript } from "@/lib/theme";
import "./globals.css";
import "./market-tools.css";
import "./theme.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "汇观 FX · 全球汇率看板",
  description: "用中英文查询全球参考汇率，查看历史日线，估算换汇费用并设置本机到价提醒。",
  other: { "huiguan-origin": "huiguan-worker-v1" },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" data-theme="dark" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased"><ThemeProvider>{children}</ThemeProvider></body>
    </html>
  );
}
