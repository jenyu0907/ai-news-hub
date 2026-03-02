import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { findDuplicateByHash, logIngestionJob } from "@/lib/db";
import { runNewsSummarizer } from "@/lib/skill";

const itemSchema = z.object({
  raw_text: z.string().min(20),
  source_url: z.string().trim().optional(),
  publish_date: z.string().optional()
});

const schema = z.object({ items: z.array(itemSchema).min(1).max(30) });

export async function POST(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  const json = await request.json();
  const data = schema.parse(json);

  const results = data.items.map((item) => {
    try {
      const sourceUrl =
        item.source_url && /^https?:\/\//i.test(item.source_url.trim()) ? item.source_url.trim() : undefined;
      const dup = findDuplicateByHash(item.raw_text);
      const skill = runNewsSummarizer({ ...item, source_url: sourceUrl });
      try {
        logIngestionJob({
          mode: "auto",
          sourceUrl,
          fetchedText: item.raw_text,
          skillOutputJson: JSON.stringify(skill),
          dedupeHash: dup.dedupeHash,
          state: "success"
        });
      } catch {
        // Ignore logging failure for this item.
      }
      return { ok: true, duplicate_entry_id: dup.existingId ?? null, skill };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      try {
        logIngestionJob({ mode: "auto", sourceUrl: item.source_url, fetchedText: item.raw_text, state: "failed", error: message });
      } catch {
        // Ignore logging failure for this item.
      }
      return { ok: false, error: message };
    }
  });

  return NextResponse.json({ ok: true, count: results.length, results });
}
