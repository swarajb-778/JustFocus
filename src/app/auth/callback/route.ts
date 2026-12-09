import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext) return "/";
  if (!rawNext.startsWith("/") || rawNext.startsWith("//") || rawNext.includes("\\")) {
    return "/";
  }
  return rawNext;
}

function resolveOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocalEnv = process.env.NODE_ENV === "development";
  if (!isLocalEnv && forwardedHost) {
    const proto = request.headers.get("x-forwarded-proto") ?? "https";
    return `${proto}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}

/**
 * Handles Supabase Auth redirects for:
 * - PKCE code exchange (`?code=...`) from Email Confirmation, OAuth, Magic Links, and Password Reset
 * - Email OTP / token-hash links (`?token_hash=...&type=...`)
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const { searchParams } = url;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const authErrorDescription =
    searchParams.get("error_description") ?? searchParams.get("error");
  const safeNext = sanitizeNextPath(searchParams.get("next"));
  const origin = resolveOrigin(request);

  if (authErrorDescription) {
    const errorUrl = new URL(safeNext, origin);
    errorUrl.searchParams.set("auth_error", authErrorDescription);
    return NextResponse.redirect(errorUrl);
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL(safeNext, origin));
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const successUrl = new URL(safeNext, origin);
      successUrl.searchParams.set("auth", "confirmed");
      return NextResponse.redirect(successUrl);
    }
    const errorUrl = new URL(safeNext, origin);
    errorUrl.searchParams.set("auth_error", error.message);
    return NextResponse.redirect(errorUrl);
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      const successUrl = new URL(safeNext, origin);
      successUrl.searchParams.set("auth", "confirmed");
      return NextResponse.redirect(successUrl);
    }
    const errorUrl = new URL(safeNext, origin);
    errorUrl.searchParams.set("auth_error", error.message);
    return NextResponse.redirect(errorUrl);
  }

  return NextResponse.redirect(new URL(safeNext, origin));
}
