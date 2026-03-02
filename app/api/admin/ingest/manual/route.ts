import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import {
  findActiveSubcategory,
  findDuplicateByHash,
  findPrimaryCategoryByName,
  getSubcategories,
  logIngestionJob,
  recommendSubcategories
} from "@/lib/db";
import { runNewsSummarizer, skillOutputSchema } from "@/lib/skill";

const schema = z.object({
  raw_text: z.string().min(20),
  source_url: z.string().trim().optional(),
  publish_date: z.string().optional()
});

export async function POST(request: NextRequest) {
  const auth = assertAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: 401 });
  }

  try {
    const input = schema.parse(await request.json());
    const sourceUrl =
      input.source_url && /^https?:\/\//i.test(input.source_url.trim()) ? input.source_url.trim() : undefined;
    const dup = findDuplicateByHash(input.raw_text);
    const skillResult = skillOutputSchema.parse(runNewsSummarizer({ ...input, source_url: sourceUrl }));

    const primary = findPrimaryCategoryByName(skillResult.primary_category);
    if (!primary) {
      throw new Error("Primary category resolution failed");
    }

    const existingSubs = getSubcategories(primary.id);
    const matchedSecondary = skillResult.secondary_category
      ? findActiveSubcategory(primary.id, skillResult.secondary_category)
      : undefined;

    const recommended = recommendSubcategories(primary.id, skillResult.secondary_category ?? input.raw_text);

    const output = {
      title: skillResult.title,
      entry_date: skillResult.entry_date,
      primary_category: primary,
      secondary_category: matchedSecondary ?? null,
      summary_paragraph: skillResult.summary_paragraph,
      secondary_proposal:
        !matchedSecondary && skillResult.secondary_reason === "proposed_new_subcategory"
          ? {
              proposed_name: skillResult.secondary_category,
              reason: "现有二级标签不匹配，建议提议新标签"
            }
          : null,
      similar_subcategories: recommended,
      existing_subcategories: existingSubs,
      duplicate_entry_id: dup.existingId ?? null,
      dedupe_hash: dup.dedupeHash
    };

    try {
      logIngestionJob({
        mode: "manual",
        sourceUrl,
        fetchedText: input.raw_text,
        skillOutputJson: JSON.stringify(skillResult),
        dedupeHash: dup.dedupeHash,
        state: "success"
      });
    } catch {
      // Ignore logging failure; main API should still succeed.
    }

    return NextResponse.json({ ok: true, draft: output });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    try {
      logIngestionJob({ mode: "manual", fetchedText: "", state: "failed", error: message });
    } catch {
      // Ignore logging failure to avoid masking the real business error.
    }
    return NextResponse.json({ error: `录入失败：${message}` }, { status: 400 });
  }
}
