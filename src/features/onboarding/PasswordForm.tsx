"use client";

import { useState, type FormEvent } from "react";
import { MIN_PASSWORD_LENGTH, setAccountPassword } from "@/lib/supabase/auth";
import { useAppStore } from "@/store/useAppStore";

/** Lets Google users add a password, and email users change theirs. */
export function PasswordForm({ email }: { email: string }) {
  const pushToast = useAppStore((s) => s.pushToast);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await setAccountPassword(password);
      if (result.error) {
        setError(result.error);
        return;
      }
      setPassword("");
      pushToast("Password saved. You can now log in with Google or email.", {
        tone: "success",
      });
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mt-4 border-t border-[var(--jf-border)] pt-4"
    >
      <label
        htmlFor="jf-account-new-password"
        className="block text-sm font-semibold text-white"
      >
        Set or change password
      </label>
      <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
        Google and email open the same account. Add a password to also log in by
        email.
      </p>
      <input type="hidden" autoComplete="username" value={email} readOnly />
      <div className="mt-2.5 flex flex-wrap gap-2">
        <input
          id="jf-account-new-password"
          type="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={`New password (min ${MIN_PASSWORD_LENGTH} characters)`}
          className="min-w-0 flex-1 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-[var(--jf-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)] disabled:opacity-60"
        >
          {busy ? "Saving…" : "Save password"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}
