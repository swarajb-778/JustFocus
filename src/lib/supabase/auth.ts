import type { AuthError, User } from "@supabase/supabase-js";
import type { UserProfile } from "@/types";
import { getSupabaseBrowserClient } from "./client";

export const MIN_PASSWORD_LENGTH = 6;

/** Either field may be set; both empty means the call simply succeeded. */
export interface AuthResult {
  error?: string;
  notice?: string;
}

const NOT_CONFIGURED: AuthResult = {
  notice:
    "Cloud accounts aren't configured on this instance. JustFocus works 100% locally in your browser.",
};

function getCallbackUrl(): string {
  return `${window.location.origin}/auth/callback`;
}

/** Turns Supabase error codes into something the user can act on. */
export function describeAuthError(
  error: Pick<AuthError, "message" | "code">
): string {
  switch (error.code) {
    case "invalid_credentials":
      return "Wrong email or password. If you usually continue with Google, use that button, or tap “Forgot password?” to add a password to the same account.";
    case "email_not_confirmed":
      return "Confirm your email first. We just sent you a new confirmation link.";
    case "user_already_exists":
    case "email_exists":
      return "This email already has an account. Log in, continue with Google, or tap “Forgot password?” to set a password.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Please wait a minute and try again.";
    case "same_password":
      return "That is already your password. You can log in with it.";
    case "reauthentication_needed":
      return "For your security, sign out, sign in again, and then change the password.";
    default:
      return error.message.toLowerCase().includes("provider is not enabled")
        ? "Google sign-in is not enabled for this app yet. Please use email instead."
        : error.message;
  }
}

/** Email and Google logins share one account, so both map to the same profile. */
export function toUserProfile(user: User): UserProfile {
  const meta = user.user_metadata as Record<string, string | undefined>;
  const [givenName, ...familyNames] = (meta.full_name ?? meta.name ?? "")
    .trim()
    .split(/\s+/);
  return {
    id: user.id,
    email: user.email ?? "",
    firstName: meta.first_name || givenName || null,
    lastName: meta.last_name || familyNames.join(" ") || null,
    dashboardName: meta.dashboard_name || null,
  };
}

export async function signInWithGoogle(): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: getCallbackUrl() },
  });
  return error ? { error: describeAuthError(error) } : {};
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return {};
  if (error.code === "email_not_confirmed") {
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: getCallbackUrl() },
    });
    if (resendError) {
      return {
        error: `Confirm your email first, using the link we sent when you signed up. (${describeAuthError(resendError)})`,
      };
    }
  }
  return { error: describeAuthError(error) };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName = ""
): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getCallbackUrl(),
      data: displayName
        ? { dashboard_name: displayName, first_name: displayName }
        : undefined,
    },
  });
  if (error) return { error: describeAuthError(error) };
  // For an address that already has an account Supabase reports success, sends no
  // email, and returns a user without identities.
  if (data.user && data.user.identities?.length === 0) {
    return {
      error: describeAuthError({ code: "user_already_exists", message: "" }),
    };
  }
  return data.session
    ? {}
    : {
        notice:
          "Account created! Click the confirmation link we emailed you to sign in.",
      };
}

export async function sendPasswordReset(email: string): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getCallbackUrl(),
  });
  return error
    ? { error: describeAuthError(error) }
    : {
        notice:
          "Password link sent! Open it in this same browser to choose your password.",
      };
}

/** Adds or changes the password, so a Google account can also log in by email. */
export async function setAccountPassword(password: string): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.updateUser({ password });
  return error ? { error: describeAuthError(error) } : {};
}

/** Signs out this device only; the default scope would log out every device. */
export async function signOutThisDevice(): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return {};
  const { error } = await supabase.auth.signOut({ scope: "local" });
  return error ? { error: describeAuthError(error) } : {};
}
