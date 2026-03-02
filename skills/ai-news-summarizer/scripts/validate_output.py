#!/usr/bin/env python3
import json
import re
import sys

REQUIRED = [
    "title",
    "entry_date",
    "primary_category",
    "summary_paragraph",
]

PRIMARY = {
    "AI模型",
    "AI投融资",
    "AI工作流应用",
    "AI社交应用",
    "AI基础设施",
    "AI政策与治理",
    "AI企业落地",
}


def fail(msg: str) -> None:
    print(msg)
    sys.exit(1)


def main() -> None:
    payload = json.load(sys.stdin)
    for key in REQUIRED:
        if key not in payload or not payload[key]:
            fail(f"missing required field: {key}")

    if not re.match(r"^\d{4}-\d{2}-\d{2}$", payload["entry_date"]):
        fail("entry_date must be YYYY-MM-DD")

    if payload["primary_category"] not in PRIMARY:
        fail("primary_category not in whitelist")

    if "\n" in payload["summary_paragraph"].strip():
        fail("summary_paragraph must be one paragraph")

    print("ok")


if __name__ == "__main__":
    main()
