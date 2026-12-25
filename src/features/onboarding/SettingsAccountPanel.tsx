"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  LogOut,
  RefreshCw,
  User,
} from "lucide-react";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutThisDevice,
  signUpWithEmail,
  type AuthResult,
} from "@/lib/supabase/auth";
import { getErrorMessage } from "@/lib/supabase/rows";
import { syncNow, useCloudSyncStore } from "@/features/sync";
import { readSyncMeta } from "@/features/sync/localWorkspace";
import { PasswordForm } from "./PasswordForm";
import {
  detectBrowserTimezone,
  readLocalProfile,
  writeLocalProfile,
  type LocalProfileDraft,
} from "./localProfile";

const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Amsterdam",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Shanghai",
  "Australia/Sydney",
  "Pacific/Auckland",
] as const;

const EMPTY_PROFILE: LocalProfileDraft = {
  firstName: "",
  lastName: "",
  email: "",
  timezone: detectBrowserTimezone(),
};

export function SettingsAccountPanel() {
  const cloudConfigured = isSupabaseConfigured();
  const auth = useAppStore((s) => s.auth);
  const pushToast = useAppStore((s) => s.pushToast);

  const setSetting = useSettingsStore((s) => s.setSetting);
  const sync = useCloudSyncStore();

  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<LocalProfileDraft>(() =>
    readLocalProfile()
  );
  const [profileSaved, setProfileSaved] = useState(false);

  const timezoneOptions = useMemo(() => {
    const detected = detectBrowserTimezone();
    const set = new Set<string>([...COMMON_TIMEZONES, detected, profile.timezone]);
    return Array.from(set).filter(Boolean).sort();
  }, [profile.timezone]);

  const isSignedIn = auth.status === "authenticated" && auth.user !== null;
  const userId = isSignedIn ? (auth.user?.id ?? null) : null;

  // Show the profile saved on any of the account's devices
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !userId) return;

    // Right after switching accounts this device may still hold someone else's name
    const { ownerId } = readSyncMeta();
    const isOwnDraft = ownerId === null || ownerId === userId;
    const draft = isOwnDraft ? readLocalProfile() : EMPTY_PROFILE;
    setProfile(draft);

    let active = true;
    void supabase
      .from("profiles")
      .select("first_name, last_name, timezone")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setProfile({
          ...draft,
          firstName: data.first_name ?? draft.firstName,
          lastName: data.last_name ?? draft.lastName,
          // "UTC" is the column's default, so it means nothing was chosen yet
          timezone: data.timezone === "UTC" ? draft.timezone : data.timezone,
        });
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const runAuth = async (action: () => Promise<AuthResult>) => {
    setAuthError(null);
    setAuthMessage(null);
    setAuthBusy(true);
    try {
      const result = await action();
      setAuthError(result.error ?? null);
      setAuthMessage(result.notice ?? null);
      return !result.error && !result.notice;
    } catch {
      setAuthError("Network error. Check your connection and try again.");
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const email = authEmail.trim();
    const signedIn = await runAuth(() =>
      authMode === "login"
        ? signInWithEmail(email, authPassword)
        : signUpWithEmail(email, authPassword)
    );
    if (signedIn) {
      setAuthPassword("");
      pushToast("Signed in. Syncing your data…", { tone: "success" });
    }
  };

  const handleForgotPassword = () => {
    const email = authEmail.trim();
    if (!email) {
      setAuthError("Enter your email address first.");
      return;
    }
    void runAuth(() => sendPasswordReset(email));
  };

  const handleSignOut = async () => {
    // Upload the latest changes first, so nothing stays behind on this device
    await syncNow({ hasNewChanges: true });
    const { error } = await signOutThisDevice();
    pushToast(
      error ?? "Signed out. Local data remains saved on this device.",
      { tone: error ? "error" : "info" }
    );
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const firstName = profile.firstName.trim();
    writeLocalProfile(profile);
    if (firstName) setSetting("extras", "dashboardName", firstName);

    const supabase = getSupabaseBrowserClient();
    if (supabase && userId) {
      const { error } = await supabase.from("profiles").upsert({
        id: userId,
        email: auth.user?.email,
        first_name: firstName || null,
        last_name: profile.lastName.trim() || null,
        dashboard_name: firstName || null,
        timezone: profile.timezone,
      });
      if (error) {
        pushToast(
          `Saved on this device only: ${getErrorMessage(error, "cloud error")}`,
          { tone: "warning" }
        );
        return;
      }
    }
    setProfileSaved(true);
    pushToast("Profile saved.", { tone: "success" });
    window.setTimeout(() => setProfileSaved(false), 2000);
  };

  const isSyncing = sync.status === "syncing";
  const syncMessage = !cloudConfigured
    ? "Local-only mode: data is safely stored in your browser."
    : !isSignedIn
      ? "Sign in to sync across your devices."
      : sync.status === "error"
        ? `Couldn't sync: ${sync.error}`
        : sync.lastSyncedAt
          ? `Everything is synced. Last checked at ${new Date(sync.lastSyncedAt).toLocaleTimeString()}.`
          : "Syncing your data…";

  return (
    <div
      data-testid="settings-account-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">Account</h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Manage your profile, sign-in, and optional cross-device cloud sync.
        </p>
      </header>

      {/* Account Status & Auth Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        {isSignedIn && auth.user ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex size-11 items-center justify-center rounded-full bg-[#7432ff]/25 text-sm font-bold text-[#c4b5fd]">
                {(profile.firstName || auth.user.email || "JF")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">
                    {auth.user.email}
                  </span>
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Signed in
                  </span>
                </div>
                <p className="text-xs text-[var(--jf-fg-muted)]">
                  Your data syncs automatically across your devices.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12]"
            >
              <LogOut className="size-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
            <div className="w-full">
              <PasswordForm email={auth.user.email} />
            </div>
          </div>
        ) : auth.status === "loading" ? (
          <p role="status" className="text-xs text-[var(--jf-fg-muted)]">
            Checking your sign-in…
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <User className="size-4 text-[#a78bfa]" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    You&apos;re signed out
                  </h3>
                  <p className="text-xs text-[var(--jf-fg-muted)]">
                    {cloudConfigured
                      ? "Sign in to sync themes, tasks, and focus stats across devices."
                      : "All features work locally right now without an account."}
                  </p>
                </div>
              </div>

              {cloudConfigured && (
                <div className="inline-flex rounded-lg border border-[var(--jf-border)] bg-white/[0.04] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setAuthMode("login")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      authMode === "login"
                        ? "bg-[var(--jf-accent)] text-white"
                        : "text-[var(--jf-fg-muted)] hover:text-white"
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode("signup")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      authMode === "signup"
                        ? "bg-[var(--jf-accent)] text-white"
                        : "text-[var(--jf-fg-muted)] hover:text-white"
                    }`}
                  >
                    Sign up
                  </button>
                </div>
              )}
            </div>

            {cloudConfigured ? (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void runAuth(signInWithGoogle)}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#111118] shadow-sm transition-colors hover:bg-white/92 disabled:opacity-60 sm:w-auto"
                >
                  <svg className="size-3.5" viewBox="0 0 24 24" aria-hidden="true">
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

                <form
                  onSubmit={(e) => void handleAuthSubmit(e)}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                >
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="Email address"
                    aria-label="Account email"
                    className="rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={
                      authMode === "login" ? "current-password" : "new-password"
                    }
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password"
                    aria-label="Account password"
                    className="rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
                  />
                  <div className="flex items-center gap-4 sm:col-span-2">
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="rounded-xl bg-[var(--jf-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)] disabled:opacity-60"
                    >
                      {authBusy
                        ? "Working…"
                        : authMode === "login"
                          ? "Sign in with email"
                          : "Create account"}
                    </button>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={handleForgotPassword}
                      className="text-xs text-[var(--jf-fg-muted)] underline decoration-white/30 underline-offset-2 transition-colors hover:text-white"
                    >
                      Forgot password?
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--jf-border)] bg-white/[0.03] p-3.5 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <CloudOff className="size-3.5 text-amber-300" aria-hidden="true" />
                  <span>Optional Supabase Cloud Sync not configured</span>
                </div>
                <p className="mt-1">
                  To enable Google/Email login and cloud sync, add{" "}
                  <code className="rounded bg-white/10 px-1 py-0.5 text-[11px] text-white">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="rounded bg-white/10 px-1 py-0.5 text-[11px] text-white">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{" "}
                  to <code className="rounded bg-white/10 px-1 py-0.5 text-[11px] text-white">.env.local</code> and run{" "}
                  <code className="rounded bg-white/10 px-1 py-0.5 text-[11px] text-white">supabase/schema.sql</code>.
                </p>
              </div>
            )}

            {authError && (
              <p role="alert" className="text-xs text-red-300">
                {authError}
              </p>
            )}
            {authMessage && (
              <p className="text-xs text-[#c4b5fd]">{authMessage}</p>
            )}
          </div>
        )}
      </section>

      {/* Profile Fields Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <h3 className="text-sm font-semibold text-white">Profile</h3>
        <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
          Personal details used for your account and greetings.
        </p>

        <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="jf-profile-first-name"
                className="block text-xs font-medium text-white/85"
              >
                First Name
              </label>
              <input
                id="jf-profile-first-name"
                type="text"
                maxLength={40}
                value={profile.firstName}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, firstName: e.target.value }))
                }
                placeholder="First name"
                className="mt-1.5 w-full rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="jf-profile-last-name"
                className="block text-xs font-medium text-white/85"
              >
                Last Name
              </label>
              <input
                id="jf-profile-last-name"
                type="text"
                maxLength={40}
                value={profile.lastName}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, lastName: e.target.value }))
                }
                placeholder="Last name"
                className="mt-1.5 w-full rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="jf-profile-email"
                className="block text-xs font-medium text-white/85"
              >
                Email
              </label>
              <input
                id="jf-profile-email"
                type="email"
                readOnly={isSignedIn}
                value={isSignedIn && auth.user ? auth.user.email : profile.email}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, email: e.target.value }))
                }
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none read-only:opacity-70"
              />
            </div>

            <div>
              <label
                htmlFor="jf-profile-timezone"
                className="block text-xs font-medium text-white/85"
              >
                Timezone (IANA)
              </label>
              <select
                id="jf-profile-timezone"
                value={profile.timezone}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, timezone: e.target.value }))
                }
                className="mt-1.5 w-full rounded-xl border border-[var(--jf-border-hover)] bg-[var(--jf-bg-card-elevated)] px-3 py-2 text-sm text-white focus:border-[var(--jf-accent)] focus:outline-none"
              >
                {timezoneOptions.map((tz) => (
                  <option
                    key={tz}
                    value={tz}
                    className="bg-[#141426] text-white"
                  >
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--jf-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
          >
            {profileSaved && <CheckCircle2 className="size-3.5" aria-hidden="true" />}
            <span>{profileSaved ? "Saved" : "Save profile"}</span>
          </button>
        </form>
      </section>

      {/* Cloud Sync Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="size-4 text-[#a78bfa]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-white">Cloud Sync</h3>
              <p className="text-xs text-[var(--jf-fg-muted)]">
                Settings, tasks, notes, focus stats and streaks sync automatically.
              </p>
            </div>
          </div>

          {isSignedIn && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void syncNow()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] disabled:opacity-50"
            >
              <RefreshCw
                className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{isSyncing ? "Syncing…" : "Sync now"}</span>
            </button>
          )}
        </div>

        <p
          role="status"
          data-testid="cloud-sync-status"
          className="mt-3 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3.5 py-2.5 text-xs text-[var(--jf-fg-muted)]"
        >
          {syncMessage}
        </p>
      </section>
    </div>
  );
}
