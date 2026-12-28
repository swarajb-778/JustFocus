import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RoomRecord } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import {
  RATE_LIMIT_BACKOFF_MS,
  RoomBanner,
  RoomJoinModal,
  useRoomManagerStore,
} from "@/features/rooms";

const SAMPLE_ROOM: RoomRecord = {
  id: "room-abc",
  name: "Midnight Study Club",
  mode: "pomodoro",
  options: {
    focusTheme: { focusTheme: "LofiClouds" },
    pomodorotimer: {
      mode: "pomodoro",
      pomodoroDuration: 3000,
      shortBreakDuration: 600,
    },
    sounds: {
      active: [
        { id: "rain", volume: 0.5 },
        { id: "cafe", volume: 0.4 },
      ],
    },
  },
  state: {
    action: "start",
    phase: "pomodoro",
    mode: "pomodoro",
    durationSec: 3000,
    remainingSec: 2990,
    isRunning: true,
    startedAt: Date.now() - 10_000,
    updatedAt: Date.now(),
    cycleCount: 0,
  },
  participantsCount: 3,
};

describe("Shared Timer Rooms feature", () => {
  beforeEach(() => {
    useRoomManagerStore.getState().resetRoomManagerForTest();
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useTimerStore.getState().resetStoreForTest();
    useAppStore.getState().setRoomState(null);
    useAppStore.getState().setRoomMutedSounds(false);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    useRoomManagerStore.getState().resetRoomManagerForTest();
  });

  it.each([
    ["somebody else", "their-id", true],
    ["the same person on another device", "my-id", false],
  ])("hosted by %s: joining replaces the own timer = %s", async (_who, hostId, isReplaced) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 500 }));
    useAppStore.getState().setAuthUser({ id: "my-id", email: "me@example.com" });
    const { changedAt } = useTimerStore.getState();
    await useRoomManagerStore.getState().joinRoom({ ...SAMPLE_ROOM, hostId });
    expect(useTimerStore.getState().roomControlled).toBe(true);
    expect(useTimerStore.getState().changedAt > changedAt).toBe(isReplaced);
    useAppStore.getState().setAuthUser(null, "anonymous");
  });

  it("joins a room non-destructively, syncs remote timer state, and restores setup on leave", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          participants: 4,
          participantsCount: 4,
          state: SAMPLE_ROOM.state,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    useSettingsStore.getState().setModeTheme("focus", "Thermal");

    await useRoomManagerStore.getState().joinRoom(SAMPLE_ROOM);

    // Effective settings reflect host's theme, while guest's saved settings stay untouched!
    expect(
      useSettingsStore.getState().effectiveSettings().focusTheme.focusTheme
    ).toBe("LofiClouds");
    expect(useSettingsStore.getState().settings.focusTheme.focusTheme).toBe(
      "Thermal"
    );
    expect(useSettingsStore.getState().presetMeta?.source).toBe("room");

    // Timer store is driven by remote host state
    expect(useTimerStore.getState().roomControlled).toBe(true);
    expect(useTimerStore.getState().isRunning).toBe(true);
    expect(useTimerStore.getState().durationSec).toBe(3000);
    expect(useRoomManagerStore.getState().activeRoom?.participantsCount).toBe(4);

    // Leaving room clears overlay and restores guest's original saved settings
    await useRoomManagerStore.getState().leaveRoom();
    expect(useRoomManagerStore.getState().activeRoom).toBeNull();
    expect(useSettingsStore.getState().presetOverlay).toBeNull();
    expect(
      useSettingsStore.getState().effectiveSettings().focusTheme.focusTheme
    ).toBe("Thermal");
    expect(useTimerStore.getState().roomControlled).toBe(false);
  });

  it("applies 32-second backoff when polling hits HTTP 429", async () => {
    useRoomManagerStore.setState({ activeRoom: SAMPLE_ROOM, isHost: false });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "Rate limited" }), { status: 429 })
    );

    const before = Date.now();
    await useRoomManagerStore.getState().pollRoomOnce();
    const after = useRoomManagerStore.getState().rateLimitUntil;

    expect(after).toBeGreaterThanOrEqual(before + RATE_LIMIT_BACKOFF_MS - 50);
  });

  it("tells the user why the server refused to open another room", async () => {
    const error = "Too many rooms were created in the last hour.";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error }), { status: 429 })
    );
    expect(await useRoomManagerStore.getState().createRoom("Club")).toBeNull();
    expect(useRoomManagerStore.getState()).toMatchObject({
      isCreating: false,
      error,
    });
  });

  it("renders RoomJoinModal with participant count, sound preview, and join/decline buttons", () => {
    const onJoin = vi.fn();
    const onDecline = vi.fn();

    render(
      <RoomJoinModal
        room={SAMPLE_ROOM}
        onJoin={onJoin}
        onDecline={onDecline}
      />
    );

    expect(screen.getByText("Midnight Study Club")).toBeTruthy();
    expect(screen.getByText("3 people here")).toBeTruthy();
    expect(
      screen.getByText(
        "Starts playing Rain + Bustling Café when you join"
      )
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Join this room" }));
    expect(onJoin).toHaveBeenCalledWith(SAMPLE_ROOM);

    fireEvent.click(screen.getByRole("button", { name: "Use mine instead" }));
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it("renders RoomBanner and toggles roomMutedSounds in useAppStore", () => {
    useRoomManagerStore.setState({ activeRoom: SAMPLE_ROOM, isHost: false });
    render(<RoomBanner />);

    expect(screen.getByText("Midnight Study Club")).toBeTruthy();
    expect(screen.getByText(/3 here/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mute sounds" }));
    expect(useAppStore.getState().roomMutedSounds).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Unmute sounds" }));
    expect(useAppStore.getState().roomMutedSounds).toBe(false);
  });

  describe("a host who reloads the page", () => {
    const HOSTED_KEY = "justfocus_hosted_room_v1";
    const reply = (status: number, body: unknown = {}) =>
      vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async () => new Response(JSON.stringify(body), { status }));

    beforeEach(() => {
      window.sessionStorage.setItem(
        HOSTED_KEY,
        JSON.stringify({ id: SAMPLE_ROOM.id, ownerToken: "secret" })
      );
    });

    it("gets control of the room back", async () => {
      reply(200, SAMPLE_ROOM);
      expect(await useRoomManagerStore.getState().resumeHostedRoom()).toBe(true);
      expect(useRoomManagerStore.getState()).toMatchObject({
        isHost: true,
        activeRoom: { id: SAMPLE_ROOM.id },
      });
    });

    it("keeps the proof of ownership through a temporary failure and retries", async () => {
      vi.useFakeTimers();
      try {
        reply(503);
        expect(await useRoomManagerStore.getState().resumeHostedRoom()).toBe(true);
        expect(window.sessionStorage.getItem(HOSTED_KEY)).toContain("secret");

        reply(200, SAMPLE_ROOM);
        await vi.advanceTimersByTimeAsync(5_000);
        expect(useRoomManagerStore.getState().isHost).toBe(true);
      } finally {
        useRoomManagerStore.getState().resetRoomManagerForTest();
        vi.useRealTimers();
      }
    });

    it("forgets a room that no longer exists", async () => {
      reply(404);
      expect(await useRoomManagerStore.getState().resumeHostedRoom()).toBe(false);
      expect(window.sessionStorage.getItem(HOSTED_KEY)).toBeNull();
    });
  });
});
