import { NextRequest, NextResponse } from "next/server";
import { listEntries } from "@/lib/db";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const q = searchParams.get("q") || undefined;
  const category = searchParams.get("category") || undefined;
  const dateFrom = searchParams.get("date_from") || undefined;
  const dateTo = searchParams.get("date_to") || undefined;
  const page = Number(searchParams.get("page") || "1");
  const limit = Number(searchParams.get("limit") || "20");

  const offset = Math.max(0, page - 1) * Math.max(1, limit);

  const data = listEntries({ q, category, dateFrom, dateTo, limit, offset });
  return NextResponse.json({ items: data, page, limit });
}
