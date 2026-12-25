import { beforeEach, describe, expect, it } from "vitest";
import {
  PRESENCE_TTL_MS,
  clearMemoryStore,
  createMemoryRoom,
  getMemoryRoom,
  recordMemoryRoomPresence,
  sanitizeRoomState,
} from "@/app/api/_lib/memoryStore";
import { POST as createPreset } from "@/app/api/presets/route";
import {
  DELETE as deletePreset,
  GET as getPreset,
  PUT as updatePreset,
} from "@/app/api/presets/[id]/route";
import { POST as createRoom } from "@/app/api/rooms/route";
import {
  DELETE as deleteRoom,
  GET as getRoom,
} from "@/app/api/rooms/[id]/route";
import { POST as updateRoomState } from "@/app/api/rooms/[id]/state/route";
import { POST as heartbeatRoomPresence } from "@/app/api/rooms/[id]/presence/route";
import { OWNER_TOKEN_HEADER } from "@/lib/ownerToken";
import {
  DEFAULT_SETTINGS,
  extractShareGroups,
  useSettingsStore,
} from "@/store/useSettingsStore";

/** Set after creating a room or preset, like the creator's browser does. */
let ownerToken = "";

function jsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      [OWNER_TOKEN_HEADER]: ownerToken,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Next.js API Routes (Local Memory Fallback)", () => {
  beforeEach(() => {
    clearMemoryStore();
    ownerToken = "";
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  describe("/api/presets CRUD + non-destructive overlay extraction", () => {
    it("creates, fetches, updates, and deletes a shared setup preset while stripping private fields", async () => {
      const customSettings = structuredClone(DEFAULT_SETTINGS);
      customSettings.focusTheme.focusTheme = "LofiClouds";
      customSettings.pomodorotimer.pomodoroDuration = 3000;
      customSettings.pomodorotimer.shortBreakDuration = 600;
      customSettings.extras.dashboardName = "Secret Private Name";

      const extracted = extractShareGroups(customSettings, ["theme", "timer"]);

      // Inject private fields into request body to verify API sanitization
      const createRes = await createPreset(
        jsonRequest("http://localhost:3000/api/presets", "POST", {
          name: "Deep work 50/10",
          groups: ["theme", "timer"],
          options: {
            ...extracted,
            extras: { dashboardName: "ShouldBeStripped" },
            customBackgrounds: { uploads: [{ id: "private-upload" }] },
          },
        })
      );

      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as {
        id: string;
        name: string;
        url: string;
        groups: string[];
        options: Record<string, unknown>;
        storage: string;
        ownerToken: string;
      };
      const presetContext = { params: Promise.resolve({ id: created.id }) };
      const presetUrl = `http://localhost:3000/api/presets/${created.id}`;
      expect(
        (await updatePreset(jsonRequest(presetUrl, "PUT", { name: "Hijack" }), presetContext))
          .status
      ).toBe(403);
      expect(
        (await deletePreset(jsonRequest(presetUrl, "DELETE"), presetContext)).status
      ).toBe(403);
      ownerToken = created.ownerToken;

      expect(created.id).toBeTruthy();
      expect(created.name).toBe("Deep work 50/10");
      expect(created.url).toBe(`/p/${created.id}`);
      expect(created.storage).toBe("memory");
      expect(created.options.extras).toBeUndefined();
      expect(created.options.customBackgrounds).toBeUndefined();

      // GET preset & increment openCount
      const getRes = await getPreset(
        new Request(`http://localhost:3000/api/presets/${created.id}`),
        { params: Promise.resolve({ id: created.id }) }
      );
      expect(getRes.status).toBe(200);
      const fetched = (await getRes.json()) as {
        id: string;
        name: string;
        openCount: number;
        options: typeof extracted;
      };
      expect(fetched.openCount).toBe(1);
      expect(fetched.options.focusTheme?.focusTheme).toBe("LofiClouds");

      // Applying the fetched preset overlay MUST NOT mutate saved user settings
      useSettingsStore.getState().setModeTheme("focus", "Thermal");
      useSettingsStore.getState().applyPresetOverlay(fetched.options, {
        id: fetched.id,
        name: fetched.name,
        source: "preset",
      });
      expect(
        useSettingsStore.getState().effectiveSettings().focusTheme.focusTheme
      ).toBe("LofiClouds");
      expect(useSettingsStore.getState().settings.focusTheme.focusTheme).toBe(
        "Thermal"
      );

      // Clearing overlay immediately restores original saved theme
      useSettingsStore.getState().clearPresetOverlay();
      expect(
        useSettingsStore.getState().effectiveSettings().focusTheme.focusTheme
      ).toBe("Thermal");

      // PUT update preset
      const putRes = await updatePreset(
        jsonRequest(
          `http://localhost:3000/api/presets/${created.id}`,
          "PUT",
          {
            name: "Ultra Deep Work 60/15",
            groups: ["timer"],
            options: { pomodorotimer: { pomodoroDuration: 3600 } },
          }
        ),
        { params: Promise.resolve({ id: created.id }) }
      );
      expect(putRes.status).toBe(200);
      const updated = (await putRes.json()) as {
        name: string;
        options: { pomodorotimer?: { pomodoroDuration?: number } };
      };
      expect(updated.name).toBe("Ultra Deep Work 60/15");
      expect(updated.options.pomodorotimer?.pomodoroDuration).toBe(3600);

      // DELETE preset
      const delRes = await deletePreset(
        jsonRequest(presetUrl, "DELETE"),
        { params: Promise.resolve({ id: created.id }) }
      );
      expect(delRes.status).toBe(200);

      // Subsequent GET returns 404
      const missingRes = await getPreset(
        new Request(`http://localhost:3000/api/presets/${created.id}`),
        { params: Promise.resolve({ id: created.id }) }
      );
      expect(missingRes.status).toBe(404);
    });

    it("returns 400 when creating a preset with no options", async () => {
      const res = await createPreset(
        jsonRequest("http://localhost:3000/api/presets", "POST", {
          name: "Empty",
          groups: [],
          options: {},
        })
      );
      expect(res.status).toBe(400);
    });
  });

  describe("/api/rooms lifecycle (create, state actions, presence, 60s pruning, delete)", () => {
    it("supports full room lifecycle across start, pause, resume, skip, reset, presence, and close", async () => {
      const createRes = await createRoom(
        jsonRequest("http://localhost:3000/api/rooms", "POST", {
          name: "Sunday Study Sprint",
          mode: "pomodoro",
          options: {
            focusTheme: { focusTheme: "Thermal" },
            sounds: { active: [{ id: "rain", volume: 0.6 }] },
          },
          hostParticipantId: "host-1",
        })
      );

      expect(createRes.status).toBe(201);
      const room = (await createRes.json()) as {
        id: string;
        name: string;
        url: string;
        participantsCount: number;
        state: { isRunning: boolean; action: string; updatedAt: number };
        ownerToken: string;
      };
      const roomContext = { params: Promise.resolve({ id: room.id }) };
      const roomUrl = `http://localhost:3000/api/rooms/${room.id}`;
      expect(
        (await updateRoomState(jsonRequest(`${roomUrl}/state`, "POST", { action: "reset" }), roomContext))
          .status
      ).toBe(403);
      expect(
        (await deleteRoom(jsonRequest(roomUrl, "DELETE"), roomContext)).status
      ).toBe(403);
      ownerToken = room.ownerToken;
      expect(room.name).toBe("Sunday Study Sprint");
      expect(room.url).toBe(`/r/${room.id}`);
      expect(room.participantsCount).toBe(1);
      expect(room.state.isRunning).toBe(false);

      // Host starts timer
      const startRes = await updateRoomState(
        jsonRequest(
          `http://localhost:3000/api/rooms/${room.id}/state`,
          "POST",
          {
            action: "start",
            phase: "pomodoro",
            mode: "pomodoro",
            durationSec: 1500,
            remainingSec: 1500,
          }
        ),
        { params: Promise.resolve({ id: room.id }) }
      );
      expect(startRes.status).toBe(200);
      const started = (await startRes.json()) as {
        state: { action: string; isRunning: boolean; updatedAt: number };
        updatedAt: number;
      };
      expect(started.state.action).toBe("start");
      expect(started.state.isRunning).toBe(true);
      expect(started.updatedAt).toBeGreaterThan(0);

      // Host pauses timer
      const pauseRes = await updateRoomState(
        jsonRequest(
          `http://localhost:3000/api/rooms/${room.id}/state`,
          "POST",
          { action: "pause", remainingSec: 1200 }
        ),
        { params: Promise.resolve({ id: room.id }) }
      );
      const paused = (await pauseRes.json()) as {
        state: { action: string; isRunning: boolean; remainingSec: number };
      };
      expect(paused.state.action).toBe("pause");
      expect(paused.state.isRunning).toBe(false);
      expect(paused.state.remainingSec).toBe(1200);

      // Host resumes timer
      const resumeRes = await updateRoomState(
        jsonRequest(
          `http://localhost:3000/api/rooms/${room.id}/state`,
          "POST",
          { action: "resume" }
        ),
        { params: Promise.resolve({ id: room.id }) }
      );
      const resumed = (await resumeRes.json()) as {
        state: { action: string; isRunning: boolean };
      };
      expect(resumed.state.action).toBe("resume");
      expect(resumed.state.isRunning).toBe(true);

      // Host skips break & resets
      const skipRes = await updateRoomState(
        jsonRequest(
          `http://localhost:3000/api/rooms/${room.id}/state`,
          "POST",
          { action: "skip", phase: "pomodoro", durationSec: 1500 }
        ),
        { params: Promise.resolve({ id: room.id }) }
      );
      expect(skipRes.status).toBe(200);

      const resetRes = await updateRoomState(
        jsonRequest(
          `http://localhost:3000/api/rooms/${room.id}/state`,
          "POST",
          { action: "reset", durationSec: 1500 }
        ),
        { params: Promise.resolve({ id: room.id }) }
      );
      const resetData = (await resetRes.json()) as {
        state: { action: string; isRunning: boolean; remainingSec: number };
      };
      expect(resetData.state.action).toBe("reset");
      expect(resetData.state.isRunning).toBe(false);
      expect(resetData.state.remainingSec).toBe(1500);

      // Guest joins via presence heartbeat
      const presenceRes = await heartbeatRoomPresence(
        jsonRequest(
          `http://localhost:3000/api/rooms/${room.id}/presence`,
          "POST",
          { participant_id: "guest-1" }
        ),
        { params: Promise.resolve({ id: room.id }) }
      );
      expect(presenceRes.status).toBe(200);
      const presenceData = (await presenceRes.json()) as {
        participants: number;
        state: { action: string };
      };
      expect(presenceData.participants).toBe(2);
      expect(presenceData.state.action).toBe("reset");

      // GET room reflects 2 active participants
      const getRes = await getRoom(
        new Request(`http://localhost:3000/api/rooms/${room.id}`),
        { params: Promise.resolve({ id: room.id }) }
      );
      const fetchedRoom = (await getRes.json()) as {
        participantsCount: number;
      };
      expect(fetchedRoom.participantsCount).toBe(2);

      // DELETE closes the room
      const delRes = await deleteRoom(
        jsonRequest(roomUrl, "DELETE"),
        { params: Promise.resolve({ id: room.id }) }
      );
      expect(delRes.status).toBe(200);

      const afterCloseRes = await getRoom(
        new Request(`http://localhost:3000/api/rooms/${room.id}`),
        { params: Promise.resolve({ id: room.id }) }
      );
      expect(afterCloseRes.status).toBe(404);
    });

    it("drops malformed and oversized timer values", () => {
      expect(
        sanitizeRoomState({
          phase: "x",
          mode: "nope",
          durationSec: 1e12,
          remainingSec: -5,
          isRunning: "yes",
        })
      ).toEqual({ durationSec: 86_400, remainingSec: 0 });
    });

    it("prunes stale participants after 60s inactivity window", () => {
      const t0 = 1_700_000_000_000;
      const room = createMemoryRoom({
        id: "prune-test",
        name: "Prune Room",
        mode: "pomodoro",
        options: {},
        hostParticipantId: "host-a",
        now: t0,
      });

      recordMemoryRoomPresence(room.id, "guest-b", { now: t0 + 10_000 });
      expect(getMemoryRoom(room.id, t0 + 20_000)?.participantsCount).toBe(2);

      // At t0 + 61s, host-a (>60s old) is pruned while guest-b (51s old) stays active
      const after61s = getMemoryRoom(room.id, t0 + PRESENCE_TTL_MS + 1_000);
      expect(after61s?.participantsCount).toBe(1);

      // At t0 + 72s, both are pruned
      const after72s = getMemoryRoom(room.id, t0 + PRESENCE_TTL_MS + 12_000);
      expect(after72s?.participantsCount).toBe(0);
    });
  });
});
