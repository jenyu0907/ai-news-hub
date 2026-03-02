import { NextRequest, NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { listDraftEntries } from "@/lib/db";

export async function GET(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  return NextResponse.json({ items: listDraftEntries() });
}
