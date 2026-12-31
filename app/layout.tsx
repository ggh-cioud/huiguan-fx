import type { Metadata } from "next";
import "./globals.css";
import "./market-tools.css";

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
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
