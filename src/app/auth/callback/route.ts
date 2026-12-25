import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Only allows pages of this site. The value is resolved once, the way a browser
 * would, because `//host`, `/\host` and even `/<tab>/host` all lead somewhere else.
 */
function resolveNextUrl(rawNext: string | null, origin: string): URL {
  const home = new URL("/", origin);
  if (!rawNext?.startsWith("/")) return home;
  try {
    const target = new URL(rawNext, origin);
    return target.origin === home.origin ? target : home;
  } catch {
    return home;
  }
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
 * Email links only work in the browser that requested them, because the PKCE
 * verifier is stored there. The address itself is already confirmed by then.
 */
function describeCodeError(error: { message: string; code?: string }): string {
  const isOtherBrowser =
    error.code === "bad_code_verifier" ||
    error.code === "flow_state_not_found" ||
    error.message.toLowerCase().includes("code verifier");
  return isOtherBrowser
    ? "This link was opened in a different browser. If you were confirming your email, it is confirmed now and you can log in."
    : error.message;
}

/**
 * Handles Supabase Auth redirects for:
 * - PKCE code exchange (`?code=...`) from Email Confirmation, OAuth, Magic Links, and Password Reset
 * - Email OTP / token-hash links (`?token_hash=...&type=...`)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const providerError =
    searchParams.get("error_description") ?? searchParams.get("error");
  const next = resolveNextUrl(searchParams.get("next"), resolveOrigin(request));

  const redirectWith = (param: string, value: string): NextResponse => {
    const target = new URL(next);
    target.searchParams.set(param, value);
    return NextResponse.redirect(target);
  };

  if (providerError) return redirectWith("auth_error", providerError);

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.redirect(next);

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return redirectWith("auth_error", describeCodeError(error));
    const isRecovery =
      "redirectType" in data && data.redirectType === "recovery";
    return redirectWith("auth", isRecovery ? "recovery" : "confirmed");
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error) return redirectWith("auth_error", error.message);
    return redirectWith("auth", type === "recovery" ? "recovery" : "confirmed");
  }

  return NextResponse.redirect(next);
}
