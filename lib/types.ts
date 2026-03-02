export type CategoryStatus = "active" | "proposed" | "disabled";
export type EntryStatus = "draft" | "published";
export type ReviewStatus = "pending" | "approved" | "rejected";

export type SkillOutput = {
  title: string;
  entry_date: string;
  primary_category: string;
  secondary_category?: string;
  summary_paragraph: string;
  secondary_reason?: string;
};
