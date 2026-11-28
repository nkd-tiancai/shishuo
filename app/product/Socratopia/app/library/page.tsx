import Link from "next/link";
import GenerateCourseButton from "./GenerateCourseButton";
import { requirePageUser } from "@/lib/require-page-user";
import { listDocuments } from "@/lib/document-store";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await requirePageUser();
  const documents = await listDocuments(user.id);

  return (
    <main className="shell">
      <section className="panel">
        <div className="row page-head" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="eyebrow">Library</p>
            <h1>知识库</h1>
            <p className="muted">{documents.length} 份教材 · 仅当前用户可见</p>
          </div>
          <Link className="button secondary" href="/courses">进入课堂</Link>
        </div>
        <form className="library-dropzone" action="/api/library/upload" method="post" encType="multipart/form-data">
          <span aria-hidden="true">▣</span>
          <input className="file-input" name="file" type="file" accept=".md,.txt,.pdf" required />
          <button className="button" type="submit">上传教材</button>
        </form>
        <div className="course-list">
          {documents.length ? documents.map((document) => (
            <article className="course-row" key={document.id}>
              <span className="course-index">文</span>
              <span>
                <span className="course-row-title">{document.originalName}</span>
                <span className="course-row-meta">{(document.sizeBytes / 1024).toFixed(1)} KB · {document.status}</span>
              </span>
              <GenerateCourseButton documentId={document.id} />
            </article>
          )) : (
            <div className="card">
              <h2 style={{ fontSize: 16 }}>还没有上传教材</h2>
              <p className="muted">先放一份 Markdown 或 PDF，后续课程生成会从这里开始。</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
