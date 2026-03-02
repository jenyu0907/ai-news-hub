import { NextRequest } from "next/server";

export function assertAdmin(request: NextRequest): { ok: true } | { ok: false; message: string } {
  const expected = process.env.ADMIN_TOKEN || "dev-admin-token";
  const rawAuth = request.headers.get("authorization") || "";
  const token = rawAuth.startsWith("Bearer ") ? rawAuth.slice(7) : rawAuth;

  if (!token || token !== expected) {
    return { ok: false, message: "Unauthorized" };
  }

  return { ok: true };
}
