import Link from "next/link";
import { getActiveCategories, listEntries } from "@/lib/db";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Home({ searchParams }: Props) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : undefined;
  const category = typeof params.category === "string" ? params.category : undefined;

  const entries = listEntries({ q, category, limit: 50, offset: 0 });
  const categories = getActiveCategories().filter((c) => c.status === "active");

  return (
    <main className="page">
      <div className="topbar">
        <div>
          <h1>AI 新闻站</h1>
          <div className="meta">按日期倒序，支持分类筛选与关键词检索</div>
        </div>
        <Link href="/admin">后台管理</Link>
      </div>

      <form className="filters panel" method="GET">
        <input name="q" defaultValue={q} placeholder="输入关键词，如 模型/融资/Agent" />
        <select name="category" defaultValue={category || ""}>
          <option value="">全部分类</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.slug}>
              {cat.level === 1 ? `一级｜${cat.name}` : `二级｜${cat.name}`}
            </option>
          ))}
        </select>
        <button type="submit">检索</button>
      </form>

      <section className="list">
        {entries.map((item: any) => (
          <article key={item.id} className="panel item">
            <h3><a href={"/entry/" + item.id}>{item.title}</a></h3>
            <div className="meta">
              {item.entry_date} · <span className="tag">{item.primary_category}</span>
              {item.secondary_category ? <span className="tag">{item.secondary_category}</span> : null}
            </div>
            <p>{item.summary}</p>
            {item.source_url ? (
              <a href={item.source_url} target="_blank" rel="noreferrer">
                来源链接
              </a>
            ) : null}
          </article>
        ))}
        {entries.length === 0 ? <div className="panel">没有匹配结果。</div> : null}
      </section>
    </main>
  );
}
