import type { Metadata } from "next";
import Sidebar from "@/components/Sidebar";
import ErrorBoundary from "@/components/ErrorBoundary";
import ToastContainer from "@/components/Toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "Socratopia — 苏格拉底实验室",
  description: "苏格拉底式角色扮演学习平台",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>
        <div className="app-shell" style={{ display: "flex", minHeight: "100vh" }}>
          <Sidebar />

          <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
        </div>
        <ToastContainer />
      </body>
    </html>
  );
}
