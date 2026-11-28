import Link from "next/link";
import { requirePageUser } from "@/lib/require-page-user";
import { listCourses } from "@/lib/course-store";

export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  const user = await requirePageUser();
  const courses = await listCourses(user.id);

  return (
    <main className="shell">
      <section className="panel">
        <div className="row page-head" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="eyebrow">Courses</p>
            <h1>课堂</h1>
            <p className="muted">{courses.length} 门课程 · 默认只对你可见</p>
          </div>
          <Link className="button secondary" href="/library">导入教材</Link>
        </div>

        <div className="course-list">
          {courses.map((course, index) => (
            <Link className="course-row" href={`/courses/${course.id}`} key={course.id}>
              <span className="course-index">{index + 1}</span>
              <span>
                <span className="course-row-title">{course.title}</span>
                <span className="course-row-meta">{course.lessons.length} 节课 · {course.status}</span>
              </span>
              <span className="pill">进入</span>
            </Link>
          ))}
          {!courses.length && (
            <div className="card">
              <h2 style={{ fontSize: 16 }}>还没有课程</h2>
              <p className="muted">先到教材库上传 Markdown 或 TXT，再生成课程草稿。</p>
              <Link className="button" href="/library">去教材库</Link>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
