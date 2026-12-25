"use client";

/** Shown instead of a blank page when something in the dashboard crashes. */
export default function ErrorScreen() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#050509] px-6 text-center text-white">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-sm text-white/65">
        Your timer, tasks and notes are saved on this device. Reload to continue
        where you left off.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-2 rounded-xl bg-[var(--jf-accent)] px-5 py-2 text-sm font-semibold transition-colors hover:bg-[var(--jf-accent-hover)]"
      >
        Reload
      </button>
    </main>
  );
}
