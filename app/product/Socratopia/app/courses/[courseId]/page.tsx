import Link from "next/link";
import { notFound } from "next/navigation";
import MarkLearnedButton from "./MarkLearnedButton";
import PublishCourseButton from "./PublishCourseButton";
import { requirePageUser } from "@/lib/require-page-user";
import { getCourseDetail } from "@/lib/course-store";

export const dynamic = "force-dynamic";

interface CourseDetailPageProps {
  params: Promise<{ courseId: string }>;
}

export default async function CourseDetailPage({ params }: CourseDetailPageProps) {
  const user = await requirePageUser();
  const { courseId } = await params;
  const course = await getCourseDetail(user.id, courseId);
  if (!course) notFound();

  return (
    <main className="shell">
      <section className="panel">
        <div className="row page-head" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="eyebrow">Course Draft</p>
            <h1>{course.title}</h1>
            <p className="muted">
              {course.lessons.length} 节课 · {course.status}
              {course.visibility === "public" ? " · 公开" : " · 私有"}
            </p>
          </div>
          <div className="row">
            <PublishCourseButton courseId={course.id} status={course.status} />
            <Link className="button secondary" href="/courses">返回课程</Link>
          </div>
        </div>

        <div className="course-list">
          {course.lessons.map((lesson) => {
            const learned = lesson.progress.some((item) => item.status === "learned" || item.status === "mastered");
            const learnedAt = lesson.progress.find((item) => item.learnedAt)?.learnedAt;

            return (
              <article className="course-row lesson-card" key={lesson.id}>
                <span className="course-index">{lesson.orderIndex}</span>
                <span>
                  <span className="course-row-title">{lesson.title}</span>
                  <span className="course-row-meta">
                    {learned ? "已完成" : "待学习"}
                    {learnedAt ? ` · 完成于 ${new Date(learnedAt).toLocaleString("zh-CN")}` : ""}
                  </span>
                </span>
                <span className="row" style={{ justifyContent: "flex-end" }}>
                  <Link className="button secondary compact-button" href={`/courses/${course.id}/lessons/${lesson.id}`}>开始学习</Link>
                  <MarkLearnedButton lessonId={lesson.id} learned={learned} />
                </span>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
