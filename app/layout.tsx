import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 新闻站",
  description: "每日 AI 新闻总结、分类与检索"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
