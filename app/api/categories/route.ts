import { NextResponse } from "next/server";
import { getActiveCategories } from "@/lib/db";

export async function GET() {
  const categories = getActiveCategories();
  return NextResponse.json({ items: categories });
}
