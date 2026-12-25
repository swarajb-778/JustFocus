import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";

describe("GET /auth/callback", () => {
  it("redirects safely to root when no code or token_hash is provided", async () => {
    const req = new NextRequest("https://justfocus-three.vercel.app/auth/callback");
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://justfocus-three.vercel.app/");
  });

  it.each([
    "//evil.example/phish",
    "/%5Cevil.example",
    "/%09/evil.example",
    "/%0A/evil.example",
    "https://evil.example",
    "/a/..//evil.example",
    "//",
  ])("blocks the open redirect attempt next=%s", async (next) => {
    const req = new NextRequest(
      `https://justfocus-three.vercel.app/auth/callback?next=${next}&error=x`
    );
    const res = await GET(req);
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.origin).toBe("https://justfocus-three.vercel.app");
  });

  it("preserves safe relative next paths", async () => {
    const req = new NextRequest(
      "https://justfocus-three.vercel.app/auth/callback?next=/focus"
    );
    const res = await GET(req);
    expect(res.headers.get("location")).toBe("https://justfocus-three.vercel.app/focus");
  });

  it("propagates auth provider error_description as auth_error query param", async () => {
    const req = new NextRequest(
      "https://justfocus-three.vercel.app/auth/callback?error=access_denied&error_description=Email+link+expired"
    );
    const res = await GET(req);
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.pathname).toBe("/");
    expect(location.searchParams.get("auth_error")).toBe("Email link expired");
  });
});
