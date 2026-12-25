"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { ShareGroupId } from "@/types";
import { OWNER_TOKEN_HEADER } from "@/lib/ownerToken";
import { useAppStore } from "@/store/useAppStore";
import {
  extractShareGroups,
  useSettingsStore,
} from "@/store/useSettingsStore";
import {
  ALL_SHARE_GROUP_IDS,
  SHARE_GROUPS,
  buildPresetUrl,
  readLastShareLink,
  summarizeShareSelection,
  writeLastShareLink,
  type SavedShareLinkMeta,
} from "./shareUtils";

export function SettingsSharePanel() {
  const settings = useSettingsStore((s) => s.settings);
  const pushToast = useAppStore((s) => s.pushToast);

  const [setupName, setSetupName] = useState("");
  const [selectedGroups, setSelectedGroups] = useState<ShareGroupId[]>([
    ...ALL_SHARE_GROUP_IDS,
  ]);
  const [savedLink, setSavedLink] = useState<SavedShareLinkMeta | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const existing = readLastShareLink();
    if (existing) {
      setSavedLink(existing);
      setSetupName(existing.name);
      if (existing.groups.length > 0) {
        setSelectedGroups(existing.groups);
      }
    }
  }, []);

  const includedSummary = useMemo(
    () => summarizeShareSelection(settings, selectedGroups),
    [settings, selectedGroups]
  );

  const toggleGroup = (id: ShareGroupId) => {
    setSelectedGroups((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateLink = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedGroups.length === 0 || isSaving) return;

    setIsSaving(true);
    setError(null);

    try {
      const options = extractShareGroups(settings, selectedGroups);
      const name = setupName.trim() || "Deep work 50/10";
      const res = await fetch("/api/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          groups: selectedGroups,
          options,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Could not create share link.");
        setIsSaving(false);
        return;
      }

      const data = (await res.json()) as {
        id: string;
        name: string;
        groups: ShareGroupId[];
        updatedAt?: string;
        ownerToken?: string;
      };
      const meta: SavedShareLinkMeta = {
        id: data.id,
        name: data.name,
        groups: data.groups ?? selectedGroups,
        url: buildPresetUrl(data.id),
        updatedAt: data.updatedAt ?? new Date().toISOString(),
        ownerToken: data.ownerToken,
      };
      setSavedLink(meta);
      writeLastShareLink(meta);
      setIsSaving(false);
      pushToast("Share link created!", { tone: "success" });
    } catch {
      setError("Network error while creating share link.");
      setIsSaving(false);
    }
  };

  const handleUpdateLink = async () => {
    if (!savedLink || selectedGroups.length === 0 || isUpdating) return;
    setIsUpdating(true);
    setError(null);

    try {
      const options = extractShareGroups(settings, selectedGroups);
      const name = setupName.trim() || savedLink.name;
      const res = await fetch(
        `/api/presets/${encodeURIComponent(savedLink.id)}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            [OWNER_TOKEN_HEADER]: savedLink.ownerToken ?? "",
          },
          body: JSON.stringify({
            name,
            groups: selectedGroups,
            options,
          }),
        }
      );

      if (!res.ok) {
        // Links made before ownership existed can't be edited, only replaced
        if (res.status === 404 || res.status === 403) {
          setIsUpdating(false);
          setSavedLink(null);
          writeLastShareLink(null);
          setError("This link can no longer be edited. Create a new share link instead.");
          return;
        }
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Could not update share link.");
        setIsUpdating(false);
        return;
      }

      const data = (await res.json()) as {
        id: string;
        name: string;
        groups: ShareGroupId[];
        updatedAt?: string;
      };
      const meta: SavedShareLinkMeta = {
        id: data.id,
        name: data.name,
        groups: data.groups ?? selectedGroups,
        url: buildPresetUrl(data.id),
        updatedAt: data.updatedAt ?? new Date().toISOString(),
        ownerToken: savedLink.ownerToken,
      };
      setSavedLink(meta);
      writeLastShareLink(meta);
      setIsUpdating(false);
      pushToast("Share link updated with your latest setup.", {
        tone: "success",
      });
    } catch {
      setError("Network error while updating share link.");
      setIsUpdating(false);
    }
  };

  const handleDeleteLink = async () => {
    if (!savedLink || isDeleting) return;
    setIsDeleting(true);
    setError(null);

    try {
      const res = await fetch(
        `/api/presets/${encodeURIComponent(savedLink.id)}`,
        {
          method: "DELETE",
          headers: { [OWNER_TOKEN_HEADER]: savedLink.ownerToken ?? "" },
        }
      );
      if (res.status === 403) {
        setSavedLink(null);
        writeLastShareLink(null);
        setIsDeleting(false);
        pushToast(
          "This older link can't be deleted from here. It was removed from this device only.",
          { tone: "warning", durationMs: 7000 }
        );
        return;
      }
      if (!res.ok && res.status !== 404) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Could not delete share link.");
        setIsDeleting(false);
        return;
      }
    } catch {
      setError("Network error while deleting share link.");
      setIsDeleting(false);
      return;
    }

    setSavedLink(null);
    writeLastShareLink(null);
    setIsDeleting(false);
    pushToast("Share link deleted.", { tone: "info" });
  };

  const handleCopy = async () => {
    if (!savedLink) return;
    try {
      await navigator.clipboard.writeText(savedLink.url);
      setCopied(true);
      pushToast("Setup link copied to clipboard.", { tone: "success" });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast("Could not copy automatically — select the link manually.", {
        tone: "warning",
      });
    }
  };

  return (
    <div
      data-testid="settings-share-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      {/* Header — matches Flocus v2.6 (`36-settings-share-view.png`) */}
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Share your setup
        </h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Share a link to your JustFocus setup.
        </p>
      </header>

      {/* Main Builder Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <form onSubmit={(e) => void handleCreateLink(e)} className="space-y-5">
          {/* Name this setup */}
          <div>
            <label
              htmlFor="jf-share-setup-name"
              className="block text-sm font-semibold text-white"
            >
              Name this setup
            </label>
            <p className="mt-1 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
              A link can carry your theme, timer, clock, sounds, music and quotes.
              It never carries your notes, tasks, stats or uploaded backgrounds.
            </p>
            <input
              id="jf-share-setup-name"
              type="text"
              maxLength={64}
              value={setupName}
              onChange={(e) => setSetupName(e.target.value)}
              placeholder="Deep work 50/10"
              className="mt-3 w-full rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
            />
          </div>

          {/* What to include (6 checkboxes in 3x2 grid) */}
          <div>
            <div className="text-sm font-semibold text-white">
              What to include
            </div>
            <p className="mt-1 text-xs text-[var(--jf-fg-muted)]">
              Anything left out stays as the person opening the link already has it.
            </p>

            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {SHARE_GROUPS.map((group) => {
                const checked = selectedGroups.includes(group.id);
                return (
                  <label
                    key={group.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--jf-border)] bg-white/[0.02] px-3 py-2.5 text-sm font-medium text-white transition-colors hover:border-[var(--jf-border-hover)] hover:bg-white/[0.04]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleGroup(group.id)}
                      className="size-4 rounded border-white/25 accent-[var(--jf-accent)]"
                    />
                    <span>{group.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Summary of included groups */}
          {includedSummary.length > 0 && (
            <div className="rounded-xl border border-[var(--jf-border)] bg-white/[0.025] p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--jf-fg-subtle)]">
                Snapshot preview ({includedSummary.length} of 6 included)
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {includedSummary.map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--jf-border)] bg-white/[0.05] px-2.5 py-1 text-[11px] text-white/90"
                  >
                    <span className="text-[var(--jf-fg-subtle)]">
                      {item.label}:
                    </span>
                    <span className="font-medium">{item.summary}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/12 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </p>
          )}

          {!savedLink ? (
            <button
              type="submit"
              disabled={isSaving || selectedGroups.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--jf-accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#7432ff]/25 transition-colors hover:bg-[var(--jf-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Link2 className="size-4" aria-hidden="true" />
              <span>
                {isSaving ? "Creating link…" : "Create share link"}
              </span>
            </button>
          ) : (
            <div
              data-testid="active-share-link-box"
              className="space-y-3 rounded-xl border border-[#7432ff]/35 bg-[#7432ff]/10 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#e9d5ff]">
                  Your shareable link is ready
                </span>
                <a
                  href={`/p/${savedLink.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#c4b5fd] hover:text-white"
                >
                  <span>Open link</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  aria-label="Shareable setup URL"
                  value={savedLink.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-xl border border-[var(--jf-border-hover)] bg-[#0c0b17] px-3 py-2 text-xs text-white focus:border-[var(--jf-accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--jf-accent)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
                >
                  {copied ? (
                    <>
                      <Check className="size-3.5" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={isUpdating || selectedGroups.length === 0}
                  onClick={() => void handleUpdateLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--jf-border-hover)] bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`size-3.5 ${isUpdating ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>{isUpdating ? "Updating…" : "Update link"}</span>
                </button>

                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleDeleteLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/12 px-3 py-1.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/22 disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>{isDeleting ? "Deleting…" : "Delete link"}</span>
                </button>
              </div>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
