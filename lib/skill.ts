import { z } from "zod";
import { findPrimaryCategoryByName, getPrimaryCategories, getSubcategories, recommendSubcategories } from "@/lib/db";
import { normalizeText, todayInShanghai } from "@/lib/utils";
import type { SkillOutput } from "@/lib/types";

const SkillInputSchema = z.object({
  raw_text: z.string().min(20),
  source_url: z.string().url().optional(),
  publish_date: z.string().optional()
});

const SkillOutputSchema = z.object({
  title: z.string().min(6),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  primary_category: z.string().min(2),
  secondary_category: z.string().optional(),
  summary_paragraph: z.string().min(30),
  secondary_reason: z.string().optional()
});

const categoryRules: Array<{ category: string; keywords: string[] }> = [
  { category: "AI模型", keywords: ["模型", "llm", "multimodal", "推理", "token", "benchmark"] },
  { category: "AI投融资", keywords: ["融资", "估值", "基金", "并购", "ipo", "投资"] },
  { category: "AI工作流应用", keywords: ["自动化", "agent", "workflow", "copilot", "生产力"] },
  { category: "AI社交应用", keywords: ["社交", "社区", "creator", "聊天", "内容创作"] },
  { category: "AI基础设施", keywords: ["芯片", "算力", "云", "gpu", "推理服务", "infra"] },
  { category: "AI政策与治理", keywords: ["监管", "政策", "合规", "安全", "治理", "法案"] },
  { category: "AI企业落地", keywords: ["企业", "to b", "部署", "降本增效", "行业解决方案"] }
];

function pickPrimaryCategory(text: string): string {
  const lower = text.toLowerCase();
  let best = { category: "AI企业落地", score: 0 };
  for (const rule of categoryRules) {
    const score = rule.keywords.reduce((sum, k) => (lower.includes(k) ? sum + 1 : sum), 0);
    if (score > best.score) {
      best = { category: rule.category, score };
    }
  }
  return best.category;
}

function makeTitle(text: string): string {
  const clean = normalizeText(text);
  const firstSentence = clean.split(/[。！？.!?]/).find((s) => s.trim().length >= 10) ?? clean.slice(0, 36);
  return `AI快讯｜${firstSentence.trim().slice(0, 32)}`;
}

function makeSummary(text: string): string {
  const clean = normalizeText(text);
  const snippets = clean
    .split(/[。！？.!?]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8)
    .slice(0, 3);

  const core = snippets.join("；");
  return `本条信息显示，${core}。从产业研究视角看，该事件短期将影响相关产品迭代节奏与商业化预期，中期需重点跟踪技术可复制性、成本结构变化及生态协同进展。`;
}

function pickSecondaryCategory(primaryCategoryName: string, text: string) {
  const primary = findPrimaryCategoryByName(primaryCategoryName);
  if (!primary) {
    return { secondary: undefined, reason: "primary_not_found" };
  }

  const subs = getSubcategories(primary.id);
  const lower = text.toLowerCase();

  for (const sub of subs) {
    if (lower.includes(sub.name.toLowerCase())) {
      return { secondary: sub.name, reason: "matched_existing" };
    }
  }

  const recommended = recommendSubcategories(primary.id, text);
  if (recommended.length > 0) {
    return { secondary: recommended[0].name, reason: "recommended_existing" };
  }

  const firstKeyword = text.split(/\s+/).find((x) => x.length >= 2)?.slice(0, 12) ?? "通用场景";
  return { secondary: firstKeyword, reason: "proposed_new_subcategory" };
}

export function runNewsSummarizer(input: unknown): SkillOutput {
  const parsed = SkillInputSchema.parse(input);
  const primaryCategory = pickPrimaryCategory(parsed.raw_text);

  const availablePrimary = new Set(getPrimaryCategories().map((x) => x.name));
  const safePrimary = availablePrimary.has(primaryCategory) ? primaryCategory : "AI企业落地";

  const secondaryResult = pickSecondaryCategory(safePrimary, parsed.raw_text);

  const output: SkillOutput = {
    title: makeTitle(parsed.raw_text),
    entry_date: parsed.publish_date ?? todayInShanghai(),
    primary_category: safePrimary,
    secondary_category: secondaryResult.secondary,
    summary_paragraph: makeSummary(parsed.raw_text),
    secondary_reason: secondaryResult.reason
  };

  return SkillOutputSchema.parse(output);
}

export const skillInputSchema = SkillInputSchema;
export const skillOutputSchema = SkillOutputSchema;
