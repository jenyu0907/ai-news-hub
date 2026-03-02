import { describe, expect, it } from "vitest";
import { runNewsSummarizer, skillOutputSchema } from "@/lib/skill";

describe("runNewsSummarizer", () => {
  it("returns schema-compliant output and fixed primary category", () => {
    const output = runNewsSummarizer({
      raw_text: "某头部公司发布新一代多模态模型，强调推理性能与成本优化，并在企业端提供API服务。",
      publish_date: "2026-03-02"
    });

    expect(() => skillOutputSchema.parse(output)).not.toThrow();
    expect(output.primary_category).toBe("AI模型");
    expect(output.entry_date).toBe("2026-03-02");
  });
});
