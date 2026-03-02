import { describe, expect, it } from "vitest";
import { skillOutputSchema } from "@/lib/skill";

describe("skill output contract", () => {
  it("rejects invalid primary category", () => {
    expect(() =>
      skillOutputSchema.parse({
        title: "x",
        entry_date: "2026-03-02",
        primary_category: "其他",
        summary_paragraph: "这是一段摘要"
      })
    ).toThrow();
  });
});
