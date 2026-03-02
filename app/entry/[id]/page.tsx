import Link from "next/link";
import { notFound } from "next/navigation";
import { getEntryById } from "@/lib/db";

type Props = { params: Promise<{ id: string }> };

export default async function EntryPage({ params }: Props) {
  const { id } = await params;
  const entryId = Number(id);
  if (!Number.isInteger(entryId)) {
    notFound();
  }

  const item: any = getEntryById(entryId);
  if (!item) {
    notFound();
  }

  return (
    <main className="page">
      <div className="topbar">
        <h1>{item.title}</h1>
        <Link href="/">返回首页</Link>
      </div>
      <article className="panel">
        <div className="meta">
          {item.entry_date} · <span className="tag">{item.primary_category}</span>
          {item.secondary_category ? <span className="tag">{item.secondary_category}</span> : null}
        </div>
        <p>{item.summary}</p>
        {item.source_url ? (
          <p>
            来源：
            <a href={item.source_url} target="_blank" rel="noreferrer">
              {item.source_name || item.source_url}
            </a>
          </p>
        ) : null}

        <details>
          <summary>查看原文</summary>
          <p>{item.raw_text}</p>
        </details>
      </article>
    </main>
  );
}
