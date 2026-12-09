"use client";

import { useState } from "react";
import { Check, Copy, LogOut, Volume2, VolumeX } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useRoomManagerStore } from "./useRoomManager";
import { buildRoomUrl, formatParticipantBadge } from "./roomUtils";

export interface RoomBannerProps {
  className?: string;
}

/**
 * Floating top pill banner rendered whenever the user is hosting or joined
 * inside a Shared Focus Room (`/r/:id`).
 */
export function RoomBanner({ className = "" }: RoomBannerProps) {
  const [copied, setCopied] = useState(false);

  const activeRoom = useRoomManagerStore((s) => s.activeRoom);
  const storeIsHost = useRoomManagerStore((s) => s.isHost);
  const leaveRoom = useRoomManagerStore((s) => s.leaveRoom);
  const closeRoom = useRoomManagerStore((s) => s.closeRoom);

  const appRoomState = useAppStore((s) => s.roomState);
  const roomMutedSounds = useAppStore((s) => s.roomMutedSounds);
  const setRoomMutedSounds = useAppStore((s) => s.setRoomMutedSounds);
  const pushToast = useAppStore((s) => s.pushToast);

  const room = activeRoom ?? appRoomState;
  if (!room) return null;

  const isHost = activeRoom ? storeIsHost : Boolean(room.isHost);

  const handleCopyLink = async () => {
    const url = buildRoomUrl(room.id);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      pushToast("Room link copied.", { tone: "success" });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast("Could not copy room link.", { tone: "warning" });
    }
  };

  return (
    <div
      data-testid="room-banner"
      role="region"
      aria-label="Shared focus room status"
      className={`mx-auto mt-3 flex w-fit max-w-[94vw] flex-wrap items-center justify-center gap-2 rounded-full border border-[var(--jf-border-hover)] bg-[var(--jf-bg-drawer)] px-3.5 py-1.5 text-xs text-[var(--jf-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-xl ${className}`}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(34,197,94,0.8)]"
        />
        <span className="text-[var(--jf-fg-muted)]">
          {isHost ? "Hosting" : "You're in"}
        </span>
        <span className="max-w-[180px] truncate font-semibold text-white">
          {room.name}
        </span>
        <span className="text-[var(--jf-fg-muted)]">
          · {formatParticipantBadge(room.participantsCount)}
        </span>
      </div>

      <span
        aria-hidden="true"
        className="hidden h-3.5 w-px bg-white/15 sm:inline-block"
      />

      <div className="flex items-center gap-1.5">
        {isHost && (
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/18"
          >
            {copied ? (
              <>
                <Check className="size-3 text-emerald-400" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="size-3" aria-hidden="true" />
                <span>Copy link</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setRoomMutedSounds(!roomMutedSounds)}
          className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/18"
        >
          {roomMutedSounds ? (
            <>
              <VolumeX className="size-3 text-amber-300" aria-hidden="true" />
              <span>Unmute sounds</span>
            </>
          ) : (
            <>
              <Volume2 className="size-3" aria-hidden="true" />
              <span>Mute sounds</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => void (isHost ? closeRoom() : leaveRoom())}
          className="inline-flex items-center gap-1 rounded-full border border-red-500/35 bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-200 transition-colors hover:bg-red-500/25"
        >
          <LogOut className="size-3" aria-hidden="true" />
          <span>{isHost ? "Close room" : "Leave room"}</span>
        </button>
      </div>
    </div>
  );
}
