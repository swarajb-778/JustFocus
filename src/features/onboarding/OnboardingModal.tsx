"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, Info, Mail } from "lucide-react";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";

export const ONBOARDING_STORAGE_KEY = "justfocus_onboarding";

type AuthViewMode = "signup" | "login" | "forgot";

export interface OnboardingModalProps {
  /** Override visibility explicitly (e.g., from Account tab or tests). */
  open?: boolean;
  /** Automatically show on first visit when `justfocus_onboarding` is unset. Defaults to `true`. */
  autoShow?: boolean;
  onClose?: () => void;
}

export function hasCompletedOnboarding(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, "1");
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Initial Flocus-style onboarding glass modal using native `<dialog closedby="any">`.
 * Supports Google OAuth + Email Auth when Supabase is configured, and degrades
 * cleanly to local-first display-name setup + "Stay logged out →" without API keys.
 */
export function OnboardingModal({
  open: openProp,
  autoShow = true,
  onClose,
}: OnboardingModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const cloudConfigured = isSupabaseConfigured();
  const authStatus = useAppStore((s) => s.auth.status);
  const setAuthUser = useAppStore((s) => s.setAuthUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const dashboardName = useSettingsStore((s) => s.settings.extras.dashboardName);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const [internalOpen, setInternalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<AuthViewMode>("signup");
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [localName, setLocalName] = useState(dashboardName ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isOpen = openProp !== undefined ? openProp : internalOpen;

  useEffect(() => {
    if (openProp !== undefined || !autoShow) return;
    if (authStatus === "authenticated") {
      markOnboardingCompleted();
      setInternalOpen(false);
      return;
    }
    if (!hasCompletedOnboarding()) {
      setInternalOpen(true);
    }
  }, [openProp, autoShow, authStatus]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) {
          dialog.showModal();
        }
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [isOpen]);

  const finishAndClose = () => {
    const trimmedName = localName.trim();
    if (trimmedName) {
      setSetting("extras", "dashboardName", trimmedName);
    }
    markOnboardingCompleted();
    setInternalOpen(false);
    onClose?.();
  };

  const handleCloseEvent = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    if (isOpen) {
      markOnboardingCompleted();
      setInternalOpen(false);
      onClose?.();
    }
  };

  const handleGoogleAuth = async () => {
    setError(null);
    setNotice(null);

    if (!cloudConfigured) {
      setNotice(
        "Cloud accounts aren't configured yet on this instance. Add your display name below or stay logged out — all features are already unlocked locally!"
      );
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setSubmitting(true);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo:
          typeof window !== "undefined"
            ? `${window.location.origin}/auth/callback`
            : undefined,
      },
    });
    setSubmitting(false);

    if (oauthError) {
      if (oauthError.message.toLowerCase().includes("provider is not enabled")) {
        setError(
          "Google sign-in is not enabled in Supabase yet. Use Email sign-in or enable Google in Supabase → Authentication → Providers."
        );
      } else {
        setError(oauthError.message);
      }
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!cloudConfigured) {
      setNotice(
        "Supabase cloud auth is optional and currently offline. Click 'Stay logged out →' to save everything directly in your browser."
      );
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Please enter your email address.");
      return;
    }

    setSubmitting(true);
    try {
      if (viewMode === "forgot") {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          {
            redirectTo:
              typeof window !== "undefined"
                ? `${window.location.origin}/auth/callback`
                : undefined,
          }
        );
        if (resetErr) {
          setError(resetErr.message);
        } else {
          setNotice("Password reset link sent! Check your inbox.");
        }
        return;
      }

      if (password.length < 6) {
        setError("Password must be at least 6 characters.");
        return;
      }

      if (viewMode === "login") {
        const { data, error: signInErr } =
          await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });
        if (signInErr) {
          setError(signInErr.message);
          return;
        }
        if (data.user) {
          setAuthUser({
            id: data.user.id,
            email: data.user.email ?? cleanEmail,
          });
        }
        pushToast("Welcome back to JustFocus!", { tone: "success" });
        finishAndClose();
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo:
              typeof window !== "undefined"
                ? `${window.location.origin}/auth/callback`
                : undefined,
            data: localName.trim()
              ? { dashboard_name: localName.trim(), first_name: localName.trim() }
              : undefined,
          },
        });
        if (signUpErr) {
          setError(signUpErr.message);
          return;
        }
        if (data.user && data.session) {
          setAuthUser({
            id: data.user.id,
            email: data.user.email ?? cleanEmail,
            dashboardName: localName.trim() || null,
          });
          pushToast("Account created and signed in!", { tone: "success" });
          finishAndClose();
        } else {
          setNotice(
            "Account created! Check your email inbox and click the confirmation link to sign in."
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={handleCloseEvent}
      data-testid="onboarding-modal"
      className="m-auto w-[min(92vw,440px)] overflow-hidden border border-white/12 bg-[#111220]/96 p-0 text-left backdrop-blur-2xl"
    >
      <div className="p-7">
        {/* Header */}
        <div className="text-center">
          <img
            src="/logo.svg"
            alt="JustFocus"
            width={48}
            height={48}
            className="mx-auto size-12 rounded-2xl border border-white/15 object-cover shadow-lg shadow-black/45"
          />
          <h1
            id={titleId}
            className="mt-4 text-2xl font-bold tracking-tight text-white"
          >
            Your dashboard is ready ✨
          </h1>
          <p className="mt-1.5 text-sm text-[var(--jf-fg-muted)]">
            Save your themes, stats, and more.
          </p>
        </div>

        {/* Local-first friendly setup notice when Supabase is not configured */}
        {!cloudConfigured && (
          <div className="mt-5 space-y-3 rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
            <div className="flex items-start gap-2 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
              <Info
                className="mt-0.5 size-4 shrink-0 text-[#a78bfa]"
                aria-hidden="true"
              />
              <span>
                Running in <strong className="text-white">local-first mode</strong>{" "}
                — all themes, sounds, rooms &amp; stats are unlocked and saved right
                in your browser.
              </span>
            </div>
            <div>
              <label
                htmlFor="jf-onboarding-local-name"
                className="block text-[11px] font-medium text-[var(--jf-fg-muted)]"
              >
                Your display name (optional)
              </label>
              <input
                id="jf-onboarding-local-name"
                type="text"
                maxLength={40}
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                placeholder="e.g. Alex"
                className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#0b0b14] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Continue with Google */}
        <div className="mt-5 space-y-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleGoogleAuth()}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#111118] shadow-sm transition-colors hover:bg-white/92 disabled:opacity-60"
          >
            <svg
              className="size-4"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          {/* OR Divider */}
          <div className="flex items-center gap-3 py-0.5">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--jf-fg-subtle)]">
              OR
            </span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          {/* Expandable Email Auth Section */}
          {!emailExpanded && viewMode === "signup" ? (
            <button
              type="button"
              onClick={() => setEmailExpanded(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.1]"
            >
              <Mail className="size-4 text-[#c4b5fd]" aria-hidden="true" />
              <span>Sign up with email</span>
            </button>
          ) : (
            <form
              onSubmit={(e) => void handleEmailSubmit(e)}
              className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  {viewMode === "signup"
                    ? "Sign up with email"
                    : viewMode === "login"
                      ? "Log in to JustFocus"
                      : "Reset your password"}
                </span>
                {viewMode === "forgot" && (
                  <button
                    type="button"
                    onClick={() => setViewMode("login")}
                    className="text-[11px] text-[#c4b5fd] hover:text-white"
                  >
                    Back to Log in
                  </button>
                )}
              </div>

              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                aria-label="Email address"
                className="w-full rounded-xl border border-white/12 bg-[#0b0b14] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
              />

              {viewMode !== "forgot" && (
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={
                    viewMode === "login" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 characters)"
                  aria-label="Password"
                  className="w-full rounded-xl border border-white/12 bg-[#0b0b14] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
                />
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[var(--jf-accent)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)] disabled:opacity-60"
              >
                {submitting
                  ? "Please wait…"
                  : viewMode === "signup"
                    ? "Create account"
                    : viewMode === "login"
                      ? "Log in"
                      : "Send reset link"}
              </button>
            </form>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-red-500/30 bg-red-500/12 px-3 py-2 text-xs text-red-200"
          >
            {error}
          </p>
        )}

        {notice && (
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-[#7432ff]/35 bg-[#7432ff]/12 px-3 py-2 text-xs text-[#e9d5ff]">
            <CheckCircle2
              className="mt-0.5 size-3.5 shrink-0 text-[#c4b5fd]"
              aria-hidden="true"
            />
            <span>{notice}</span>
          </p>
        )}

        {/* Stay logged out CTA */}
        <div className="mt-5 flex flex-col items-center gap-3">
          <button
            type="button"
            autoFocus={!cloudConfigured}
            onClick={finishAndClose}
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10 hover:text-white"
          >
            <span>Stay logged out</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>

          {/* Log in / Forgot Password links */}
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[var(--jf-fg-muted)]">
            {viewMode !== "login" ? (
              <button
                type="button"
                onClick={() => {
                  setViewMode("login");
                  setEmailExpanded(true);
                  setError(null);
                  setNotice(null);
                }}
                className="underline decoration-white/30 underline-offset-2 transition-colors hover:text-white"
              >
                Log in
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setViewMode("signup");
                  setEmailExpanded(true);
                  setError(null);
                  setNotice(null);
                }}
                className="underline decoration-white/30 underline-offset-2 transition-colors hover:text-white"
              >
                Sign up with email
              </button>
            )}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setViewMode("forgot");
                setEmailExpanded(true);
                setError(null);
                setNotice(null);
              }}
              className="underline decoration-white/30 underline-offset-2 transition-colors hover:text-white"
            >
              Forgot Password?
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
