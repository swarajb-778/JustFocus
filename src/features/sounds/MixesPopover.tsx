"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AudioLines,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  MAX_MIX_NAME_LENGTH,
  MAX_SAVED_MIXES,
  formatMixSummary,
  getMixState,
  suggestMixName,
} from "./mixUtils";
import { useSoundscapeStore } from "./useSoundscapeStore";

export function MixesPopover() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const mixes = useSettingsStore((s) => s.settings.soundMixes.mixes);
  const activeSounds = useSoundscapeStore((s) => s.activeSounds);
  const loadedMixId = useSoundscapeStore((s) => s.loadedMixId);
  const saveNewMix = useSoundscapeStore((s) => s.saveNewMix);
  const updateMix = useSoundscapeStore((s) => s.updateMix);
  const renameMix = useSoundscapeStore((s) => s.renameMix);
  const deleteMix = useSoundscapeStore((s) => s.deleteMix);
  const loadMix = useSoundscapeStore((s) => s.loadMix);

  const [open, setOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const loadedMix = mixes.find((m) => m.id === loadedMixId) ?? null;
  const mixState = getMixState(loadedMix, activeSounds);
  const atMixLimit = mixes.length >= MAX_SAVED_MIXES;
  const canSaveCurrent = activeSounds.length > 0 && !atMixLimit;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setIsCreating(false);
        setRenamingId(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (renamingId) {
          setRenamingId(null);
        } else if (isCreating) {
          setIsCreating(false);
        } else {
          setOpen(false);
        }
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, isCreating, renamingId]);

  const handleOpenCreateForm = () => {
    if (!canSaveCurrent) return;
    setRenamingId(null);
    setDraftName(suggestMixName(activeSounds));
    setIsCreating(true);
  };

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    const created = saveNewMix(draftName);
    if (created) {
      setIsCreating(false);
      setDraftName("");
    }
  };

  const handleStartRename = (id: string, currentName: string) => {
    setIsCreating(false);
    setRenamingId(id);
    setRenameDraft(currentName);
  };

  const handleRenameSubmit = (event: FormEvent, id: string) => {
    event.preventDefault();
    const updated = renameMix(id, renameDraft);
    if (updated) {
      setRenamingId(null);
      setRenameDraft("");
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
          open || mixState === "current" || mixState === "edited"
            ? "border-[var(--jf-accent)]/70 bg-[#7432ff]/20 text-white"
            : "border-white/[0.1] bg-white/[0.05] text-white/85 hover:border-white/[0.18] hover:bg-white/[0.1] hover:text-white"
        }`}
      >
        <AudioLines className="size-3.5" />
        <span>Mixes</span>
        {mixState === "current" && (
          <span
            aria-label="Saved mix active"
            className="size-1.5 rounded-full bg-[var(--jf-accent)]"
          />
        )}
        {mixState === "edited" && (
          <span
            aria-label="Mix has unsaved changes"
            className="size-1.5 rounded-full bg-amber-400"
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Soundscape mixes"
          className="absolute top-full right-0 z-40 mt-2 w-[310px] rounded-xl border border-white/12 bg-[#121324]/98 p-3.5 text-left text-white shadow-[var(--jf-shadow-popover)] backdrop-blur-xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-2 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Mixes</h3>
              <p className="mt-0.5 text-xs text-white/55">
                Your saved sounds and mixes.
              </p>
            </div>
            {mixes.length > 0 && (
              <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-medium text-white/60">
                {mixes.length}/{MAX_SAVED_MIXES}
              </span>
            )}
          </div>

          {/* Dirty-state action bar when loaded mix has been edited */}
          {loadedMix && mixState === "edited" && (
            <div className="mb-3 rounded-lg border border-amber-400/25 bg-amber-400/[0.08] p-2.5">
              <p className="truncate text-[11px] font-medium text-amber-200">
                Edited “{loadedMix.name}”
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateMix(loadedMix.id)}
                  className="flex-1 rounded-md bg-[var(--jf-accent)] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
                >
                  Update mix
                </button>
                <button
                  type="button"
                  disabled={atMixLimit}
                  onClick={handleOpenCreateForm}
                  className="flex-1 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-white/[0.12] disabled:opacity-40"
                >
                  Save as new
                </button>
              </div>
            </div>
          )}

          {/* Cleared state quick restore */}
          {loadedMix && mixState === "cleared" && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2">
              <span className="truncate text-[11px] text-white/70">
                “{loadedMix.name}” cleared
              </span>
              <button
                type="button"
                onClick={() => loadMix(loadedMix.id)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-medium text-white hover:bg-white/20"
              >
                <RotateCcw className="size-3" />
                <span>Restore</span>
              </button>
            </div>
          )}

          {/* Mix List or Empty State */}
          {mixes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/15 bg-white/[0.02] px-4 py-5 text-center text-xs leading-relaxed text-white/55">
              Turn on a few sounds, set their volumes, then save them here.
            </div>
          ) : (
            <ul
              aria-label="Saved soundscape mixes"
              className="jf-scroll max-h-[220px] space-y-1.5 overflow-y-auto pr-0.5"
            >
              {mixes.map((mix) => {
                const isLoaded = mix.id === loadedMixId;
                const isRenaming = renamingId === mix.id;

                return (
                  <li
                    key={mix.id}
                    className={`rounded-lg border transition-colors ${
                      isLoaded
                        ? "border-[var(--jf-accent)]/70 bg-[#7432ff]/18"
                        : "border-white/[0.07] bg-white/[0.03] hover:border-white/[0.14] hover:bg-white/[0.06]"
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => handleRenameSubmit(e, mix.id)}
                        className="flex items-center gap-1 p-1.5"
                      >
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          maxLength={MAX_MIX_NAME_LENGTH}
                          aria-label="Rename mix"
                          autoFocus
                          className="h-7 min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2 text-xs text-white focus:border-[var(--jf-accent)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save mix name"
                          className="rounded-md bg-[var(--jf-accent)] p-1.5 text-white hover:bg-[var(--jf-accent-hover)]"
                        >
                          <Check className="size-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel rename"
                          onClick={() => setRenamingId(null)}
                          className="rounded-md p-1.5 text-white/55 hover:bg-white/10 hover:text-white"
                        >
                          <X className="size-3" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1.5 px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => loadMix(mix.id)}
                          className="flex min-w-0 flex-1 flex-col items-start text-left"
                        >
                          <span className="flex w-full items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-white">
                              {mix.name}
                            </span>
                            {isLoaded && mixState === "current" && (
                              <span className="shrink-0 rounded-full bg-[var(--jf-accent)]/30 px-1.5 py-px text-[9px] font-semibold text-purple-200">
                                Active
                              </span>
                            )}
                            {isLoaded && mixState === "edited" && (
                              <span className="shrink-0 rounded-full bg-amber-400/20 px-1.5 py-px text-[9px] font-semibold text-amber-200">
                                Edited
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 w-full truncate text-[10px] text-white/50">
                            {formatMixSummary(mix)}
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`Rename ${mix.name}`}
                            onClick={() => handleStartRename(mix.id, mix.name)}
                            className="rounded-md p-1 text-white/45 transition-colors hover:bg-white/10 hover:text-white"
                          >
                            <Pencil className="size-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${mix.name}`}
                            onClick={() => deleteMix(mix.id)}
                            className="rounded-md p-1 text-white/45 transition-colors hover:bg-red-500/15 hover:text-red-300"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Footer: + Save current sounds */}
          <div className="mt-3 border-t border-white/[0.08] pt-3">
            {isCreating ? (
              <form
                onSubmit={handleCreateSubmit}
                className="flex flex-col gap-2"
              >
                <label
                  htmlFor="jf-new-mix-name"
                  className="text-[11px] font-medium text-white/75"
                >
                  Mix name
                </label>
                <input
                  id="jf-new-mix-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={MAX_MIX_NAME_LENGTH}
                  placeholder={suggestMixName(activeSounds)}
                  autoFocus
                  className="h-8 w-full rounded-lg border border-white/15 bg-black/40 px-2.5 text-xs text-white placeholder:text-white/40 focus:border-[var(--jf-accent)] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsCreating(false)}
                    className="rounded-lg px-2.5 py-1.5 text-xs text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--jf-accent)] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
                  >
                    Save mix
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                disabled={!canSaveCurrent}
                onClick={handleOpenCreateForm}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="size-3.5" />
                <span>
                  {atMixLimit
                    ? `Maximum ${MAX_SAVED_MIXES} mixes saved`
                    : "Save current sounds"}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
