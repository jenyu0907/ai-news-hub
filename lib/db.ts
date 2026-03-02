import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { PRIMARY_CATEGORIES } from "@/lib/constants";
import { hashString, normalizeText, slugify } from "@/lib/utils";
import type { CategoryStatus, EntryStatus, ReviewStatus } from "@/lib/types";

type CategoryRow = {
  id: number;
  name: string;
  slug: string;
  level: 1 | 2;
  parent_id: number | null;
  status: CategoryStatus;
  usage_count: number;
};

function openDatabaseWithFallback() {
  const configuredPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data.db");
  const fallbackPath = path.join(process.cwd(), "data.db");

  const tryOpen = (targetPath: string) => {
    try {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const instance = new Database(targetPath);
      instance.pragma("journal_mode = WAL");
      return instance;
    } catch {
      return null;
    }
  };

  return tryOpen(configuredPath) || tryOpen(fallbackPath);
}

const dbInstance = openDatabaseWithFallback();
if (!dbInstance) {
  throw new Error("Failed to open SQLite database. Check DATABASE_PATH and filesystem permissions.");
}
const db = dbInstance;


function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      level INTEGER NOT NULL CHECK(level IN (1,2)),
      parent_id INTEGER,
      status TEXT NOT NULL CHECK(status IN ('active','proposed','disabled')) DEFAULT 'active',
      created_by TEXT,
      approved_by TEXT,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(parent_id) REFERENCES categories(id)
    );

    CREATE TABLE IF NOT EXISTS news_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      category_id INTEGER NOT NULL,
      subcategory_id INTEGER,
      source_url TEXT,
      source_name TEXT,
      raw_text TEXT NOT NULL,
      dedupe_hash TEXT,
      status TEXT NOT NULL CHECK(status IN ('draft','published')) DEFAULT 'draft',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(category_id) REFERENCES categories(id),
      FOREIGN KEY(subcategory_id) REFERENCES categories(id)
    );

    CREATE TABLE IF NOT EXISTS category_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      proposed_name TEXT NOT NULL,
      parent_category_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      proposer_id TEXT,
      review_status TEXT NOT NULL CHECK(review_status IN ('pending','approved','rejected')) DEFAULT 'pending',
      reviewer_id TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(parent_category_id) REFERENCES categories(id)
    );

    CREATE TABLE IF NOT EXISTS entry_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id INTEGER NOT NULL,
      actor TEXT,
      action TEXT NOT NULL,
      old_category_id INTEGER,
      old_subcategory_id INTEGER,
      new_category_id INTEGER,
      new_subcategory_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(entry_id) REFERENCES news_entries(id)
    );

    CREATE TABLE IF NOT EXISTS ingestion_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mode TEXT NOT NULL CHECK(mode IN ('manual','auto')),
      source_url TEXT,
      fetched_text TEXT,
      skill_output_json TEXT,
      dedupe_hash TEXT,
      state TEXT NOT NULL,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS news_entries_fts USING fts5(
      title,
      summary,
      source_name,
      raw_text,
      content='news_entries',
      content_rowid='id'
    );

    CREATE TRIGGER IF NOT EXISTS news_entries_ai AFTER INSERT ON news_entries BEGIN
      INSERT INTO news_entries_fts(rowid, title, summary, source_name, raw_text)
      VALUES (new.id, new.title, new.summary, COALESCE(new.source_name,''), new.raw_text);
    END;

    CREATE TRIGGER IF NOT EXISTS news_entries_ad AFTER DELETE ON news_entries BEGIN
      INSERT INTO news_entries_fts(news_entries_fts, rowid, title, summary, source_name, raw_text)
      VALUES('delete', old.id, old.title, old.summary, COALESCE(old.source_name,''), old.raw_text);
    END;

    CREATE TRIGGER IF NOT EXISTS news_entries_au AFTER UPDATE ON news_entries BEGIN
      INSERT INTO news_entries_fts(news_entries_fts, rowid, title, summary, source_name, raw_text)
      VALUES('delete', old.id, old.title, old.summary, COALESCE(old.source_name,''), old.raw_text);
      INSERT INTO news_entries_fts(rowid, title, summary, source_name, raw_text)
      VALUES (new.id, new.title, new.summary, COALESCE(new.source_name,''), new.raw_text);
    END;

    CREATE INDEX IF NOT EXISTS idx_entries_date_status ON news_entries(entry_date DESC, status);
    CREATE INDEX IF NOT EXISTS idx_entries_category ON news_entries(category_id, subcategory_id);
    CREATE INDEX IF NOT EXISTS idx_category_parent_status ON categories(parent_id, status);
  `);

  seedPrimaryCategories();
}

function seedPrimaryCategories() {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO categories (name, slug, level, status)
    VALUES (@name, @slug, 1, 'active')
  `);

  for (const name of PRIMARY_CATEGORIES) {
    insert.run({ name, slug: slugify(name) });
  }
}

init();

export function getPrimaryCategories() {
  return db.prepare(`SELECT * FROM categories WHERE level = 1 AND status = 'active' ORDER BY id ASC`).all() as CategoryRow[];
}

export function getActiveCategories() {
  return db
    .prepare(`SELECT * FROM categories WHERE status = 'active' ORDER BY level ASC, name COLLATE NOCASE ASC`)
    .all() as CategoryRow[];
}

export function getSubcategories(parentId: number) {
  return db
    .prepare(`
      SELECT c.*, COUNT(e.id) AS usage_count
      FROM categories c
      LEFT JOIN news_entries e ON e.subcategory_id = c.id
      WHERE c.level = 2 AND c.parent_id = ? AND c.status = 'active'
      GROUP BY c.id
      ORDER BY usage_count DESC, c.name COLLATE NOCASE ASC
    `)
    .all(parentId) as CategoryRow[];
}

export function findPrimaryCategoryByName(name: string) {
  return db
    .prepare(`SELECT * FROM categories WHERE level = 1 AND name = ? AND status = 'active'`)
    .get(name) as CategoryRow | undefined;
}

export function findCategoryById(id: number) {
  return db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id) as CategoryRow | undefined;
}

export function findActiveSubcategory(parentId: number, name: string) {
  return db
    .prepare(`
      SELECT * FROM categories
      WHERE level = 2 AND parent_id = ? AND name = ? AND status = 'active'
    `)
    .get(parentId, name) as CategoryRow | undefined;
}

export function recommendSubcategories(parentId: number, query: string) {
  const clean = normalizeText(query);
  const rows = db
    .prepare(`
      SELECT c.id, c.name, c.slug, c.level, c.parent_id, c.status, COUNT(e.id) AS usage_count
      FROM categories c
      LEFT JOIN news_entries e ON e.subcategory_id = c.id
      WHERE c.level = 2
        AND c.parent_id = ?
        AND c.status = 'active'
        AND (c.name LIKE '%' || ? || '%' OR ? LIKE '%' || c.name || '%')
      GROUP BY c.id
      ORDER BY usage_count DESC, c.name COLLATE NOCASE ASC
      LIMIT 5
    `)
    .all(parentId, clean, clean) as CategoryRow[];

  if (rows.length > 0) {
    return rows;
  }

  return db
    .prepare(`
      SELECT c.id, c.name, c.slug, c.level, c.parent_id, c.status, COUNT(e.id) AS usage_count
      FROM categories c
      LEFT JOIN news_entries e ON e.subcategory_id = c.id
      WHERE c.level = 2 AND c.parent_id = ? AND c.status = 'active'
      GROUP BY c.id
      ORDER BY usage_count DESC, c.name COLLATE NOCASE ASC
      LIMIT 5
    `)
    .all(parentId) as CategoryRow[];
}

export function createProposal(params: {
  proposedName: string;
  parentCategoryId: number;
  reason: string;
  proposerId: string;
}) {
  const result = db
    .prepare(`
      INSERT INTO category_proposals (proposed_name, parent_category_id, reason, proposer_id)
      VALUES (@proposedName, @parentCategoryId, @reason, @proposerId)
    `)
    .run(params);

  return Number(result.lastInsertRowid);
}

export function listPendingProposals() {
  return db
    .prepare(`
      SELECT p.*, c.name AS parent_category_name
      FROM category_proposals p
      JOIN categories c ON c.id = p.parent_category_id
      WHERE p.review_status = 'pending'
      ORDER BY p.created_at DESC
    `)
    .all();
}

export function reviewProposal(params: {
  proposalId: number;
  action: "approve" | "reject";
  reviewerId: string;
}) {
  const proposal = db
    .prepare(`SELECT * FROM category_proposals WHERE id = ?`)
    .get(params.proposalId) as
    | {
        id: number;
        proposed_name: string;
        parent_category_id: number;
        review_status: ReviewStatus;
      }
    | undefined;

  if (!proposal || proposal.review_status !== "pending") {
    return { ok: false as const, message: "Proposal not pending" };
  }

  const tx = db.transaction(() => {
    if (params.action === "approve") {
      const slug = slugify(`${proposal.proposed_name}-${proposal.parent_category_id}`);
      db.prepare(`
        INSERT OR IGNORE INTO categories (name, slug, level, parent_id, status, created_by, approved_by, approved_at)
        VALUES (?, ?, 2, ?, 'active', ?, ?, CURRENT_TIMESTAMP)
      `).run(proposal.proposed_name, slug, proposal.parent_category_id, proposal.id.toString(), params.reviewerId);
    }

    db.prepare(`
      UPDATE category_proposals
      SET review_status = ?, reviewer_id = ?, reviewed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(params.action === "approve" ? "approved" : "rejected", params.reviewerId, proposal.id);
  });

  tx();
  return { ok: true as const };
}

export function upsertEntry(params: {
  id?: number;
  title: string;
  summary: string;
  entryDate: string;
  categoryId: number;
  subcategoryId?: number | null;
  sourceUrl?: string;
  sourceName?: string;
  rawText: string;
  status: EntryStatus;
  actor: string;
}) {
  const dedupeHash = hashString(normalizeText(params.rawText));

  if (!params.id) {
    const result = db
      .prepare(`
        INSERT INTO news_entries
        (title, summary, entry_date, category_id, subcategory_id, source_url, source_name, raw_text, dedupe_hash, status)
        VALUES (@title, @summary, @entryDate, @categoryId, @subcategoryId, @sourceUrl, @sourceName, @rawText, @dedupeHash, @status)
      `)
      .run({ ...params, dedupeHash, subcategoryId: params.subcategoryId ?? null });
    return Number(result.lastInsertRowid);
  }

  const existing = db
    .prepare(`SELECT category_id, subcategory_id FROM news_entries WHERE id = ?`)
    .get(params.id) as { category_id: number; subcategory_id: number | null } | undefined;

  if (!existing) {
    throw new Error("Entry not found");
  }

  db.prepare(`
    UPDATE news_entries
    SET title = @title,
        summary = @summary,
        entry_date = @entryDate,
        category_id = @categoryId,
        subcategory_id = @subcategoryId,
        source_url = @sourceUrl,
        source_name = @sourceName,
        raw_text = @rawText,
        dedupe_hash = @dedupeHash,
        status = @status,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = @id
  `).run({ ...params, dedupeHash, subcategoryId: params.subcategoryId ?? null });

  if (existing.category_id !== params.categoryId || (existing.subcategory_id ?? null) !== (params.subcategoryId ?? null)) {
    db.prepare(`
      INSERT INTO entry_audit_logs
      (entry_id, actor, action, old_category_id, old_subcategory_id, new_category_id, new_subcategory_id)
      VALUES (?, ?, 'category_update', ?, ?, ?, ?)
    `).run(params.id, params.actor, existing.category_id, existing.subcategory_id, params.categoryId, params.subcategoryId ?? null);
  }

  return params.id;
}

export function listEntries(params: {
  q?: string;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}) {
  const limit = params.limit ?? 20;
  const offset = params.offset ?? 0;
  const filters: string[] = ["e.status = 'published'", "pc.status = 'active'", "(sc.id IS NULL OR sc.status = 'active')"];
  const values: unknown[] = [];

  let fromClause = `
    FROM news_entries e
    JOIN categories pc ON pc.id = e.category_id
    LEFT JOIN categories sc ON sc.id = e.subcategory_id
  `;

  if (params.q) {
    const tokens = params.q
      .trim()
      .split(/\s+/)
      .map((t) => t.replace(/"/g, "\"\"").trim())
      .filter(Boolean);

    if (tokens.length > 0) {
      const ftsQuery = tokens.map((t) => `"${t}"`).join(" OR ");
      fromClause += ` JOIN news_entries_fts ON news_entries_fts.rowid = e.id `;
      filters.push("news_entries_fts MATCH ?");
      values.push(ftsQuery);
    }
  }

  if (params.category) {
    filters.push("(pc.slug = ? OR sc.slug = ?)");
    values.push(params.category, params.category);
  }

  if (params.dateFrom) {
    filters.push("e.entry_date >= ?");
    values.push(params.dateFrom);
  }

  if (params.dateTo) {
    filters.push("e.entry_date <= ?");
    values.push(params.dateTo);
  }

  const query = `
    SELECT
      e.id,
      e.title,
      e.summary,
      e.entry_date,
      e.source_url,
      e.source_name,
      pc.name AS primary_category,
      pc.slug AS primary_slug,
      sc.name AS secondary_category,
      sc.slug AS secondary_slug,
      e.created_at
    ${fromClause}
    WHERE ${filters.join(" AND ")}
    ORDER BY e.entry_date DESC, e.created_at DESC
    LIMIT ? OFFSET ?
  `;

  values.push(limit, offset);
  return db.prepare(query).all(...values);
}

export function listDraftEntries() {
  return db
    .prepare(`
      SELECT e.*, pc.name AS primary_category, sc.name AS secondary_category
      FROM news_entries e
      JOIN categories pc ON pc.id = e.category_id
      LEFT JOIN categories sc ON sc.id = e.subcategory_id
      WHERE e.status = 'draft'
      ORDER BY e.created_at DESC
    `)
    .all();
}

export function listAdminEntries(status?: EntryStatus) {
  const where = status ? "WHERE e.status = ?" : "";
  const stmt = db.prepare(`
    SELECT e.*, pc.name AS primary_category, sc.name AS secondary_category
    FROM news_entries e
    JOIN categories pc ON pc.id = e.category_id
    LEFT JOIN categories sc ON sc.id = e.subcategory_id
    ${where}
    ORDER BY e.created_at DESC
  `);
  return status ? stmt.all(status) : stmt.all();
}

export function deleteEntryById(id: number) {
  const existing = db.prepare(`SELECT id FROM news_entries WHERE id = ?`).get(id) as { id: number } | undefined;
  if (!existing) {
    return { ok: false as const, message: "Entry not found" };
  }
  const result = db.prepare(`DELETE FROM news_entries WHERE id = ?`).run(id);
  return result.changes > 0 ? { ok: true as const } : { ok: false as const, message: "Entry delete failed" };
}

export function getEntryById(id: number) {
  return db
    .prepare(`
      SELECT
        e.*,
        pc.name AS primary_category,
        pc.slug AS primary_slug,
        sc.name AS secondary_category,
        sc.slug AS secondary_slug
      FROM news_entries e
      JOIN categories pc ON pc.id = e.category_id
      LEFT JOIN categories sc ON sc.id = e.subcategory_id
      WHERE e.id = ?
      LIMIT 1
    `)
    .get(id);
}

export function logIngestionJob(params: {
  mode: "manual" | "auto";
  sourceUrl?: string;
  fetchedText: string;
  skillOutputJson?: string;
  dedupeHash?: string;
  state: "success" | "failed";
  error?: string;
}) {
  db.prepare(`
    INSERT INTO ingestion_jobs (mode, source_url, fetched_text, skill_output_json, dedupe_hash, state, error)
    VALUES (@mode, @sourceUrl, @fetchedText, @skillOutputJson, @dedupeHash, @state, @error)
  `).run(params);
}

export function findDuplicateByHash(rawText: string) {
  const dedupeHash = hashString(normalizeText(rawText));
  const row = db
    .prepare(`SELECT id FROM news_entries WHERE dedupe_hash = ? LIMIT 1`)
    .get(dedupeHash) as { id: number } | undefined;
  return { dedupeHash, existingId: row?.id };
}
