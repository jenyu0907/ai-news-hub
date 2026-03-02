import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { reviewProposal } from "@/lib/db";

const schema = z.object({ action: z.enum(["approve", "reject"]) });

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  const { id } = await context.params;
  const proposalId = Number(id);
  if (!Number.isInteger(proposalId)) {
    return NextResponse.json({ error: "Invalid proposal id" }, { status: 400 });
  }

  const json = await request.json();
  const { action } = schema.parse(json);

  const result = reviewProposal({ proposalId, action, reviewerId: "admin" });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
