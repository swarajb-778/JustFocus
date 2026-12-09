"use client";

import { useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  Eye,
  Lock,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { isBreakPhase } from "@/features/timer/timerUtils";
import { useRoomManagerStore } from "./useRoomManager";
import { buildRoomUrl, formatParticipantCount } from "./roomUtils";

const STEPS = [
  {
    step: 1,
    title: "Open a room",
    description: "Name it so people know they're in the right place.",
  },
  {
    step: 2,
    title: "Send the link",
    description: "Friends, classmates, or your team. Joining is free.",
  },
  {
    step: 3,
    title: "Start the timer",
    description: "You start, pause, and skip. Everyone follows along.",
  },
] as const;

const SHARED_ITEMS = [
  "Shared timer, phase & breaks",
  "Theme & clock style",
  "Ambient sounds, music & quotes",
] as const;

const PRIVATE_ITEMS = [
  "Tasks & notepad",
  "Focus stats & streaks",
  "Display name & account",
] as const;

export function SettingsRoomsPanel() {
  const [roomName, setRoomName] = useState("");
  const [copied, setCopied] = useState(false);

  const activeRoom = useRoomManagerStore((s) => s.activeRoom);
  const isHost = useRoomManagerStore((s) => s.isHost);
  const isCreating = useRoomManagerStore((s) => s.isCreating);
  const error = useRoomManagerStore((s) => s.error);
  const createRoom = useRoomManagerStore((s) => s.createRoom);
  const hostAction = useRoomManagerStore((s) => s.hostAction);
  const closeRoom = useRoomManagerStore((s) => s.closeRoom);
  const leaveRoom = useRoomManagerStore((s) => s.leaveRoom);

  const roomMutedSounds = useAppStore((s) => s.roomMutedSounds);
  const setRoomMutedSounds = useAppStore((s) => s.setRoomMutedSounds);
  const pushToast = useAppStore((s) => s.pushToast);

  const isRunning = useTimerStore((s) => s.isRunning);
  const phase = useTimerStore((s) => s.phase);

  const roomUrl = activeRoom ? buildRoomUrl(activeRoom.id) : "";

  const handleOpenRoom = async (e: FormEvent) => {
    e.preventDefault();
    const created = await createRoom(roomName);
    if (created) {
      setRoomName("");
    }
  };

  const handleCopyLink = async () => {
    if (!roomUrl) return;
    try {
      await navigator.clipboard.writeText(roomUrl);
      setCopied(true);
      pushToast("Room link copied to clipboard.", { tone: "success" });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast("Could not copy automatically — select the link manually.", {
        tone: "warning",
      });
    }
  };

  return (
    <div
      data-testid="settings-rooms-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      {/* Pane Header — matches Flocus v2.6 (`34-settings-rooms-view.png`) */}
      <header>
        <div className="flex items-center gap-2.5">
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Focus together
          </h2>
          <span className="rounded-md bg-[#7432ff]/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#c4b5fd]">
            Beta
          </span>
        </div>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Focus alongside friends and keep each other on track.
        </p>
      </header>

      {/* 3-Step Cards */}
      <section
        aria-label="How shared rooms work"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {STEPS.map((item) => (
          <div
            key={item.step}
            className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-4"
          >
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#7432ff]/22 text-xs font-bold text-[#c4b5fd]">
              {item.step}
            </span>
            <h3 className="mt-3 text-sm font-semibold text-white">
              {item.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
              {item.description}
            </p>
          </div>
        ))}
      </section>

      {/* Active Room / Create Room Card */}
      {!activeRoom ? (
        <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
          <form onSubmit={(e) => void handleOpenRoom(e)} className="space-y-4">
            <div>
              <label
                htmlFor="jf-room-name-input"
                className="block text-sm font-semibold text-white"
              >
                Room name
              </label>
              <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
                Give your study session or focus block a recognizable title.
              </p>
              <input
                id="jf-room-name-input"
                type="text"
                maxLength={48}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Late-night study sprint"
                className="mt-2.5 w-full rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-500/12 px-3 py-2 text-xs text-red-200"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--jf-accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#7432ff]/25 transition-colors hover:bg-[var(--jf-accent-hover)] disabled:opacity-60"
            >
              <Users className="size-4" aria-hidden="true" />
              <span>{isCreating ? "Opening room…" : "Open a room"}</span>
            </button>
          </form>
        </section>
      ) : isHost ? (
        <section
          data-testid="active-hosted-room-card"
          className="space-y-4 rounded-2xl border border-[#7432ff]/35 bg-[var(--jf-bg-card)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-emerald-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Hosting live room
                </span>
              </div>
              <h3 className="mt-1 text-base font-bold text-white">
                {activeRoom.name}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--jf-border)] bg-white/[0.05] px-3 py-1 text-xs font-medium text-white/90">
              <Users className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
              <span>{formatParticipantCount(activeRoom.participantsCount)}</span>
            </span>
          </div>

          {/* Live Room Link */}
          <div>
            <label
              htmlFor="jf-live-room-link"
              className="block text-xs font-medium text-[var(--jf-fg-muted)]"
            >
              Room link
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="jf-live-room-link"
                type="text"
                readOnly
                value={roomUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3 py-2 text-xs text-white/90 focus:border-[var(--jf-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopyLink()}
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
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Host Timer Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--jf-border)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void hostAction(isRunning ? "pause" : "start")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12]"
              >
                {isRunning ? (
                  <>
                    <Pause className="size-3.5" aria-hidden="true" />
                    <span>Pause for everyone</span>
                  </>
                ) : (
                  <>
                    <Play className="size-3.5" aria-hidden="true" />
                    <span>Start for everyone</span>
                  </>
                )}
              </button>

              {isBreakPhase(phase) && (
                <button
                  type="button"
                  onClick={() => void hostAction("skip")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.12]"
                >
                  <SkipForward className="size-3.5" aria-hidden="true" />
                  <span>Skip break</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void hostAction("reset")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.12]"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void closeRoom()}
              className="rounded-xl border border-red-500/35 bg-red-500/12 px-3.5 py-2 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/22"
            >
              Close room
            </button>
          </div>
        </section>
      ) : (
        <section
          data-testid="active-guest-room-card"
          className="space-y-4 rounded-2xl border border-[#7432ff]/35 bg-[var(--jf-bg-card)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#c4b5fd]">
                You&apos;re in a shared room
              </span>
              <h3 className="mt-1 text-base font-bold text-white">
                {activeRoom.name}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--jf-border)] bg-white/[0.05] px-3 py-1 text-xs font-medium text-white/90">
              <Users className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
              <span>{formatParticipantCount(activeRoom.participantsCount)}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setRoomMutedSounds(!roomMutedSounds)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12]"
            >
              {roomMutedSounds ? (
                <>
                  <VolumeX className="size-3.5" aria-hidden="true" />
                  <span>Unmute sounds</span>
                </>
              ) : (
                <>
                  <Volume2 className="size-3.5" aria-hidden="true" />
                  <span>Mute sounds</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void leaveRoom()}
              className="rounded-xl border border-red-500/35 bg-red-500/12 px-3.5 py-2 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/22"
            >
              Leave room
            </button>
          </div>
        </section>
      )}

      {/* Everyone sees vs Stays private */}
      <section
        aria-label="Room privacy overview"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <div className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Eye className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
            <span>Everyone sees</span>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--jf-fg-muted)]">
            {SHARED_ITEMS.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-[#a78bfa]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Lock className="size-3.5 text-emerald-400" aria-hidden="true" />
            <span>Stays private</span>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--jf-fg-muted)]">
            {PRIVATE_ITEMS.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
