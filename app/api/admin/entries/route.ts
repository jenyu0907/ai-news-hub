import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { deleteEntryById, findCategoryById, listAdminEntries, upsertEntry } from "@/lib/db";

const payloadSchema = z.object({
  id: z.number().optional(),
  title: z.string().min(6),
  summary: z.string().min(30),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category_id: z.number().int(),
  subcategory_id: z.number().int().nullable().optional(),
  source_url: z.string().url().optional(),
  source_name: z.string().optional(),
  raw_text: z.string().min(20),
  status: z.enum(["draft", "published"])
});

export async function POST(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  const json = await request.json();
  const data = payloadSchema.parse(json);

  const primary = findCategoryById(data.category_id);
  if (!primary || primary.level !== 1 || primary.status !== "active") {
    return NextResponse.json({ error: "Primary category must be active level-1" }, { status: 400 });
  }

  if (data.subcategory_id) {
    const sub = findCategoryById(data.subcategory_id);
    if (!sub || sub.level !== 2 || sub.status !== "active" || sub.parent_id !== data.category_id) {
      return NextResponse.json({ error: "Subcategory must be active level-2 and belong to selected primary" }, { status: 400 });
    }
  }

  const id = upsertEntry({
    id: data.id,
    title: data.title,
    summary: data.summary,
    entryDate: data.entry_date,
    categoryId: data.category_id,
    subcategoryId: data.subcategory_id ?? null,
    sourceUrl: data.source_url,
    sourceName: data.source_name,
    rawText: data.raw_text,
    status: data.status,
    actor: "admin"
  });

  return NextResponse.json({ id, ok: true });
}

export async function GET(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  const status = request.nextUrl.searchParams.get("status");
  if (status && status !== "draft" && status !== "published") {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  return NextResponse.json({ items: listAdminEntries((status as "draft" | "published" | null) ?? undefined) });
}

export async function DELETE(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  const rawId = request.nextUrl.searchParams.get("id");
  const id = Number(rawId);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: `Invalid entry id: ${rawId ?? "null"}` }, { status: 400 });
  }

  try {
    const result = deleteEntryById(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown delete error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
