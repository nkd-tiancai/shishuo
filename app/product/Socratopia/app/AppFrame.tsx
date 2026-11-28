"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/library", label: "知识库", icon: "☰" },
  { href: "/courses", label: "课堂", icon: "▤" },
  { href: "/explore", label: "社区", icon: "◇" },
  { href: "/characters", label: "角色", icon: "♡" },
  { href: "/dashboard", label: "仪表盘", icon: "▦" },
  { href: "/flashcards", label: "闪卡", icon: "＋" },
  { href: "/settings", label: "设置", icon: "☼" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const authPage = pathname === "/login" || pathname === "/register";

  if (authPage) return <>{children}</>;

  return (
    <div className="app-root">
      <aside className="app-sidebar" aria-label="主导航">
        <Link className="app-brand" href="/">
          Socrates Lab
        </Link>
        <nav className="app-nav">
          {navItems.map((item) => (
            <Link
              key={item.href}
              className={`app-nav-link${isActive(pathname, item.href) ? " active" : ""}`}
              href={item.href}
            >
              <span className="app-nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="app-sidebar-divider" />
        <div className="app-last-study">
          <span>多人个人板</span>
          <strong>本地 3100</strong>
        </div>
        <div className="app-sidebar-footer">v0.2 · Socratopia</div>
      </aside>
      <div className="app-mobile-bar">
        <Link className="app-brand" href="/">Socrates Lab</Link>
        <Link className="button secondary compact-button" href="/courses">课堂</Link>
      </div>
      <div className="app-content">{children}</div>
    </div>
  );
}
