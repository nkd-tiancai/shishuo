import Link from "next/link";
import { signOut } from "@/lib/auth";
import { requirePageUser } from "@/lib/require-page-user";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await requirePageUser();

  return (
    <main className="shell">
      <section className="panel">
        <div className="row page-head" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="eyebrow">Socratopia</p>
            <h1 style={{ margin: 0 }}>学习工作台</h1>
            <p className="muted">当前用户：{user.email}</p>
          </div>
          <div className="row">
            {user.role === "ADMIN" && (
              <Link className="button secondary" href="/admin/invites">邀请码</Link>
            )}
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/login" });
              }}
            >
              <button className="button secondary" type="submit">退出</button>
            </form>
          </div>
        </div>

        <div className="home-hero">
          <section>
            <div className="course-list" style={{ marginTop: 0 }}>
              <Link className="course-row" href="/library">
                <span className="course-index">1</span>
                <span>
                  <span className="course-row-title">导入教材</span>
                  <span className="course-row-meta">Markdown、TXT、PDF 先进入个人私有知识库</span>
                </span>
                <span className="pill">知识库</span>
              </Link>
              <Link className="course-row" href="/courses">
                <span className="course-index">2</span>
                <span>
                  <span className="course-row-title">进入课堂</span>
                  <span className="course-row-meta">使用导师、同学和私聊角色进行苏格拉底式学习</span>
                </span>
                <span className="pill">课堂</span>
              </Link>
              <Link className="course-row" href="/flashcards">
                <span className="course-index">3</span>
                <span>
                  <span className="course-row-title">复习闪卡</span>
                  <span className="course-row-meta">从课程小节生成问题卡，按掌握度复习</span>
                </span>
                <span className="pill">复习</span>
              </Link>
              <Link className="course-row" href="/dashboard">
                <span className="course-index">4</span>
                <span>
                  <span className="course-row-title">查看进度</span>
                  <span className="course-row-meta">只展示当前账号自己的学习记录</span>
                </span>
                <span className="pill">仪表盘</span>
              </Link>
            </div>
          </section>

          <aside className="quick-panel">
            <span className="pill">多人版</span>
            <h2>个人配置</h2>
            <p className="muted">每个用户独立配置 API、教材、课程、人物卡和学习进度。公开课程与公开人物卡只在社区广场展示。</p>
            <div className="stack" style={{ marginTop: 14 }}>
              <Link className="button" href="/settings">配置 API</Link>
              <Link className="button secondary" href="/characters">管理人物卡</Link>
              <Link className="button secondary" href="/explore">社区广场</Link>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
