"use client";

import { useEffect, useMemo, useState } from "react";

type Category = { id: number; name: string; level: 1 | 2; parent_id: number | null; status: string; slug: string };
type IngestDraft = {
  title: string;
  entry_date: string;
  primary_category: Category;
  secondary_category: Category | null;
  secondary_proposal: { proposed_name?: string; reason: string } | null;
  summary_paragraph: string;
  similar_subcategories: Category[];
  duplicate_entry_id: number | null;
};

type Proposal = {
  id: number;
  proposed_name: string;
  parent_category_id: number;
  parent_category_name: string;
  reason: string;
  created_at: string;
};

type DraftEntry = {
  id: number;
  title: string;
  status: string;
  entry_date: string;
  primary_category: string;
  secondary_category: string | null;
};

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function readJsonSafe(resp: Response) {
  const text = await resp.text();
  if (!text) {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    return { error: text.slice(0, 300) };
  }
}

export default function AdminPage() {
  const [token, setToken] = useState("dev-admin-token");
  const [rawText, setRawText] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [draft, setDraft] = useState<IngestDraft | null>(null);
  const [editableSummary, setEditableSummary] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [secondaryId, setSecondaryId] = useState<number | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [drafts, setDrafts] = useState<DraftEntry[]>([]);
  const [published, setPublished] = useState<DraftEntry[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("admin_token");
    if (saved) {
      setToken(saved);
    }
    fetch("/api/categories")
      .then(readJsonSafe)
      .then((data) => setCategories(data.items ?? []))
      .catch((error) => setMessage(error instanceof Error ? error.message : "加载分类失败"));
  }, []);

  async function refreshAdminData(currentToken: string) {
    if (!currentToken) {
      return;
    }

    try {
      const [p, d] = await Promise.all([
        fetch("/api/admin/category-proposals", { headers: authHeader(currentToken), cache: "no-store" }).then(readJsonSafe),
        fetch("/api/admin/entries?status=draft", { headers: authHeader(currentToken), cache: "no-store" }).then(readJsonSafe)
      ]);
      const pub = await fetch("/api/admin/entries?status=published", {
        headers: authHeader(currentToken),
        cache: "no-store"
      }).then(readJsonSafe);

      setProposals(p.items ?? []);
      setDrafts(d.items ?? []);
      setPublished(pub.items ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "加载后台数据失败");
    }
  }

  useEffect(() => {
    refreshAdminData(token);
  }, [token]);

  const primaryCategories = useMemo(() => categories.filter((c) => c.level === 1 && c.status === "active"), [categories]);
  const secondaryForDraft = useMemo(() => {
    if (!draft) {
      return [];
    }
    return categories.filter((c) => c.level === 2 && c.parent_id === draft.primary_category.id && c.status === "active");
  }, [categories, draft]);

  async function runIngest() {
    setMessage("");
    if (rawText.trim().length < 20) {
      setMessage("录入失败：正文至少需要 20 个字符。");
      return;
    }
    try {
      localStorage.setItem("admin_token", token);
      const resp = await fetch("/api/admin/ingest/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader(token) },
        body: JSON.stringify({ raw_text: rawText, source_url: sourceUrl || undefined })
      });

      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        setMessage(data.error ? `录入失败：${String(data.error)}` : `录入失败（HTTP ${resp.status}）`);
        return;
      }

      setDraft(data.draft);
      setEditableSummary(data.draft.summary_paragraph ?? "");
      setSecondaryId(data.draft.secondary_category?.id ?? null);
      setMessage("已生成结构化草稿，请确认后发布");
    } catch (error) {
      setMessage(error instanceof Error ? `录入失败：${error.message}` : "录入失败");
    }
  }

  async function publish(status: "draft" | "published") {
    if (!draft) {
      return;
    }

    try {
      const resp = await fetch("/api/admin/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader(token) },
        body: JSON.stringify({
          title: draft.title,
          summary: editableSummary.trim() || draft.summary_paragraph,
          entry_date: draft.entry_date,
          category_id: draft.primary_category.id,
          subcategory_id: secondaryId,
          source_url: sourceUrl || undefined,
          raw_text: rawText,
          status
        })
      });

      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        setMessage(data.error || "保存失败");
        return;
      }

      setMessage(status === "published" ? `已发布，ID ${data.id}` : `已保存草稿，ID ${data.id}`);
      refreshAdminData(token);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    }
  }

  async function proposeCategory() {
    if (!draft?.secondary_proposal?.proposed_name) {
      return;
    }

    try {
      const resp = await fetch("/api/admin/category-proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader(token) },
        body: JSON.stringify({
          proposed_name: draft.secondary_proposal.proposed_name,
          parent_category_id: draft.primary_category.id,
          reason: draft.secondary_proposal.reason
        })
      });

      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        setMessage(data.error || "提议失败");
        return;
      }

      setMessage(`标签提议已提交，提议ID ${data.id}`);
      refreshAdminData(token);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "提议失败");
    }
  }

  async function reviewProposal(id: number, action: "approve" | "reject") {
    try {
      const resp = await fetch(`/api/admin/category-proposals/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader(token) },
        body: JSON.stringify({ action })
      });
      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        setMessage(data.error || "审核失败");
        return;
      }
      setMessage(`提议 ${id} 已${action === "approve" ? "通过" : "拒绝"}`);
      await refreshAdminData(token);
      const catResp = await fetch("/api/categories");
      const catData = await readJsonSafe(catResp);
      setCategories(catData.items ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "审核失败");
    }
  }

  async function deleteEntry(id: number) {
    const confirmed = window.confirm(`确认删除条目 ID ${id}？删除后不可恢复。`);
    if (!confirmed) {
      return;
    }

    try {
      const resp = await fetch(`/api/admin/entries?id=${id}`, {
        method: "DELETE",
        headers: authHeader(token)
      });
      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        setMessage(data.error || "删除失败");
        return;
      }
      setDrafts((prev) => prev.filter((x) => x.id !== id));
      setPublished((prev) => prev.filter((x) => x.id !== id));
      setMessage(`条目 ${id} 已删除`);
      await refreshAdminData(token);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "删除失败");
    }
  }

  return (
    <main className="page">
      <div className="topbar">
        <h1>后台管理</h1>
        <a href="/">返回首页</a>
      </div>

      <div className="panel" style={{ marginBottom: 12 }}>
        <label>管理员 Token</label>
        <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="默认 dev-admin-token" />
      </div>

      <section className="grid2">
        <div className="panel">
          <h3>手动录入</h3>
          <textarea rows={8} value={rawText} onChange={(e) => setRawText(e.target.value)} placeholder="粘贴文章或快讯内容" />
          <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="来源 URL（可选）" />
          <button onClick={runIngest}>生成草稿</button>

          {draft ? (
            <div style={{ marginTop: 12 }}>
              <div><strong>标题：</strong>{draft.title}</div>
              <div><strong>日期：</strong>{draft.entry_date}</div>
              <div><strong>一级分类：</strong>{draft.primary_category.name}</div>
              <label>二级分类（发布前可人工修改）</label>
              <select value={secondaryId ?? ""} onChange={(e) => setSecondaryId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">不设置</option>
                {secondaryForDraft.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <label>摘要（发布前可人工修改）</label>
              <textarea
                rows={6}
                value={editableSummary}
                onChange={(e) => setEditableSummary(e.target.value)}
                placeholder="可手动调整 AI 生成摘要"
              />

              {draft.duplicate_entry_id ? <div className="meta">检测到重复内容，已存在条目 ID: {draft.duplicate_entry_id}</div> : null}

              {draft.secondary_proposal ? (
                <div>
                  <div className="meta">建议新建二级标签：{draft.secondary_proposal.proposed_name}</div>
                  <button onClick={proposeCategory}>提交标签提议</button>
                </div>
              ) : null}

              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => publish("draft")}>保存草稿</button>
                <button onClick={() => publish("published")}>发布</button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="panel">
          <h3>标签提议审核</h3>
          {proposals.length === 0 ? <div className="meta">暂无待审核提议</div> : null}
          <div className="list">
            {proposals.map((p) => (
              <div key={p.id} className="panel">
                <div><strong>{p.proposed_name}</strong> → {p.parent_category_name}</div>
                <div className="meta">{p.reason}</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => reviewProposal(p.id, "approve")}>通过</button>
                  <button onClick={() => reviewProposal(p.id, "reject")}>拒绝</button>
                </div>
              </div>
            ))}
          </div>

          <h3 style={{ marginTop: 18 }}>草稿列表</h3>
          <div className="list">
            {drafts.map((d) => (
              <div key={d.id} className="panel">
                <div><strong>{d.title}</strong></div>
                <div className="meta">{d.entry_date} · {d.primary_category}{d.secondary_category ? ` / ${d.secondary_category}` : ""}</div>
                <button onClick={() => deleteEntry(d.id)}>删除</button>
              </div>
            ))}
            {drafts.length === 0 ? <div className="meta">暂无草稿</div> : null}
          </div>

          <h3 style={{ marginTop: 18 }}>已发布列表</h3>
          <div className="list">
            {published.map((d) => (
              <div key={d.id} className="panel">
                <div><strong>{d.title}</strong></div>
                <div className="meta">{d.entry_date} · {d.primary_category}{d.secondary_category ? ` / ${d.secondary_category}` : ""}</div>
                <button onClick={() => deleteEntry(d.id)}>删除</button>
              </div>
            ))}
            {published.length === 0 ? <div className="meta">暂无已发布条目</div> : null}
          </div>
        </div>
      </section>

      <section className="panel" style={{ marginTop: 12 }}>
        <h3>一级分类（白名单）</h3>
        <div className="list">
          {primaryCategories.map((c) => (
            <span className="tag" key={c.id}>{c.name}</span>
          ))}
        </div>
      </section>

      {message ? <div className="panel" style={{ marginTop: 12 }}>{message}</div> : null}
    </main>
  );
}
