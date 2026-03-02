---
name: ai-news-summarizer
description: Summarize AI news articles or briefs into structured fields (title, date, primary category, optional secondary category, research-style summary paragraph). Use when ingesting daily AI news and enforcing category reuse-first governance with controlled new-tag proposals.
---

# AI News Summarizer

Validate input with `scripts/validate_output.py` schema expectations.

## Workflow

1. Read `raw_text` and optional `source_url`, `publish_date`.
2. Generate output JSON with keys:
   - `title`
   - `entry_date` (`YYYY-MM-DD`, default Asia/Shanghai current date)
   - `primary_category` (must be one in `references/taxonomy.md`)
   - `secondary_category` (optional; prefer existing)
   - `summary_paragraph` (single paragraph, research style)
   - `secondary_reason` (optional reason for matched/recommended/proposed)
3. Prefer existing subcategories; propose a new one only when existing options do not fit.
4. Keep language concise, factual, and suitable for industry research notes.

## Category Rules

Load `references/taxonomy.md` and always map to one fixed primary category.

## Writing Rules

Load `references/style-guide.md` to enforce one-paragraph research tone.
