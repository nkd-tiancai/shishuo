"use client";

import { usePathname } from "next/navigation";
import LastStudied from "@/app/last-studied";

const NAV_ITEMS = [
  {
    href: "/library",
    label: "知识库",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>
      </svg>
    ),
  },
  {
    href: "/",
    label: "课堂",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/>
        <path d="M8 7h6"/><path d="M8 11h8"/><path d="M8 15h5"/>
      </svg>
    ),
  },
  {
    href: "/group-chat",
    label: "群聊",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      </svg>
    ),
  },
  {
    href: "/characters",
    label: "角色",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
        <circle cx="12" cy="7" r="4"/>
      </svg>
    ),
  },
  {
    href: "/dashboard",
    label: "仪表盘",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
        <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
      </svg>
    ),
  },
  {
    href: "/graph",
    label: "图谱",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="2"/>
        <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
      </svg>
    ),
  },
  {
    href: "/flashcards",
    label: "闪卡",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 8v8M8 12h8"/>
      </svg>
    ),
  },
  {
    href: "/diary",
    label: "日记",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/><path d="M12 8v6M9 11h6"/>
      </svg>
    ),
  },
  {
    href: "/import",
    label: "导入",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
    ),
  },
  {
    href: "/feynman",
    label: "费曼复习",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12c0 4.97-4.03 9-9 9s-9-4.03-9-9 4.03-9 9-9c2.5 0 4.76 1.02 6.39 2.66"/>
        <path d="M17 8l4-4"/><path d="M21 4h-4"/><path d="M21 4v4"/>
      </svg>
    ),
  },
  {
    href: "/pet",
    label: "萌宠",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2c-1.5 0-2.7 1.2-2.7 2.7 0 1 .5 1.9 1.4 2.4-1.5.4-2.7 1.7-2.7 3.4 0 1.9 1.6 3.5 3.5 3.5h1c1.9 0 3.5-1.6 3.5-3.5 0-1.7-1.2-3-2.7-3.4.8-.5 1.4-1.4 1.4-2.4C14.7 3.2 13.5 2 12 2z"/>
        <path d="M9 19c0 1.5 1.3 3 3 3s3-1.5 3-3"/>
      </svg>
    ),
  },
  {
    href: "/settings",
    label: "设置",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>
      </svg>
    ),
  },
];

const NAV_GROUPS = [
  { label: "学习", paths: ["/library", "/", "/dashboard"] },
  { label: "复习", paths: ["/quiz", "/review", "/flashcards", "/feynman"] },
  { label: "陪伴", paths: ["/group-chat", "/characters", "/pet"] },
  { label: "资料与设置", paths: ["/notes", "/import", "/settings"] },
];
const ALL_NAV_ITEMS = [...NAV_ITEMS,
  { href: "/quiz", label: "练习", icon: NAV_ITEMS.find(item => item.href === "/flashcards")!.icon },
  { href: "/review", label: "复习队列", icon: NAV_ITEMS.find(item => item.href === "/feynman")!.icon },
  { href: "/notes", label: "笔记连接", icon: NAV_ITEMS.find(item => item.href === "/diary")!.icon },
];

interface SidebarProps {
  /** Pass true to completely hide the sidebar */
  hidden?: boolean;
}

export default function Sidebar({ hidden }: SidebarProps) {
  const pathname = usePathname();

  if (hidden) return null;

  return (
    <aside
      className="learning-sidebar"
      style={{
        width: 210,
        background: "var(--bg-sidebar)",
        borderRight: "1px solid var(--border-color)",
        padding: "1.25rem 1rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.35rem",
        flexShrink: 0,
      }}
    >
      {/* Brand */}
      <div
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: "1.15rem",
          color: "var(--accent)",
          marginBottom: "1rem",
          letterSpacing: 0,
          padding: "0 0.25rem",
          fontStyle: "italic",
        }}
      >
        Socrates Lab
      </div>

      {/* Nav items */}
      <nav aria-label="主导航" className="sidebar-nav">{NAV_GROUPS.map(group => <div className="nav-group" key={group.label}>
        <div className="nav-group-title">{group.label}</div>
        {group.paths.map(href => ALL_NAV_ITEMS.find(item => item.href === href)!).map((item) => (
        <a
          key={item.href}
          href={item.href}
          className={`nav-link${pathname === item.href ? " active" : ""}`}
        >
          {item.icon}
          <span>{item.label}</span>
        </a>
      ))}</div>)}<details className="secondary-navigation" open={pathname === "/graph" || pathname === "/diary"}><summary>历史与工具</summary><a className={`nav-link${pathname === "/diary" ? " active" : ""}`} href="/diary">历史日记</a><a className={`nav-link${pathname === "/graph" ? " active" : ""}`} href="/graph">课程图谱</a></details></nav>

      {/* Divider */}
      <div style={{ height: 1, background: "var(--border-color)", margin: "0.75rem 0.25rem" }} />

      {/* Last studied */}
      <LastStudied />

      {/* Footer */}
      <div
        style={{
          marginTop: "auto",
          fontSize: "0.6rem",
          color: "var(--text-muted)",
          textAlign: "center",
          paddingTop: "1rem",
          borderTop: "1px solid var(--border-light)",
          opacity: 0.7,
        }}
      >
        v0.2 · 苏格拉底实验室
      </div>
    </aside>
  );
}
