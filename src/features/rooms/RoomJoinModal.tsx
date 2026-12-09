"use client";

import { useEffect, useId, useMemo, useRef } from "react";
import { ShieldCheck, Users, Volume2 } from "lucide-react";
import type { RoomRecord } from "@/types";
import { useRoomManagerStore } from "./useRoomManager";
import {
  formatParticipantCount,
  formatRoomSoundPreview,
  summarizeRoomOptions,
} from "./roomUtils";

export interface RoomJoinModalProps {
  /** Optional explicit room override; defaults to `useRoomManagerStore().pendingJoinRoom`. */
  room?: RoomRecord | null;
  onJoin?: (room: RoomRecord) => void | Promise<void>;
  onDecline?: () => void;
}

/**
 * Native `<dialog closedby="any">` join preview card shown when opening `/r/:id`.
 * Compliant with Modern Web Guidance (top-layer modal, native Esc/light-dismiss,
 * `<h1>` accessible heading, no manual `role="dialog"` or `aria-modal`).
 */
export function RoomJoinModal({
  room: roomProp,
  onJoin,
  onDecline,
}: RoomJoinModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const pendingJoinRoom = useRoomManagerStore((s) => s.pendingJoinRoom);
  const isJoining = useRoomManagerStore((s) => s.isJoining);
  const joinRoom = useRoomManagerStore((s) => s.joinRoom);
  const dismissJoinPrompt = useRoomManagerStore((s) => s.dismissJoinPrompt);

  const room = roomProp !== undefined ? roomProp : pendingJoinRoom;
  const isOpen = room !== null;

  const summaryItems = useMemo(
    () => (room ? summarizeRoomOptions(room.options, room.mode) : []),
    [room]
  );

  const soundPreview = useMemo(
    () => (room ? formatRoomSoundPreview(room.options) : null),
    [room]
  );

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

  const handleDecline = () => {
    if (onDecline) {
      onDecline();
    } else {
      dismissJoinPrompt();
    }
  };

  const handleJoin = async () => {
    if (!room) return;
    if (onJoin) {
      await onJoin(room);
    } else {
      await joinRoom(room);
    }
  };

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    if (isOpen) {
      handleDecline();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={handleClose}
      data-testid="room-join-modal"
      className="m-auto w-[min(92vw,460px)] overflow-hidden p-0 text-left"
    >
      {room && (
        <div className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-[#7432ff]/22 px-2.5 py-1 text-[11px] font-semibold text-[#c4b5fd]">
              Shared Focus Room
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--jf-border)] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-white/85">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              <Users className="size-3 text-[#a78bfa]" aria-hidden="true" />
              <span>{formatParticipantCount(room.participantsCount)}</span>
            </span>
          </div>

          <h1
            id={titleId}
            className="mt-4 text-xl font-bold tracking-tight text-white"
          >
            {room.name}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
            Your timer stays synced with the host while you&apos;re in this room.
          </p>

          {/* Included options summary */}
          {summaryItems.length > 0 && (
            <div className="mt-4 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--jf-fg-subtle)]">
                Included setup
              </div>
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                {summaryItems.map((item) => (
                  <div key={item.id}>
                    <dt className="text-[11px] text-[var(--jf-fg-subtle)]">
                      {item.label}
                    </dt>
                    <dd className="truncate font-medium text-white/95">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Sound preview notice */}
          {soundPreview && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#7432ff]/30 bg-[#7432ff]/12 px-3.5 py-2.5 text-xs text-[#e9d5ff]">
              <Volume2 className="size-4 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
              <span>{soundPreview}</span>
            </div>
          )}

          {/* Primary / Secondary actions */}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
            <button
              type="button"
              autoFocus
              disabled={isJoining}
              onClick={() => void handleJoin()}
              className="inline-flex flex-1 items-center justify-center rounded-xl bg-[var(--jf-accent)] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#7432ff]/25 transition-colors hover:bg-[var(--jf-accent-hover)] disabled:opacity-60"
            >
              {isJoining ? "Joining…" : "Join this room"}
            </button>
            <button
              type="button"
              onClick={handleDecline}
              className="inline-flex items-center justify-center rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.05] px-4 py-2.5 text-sm font-medium text-white/90 transition-colors hover:bg-white/[0.1]"
            >
              Use mine instead
            </button>
          </div>

          {/* Privacy & non-destructive reassurance */}
          <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-[var(--jf-fg-subtle)]">
            <ShieldCheck
              className="mt-0.5 size-3.5 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>
              Your own theme, tasks, notes, and stats stay private and untouched —
              everything returns to your setup as soon as you leave.
            </span>
          </p>
        </div>
      )}
    </dialog>
  );
}
