import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createProposal, findCategoryById, listPendingProposals } from "@/lib/db";

const createSchema = z.object({
  proposed_name: z.string().min(2).max(40),
  parent_category_id: z.number().int(),
  reason: z.string().min(4).max(200)
});

export async function GET(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  return NextResponse.json({ items: listPendingProposals() });
}

export async function POST(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  const json = await request.json();
  const data = createSchema.parse(json);

  const parent = findCategoryById(data.parent_category_id);
  if (!parent || parent.level !== 1 || parent.status !== "active") {
    return NextResponse.json({ error: "Parent category must be active level-1" }, { status: 400 });
  }

  const id = createProposal({
    proposedName: data.proposed_name,
    parentCategoryId: data.parent_category_id,
    reason: data.reason,
    proposerId: "admin"
  });

  return NextResponse.json({ id, ok: true });
}
