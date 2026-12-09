import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_SIMULTANEOUS_SOUNDS, SOUNDS_CATALOG } from "@/data/sounds";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import type { SoundMix } from "@/types";
import {
  FADE_DURATION_SEC,
  MAX_SAVED_MIXES,
  SOUND_LIMIT_WARNING_MESSAGE,
  SOUND_LIMIT_WARNING_MS,
  SoundEngine,
  SoundsMusicDrawer,
  disposeSoundEngine,
  generateSeamlessNoiseBuffer,
  getMixState,
  suggestMixName,
  useSoundscapeStore,
} from "../index";
import { useMusicStore } from "@/features/music";

// ----------------------------------------------------------------------------
// Lightweight Mock Web AudioContext for deterministic synthesis verification
// ----------------------------------------------------------------------------

interface RampCall {
  value: number;
  endTime: number;
}

class MockAudioParam {
  value = 0;
  ramps: RampCall[] = [];
  cancelScheduledValues = vi.fn();
  setValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  linearRampToValueAtTime = vi.fn((v: number, endTime: number) => {
    this.value = v;
    this.ramps.push({ value: v, endTime });
  });
  exponentialRampToValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
}

class MockAudioNode {
  connections: Array<{ dest: unknown; outIdx?: number; inIdx?: number }> = [];
  connect = vi.fn((dest: unknown, outIdx?: number, inIdx?: number) => {
    this.connections.push({ dest, outIdx, inIdx });
    return dest;
  });
  disconnect = vi.fn();
}

class MockGainNode extends MockAudioNode {
  gain = new MockAudioParam();
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType = "lowpass";
  frequency = new MockAudioParam();
  Q = new MockAudioParam();
  gain = new MockAudioParam();
}

class MockOscillatorNode extends MockAudioNode {
  type: OscillatorType = "sine";
  frequency = new MockAudioParam();
  detune = new MockAudioParam();
  started = false;
  stopped = false;
  onended: (() => void) | null = null;
  start = vi.fn(() => {
    this.started = true;
  });
  stop = vi.fn(() => {
    this.stopped = true;
  });
}

class MockBufferSourceNode extends MockAudioNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  started = false;
  stopped = false;
  onended: (() => void) | null = null;
  start = vi.fn(() => {
    this.started = true;
  });
  stop = vi.fn(() => {
    this.stopped = true;
  });
}

class MockStereoPannerNode extends MockAudioNode {
  pan = new MockAudioParam();
}

class MockDynamicsCompressorNode extends MockAudioNode {
  threshold = new MockAudioParam();
  knee = new MockAudioParam();
  ratio = new MockAudioParam();
  attack = new MockAudioParam();
  release = new MockAudioParam();
}

class MockAudioContext {
  sampleRate = 8000;
  currentTime = 1.0;
  state: AudioContextState = "running";
  destination = new MockAudioNode();

  createdOscillators: MockOscillatorNode[] = [];
  createdGains: MockGainNode[] = [];
  createdMergers: MockAudioNode[] = [];
  createdSources: MockBufferSourceNode[] = [];

  createBuffer = vi.fn((channels: number, length: number, sampleRate: number) => {
    const channelArrays = Array.from(
      { length: channels },
      () => new Float32Array(length)
    );
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (ch: number) => channelArrays[ch],
    } as unknown as AudioBuffer;
  });

  createGain = vi.fn(() => {
    const node = new MockGainNode();
    this.createdGains.push(node);
    return node as unknown as GainNode;
  });

  createBiquadFilter = vi.fn(() => new MockBiquadFilterNode() as unknown as BiquadFilterNode);

  createOscillator = vi.fn(() => {
    const osc = new MockOscillatorNode();
    this.createdOscillators.push(osc);
    return osc as unknown as OscillatorNode;
  });

  createBufferSource = vi.fn(() => {
    const src = new MockBufferSourceNode();
    this.createdSources.push(src);
    return src as unknown as AudioBufferSourceNode;
  });

  createChannelMerger = vi.fn(() => {
    const merger = new MockAudioNode();
    this.createdMergers.push(merger);
    return merger as unknown as ChannelMergerNode;
  });

  createStereoPanner = vi.fn(() => new MockStereoPannerNode() as unknown as StereoPannerNode);

  createDynamicsCompressor = vi.fn(
    () => new MockDynamicsCompressorNode() as unknown as DynamicsCompressorNode
  );

  resume = vi.fn(async () => {
    this.state = "running";
  });

  suspend = vi.fn(async () => {
    this.state = "suspended";
  });

  close = vi.fn(async () => {
    this.state = "closed";
  });
}

function resetAllStores() {
  window.localStorage.clear();
  disposeSoundEngine();
  useSettingsStore.getState().resetSettings();
  useSettingsStore.getState().clearPresetOverlay();
  useAppStore.setState({
    dashboardMode: "focus",
    activeDrawer: "sounds",
    roomMutedSounds: false,
    toasts: [],
  });
  useSoundscapeStore.getState().resetRuntime();
  useMusicStore.getState().resetRuntime();
}

describe("Wave 1D — Sounds Engine, Store, Mixes & UI", () => {
  beforeEach(() => {
    resetAllStores();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    disposeSoundEngine();
  });

  describe("Web Audio SoundEngine", () => {
    it("generates seamless stereo white, pink, and brown noise buffers", () => {
      const mockCtx = new MockAudioContext();
      for (const color of ["white", "pink", "brown"] as const) {
        const buf = generateSeamlessNoiseBuffer(
          mockCtx as unknown as AudioContext,
          color,
          2
        );
        expect(buf.numberOfChannels).toBe(2);
        expect(buf.length).toBe(16000);
        const left = buf.getChannelData(0);
        const right = buf.getChannelData(1);

        let energy = 0;
        let diff = 0;
        for (let i = 0; i < 1000; i += 1) {
          expect(Number.isFinite(left[i])).toBe(true);
          expect(Math.abs(left[i])).toBeLessThanOrEqual(1);
          energy += Math.abs(left[i]);
          diff += Math.abs(left[i] - right[i]);
        }
        expect(energy).toBeGreaterThan(1);
        // Decorrelated stereo channels
        expect(diff).toBeGreaterThan(0.5);
      }
    });

    it("synthesizes all 43 soundscapes cleanly and tears down via dispose()", () => {
      const mockCtx = new MockAudioContext();
      const engine = new SoundEngine({
        createContext: () => mockCtx as unknown as AudioContext,
      });
      engine.setPlaying(true);

      expect(SOUNDS_CATALOG).toHaveLength(43);
      for (const sound of SOUNDS_CATALOG) {
        expect(engine.startSound(sound.id, sound.defaultVolume)).toBe(true);
        expect(engine.getActiveVoiceIds()).toContain(sound.id);
        engine.stopSound(sound.id);
      }

      engine.dispose();
      expect(mockCtx.close).toHaveBeenCalledTimes(1);
      expect(engine.getActiveVoiceIds()).toHaveLength(0);
    });

    it("routes all 5 true stereo binaural beats through ChannelMergerNode L/R with exact Hz", () => {
      const expectedPairs: Array<[string, number, number]> = [
        ["WavesGamma", 200, 240],
        ["WavesBeta", 200, 218],
        ["WavesAlpha", 200, 210],
        ["WavesTheta", 180, 186],
        ["WavesDelta", 150, 152],
      ];

      for (const [id, leftHz, rightHz] of expectedPairs) {
        const mockCtx = new MockAudioContext();
        const engine = new SoundEngine({
          createContext: () => mockCtx as unknown as AudioContext,
        });

        engine.setPlaying(true);
        engine.startSound(id, 0.5);

        const freqs = mockCtx.createdOscillators.map((o) => o.frequency.value);
        expect(freqs).toContain(leftHz);
        expect(freqs).toContain(rightHz);
        expect(mockCtx.createdMergers.length).toBeGreaterThanOrEqual(1);

        // Verify hard Left (input 0) and hard Right (input 1) routing into ChannelMergerNode
        const mergerConnections = mockCtx.createdGains.flatMap((g) =>
          g.connections.filter((c) => c.dest === mockCtx.createdMergers[0])
        );
        expect(mergerConnections.some((c) => c.inIdx === 0)).toBe(true);
        expect(mergerConnections.some((c) => c.inIdx === 1)).toBe(true);

        // Verify smooth 250ms linearRampToValueAtTime fade-in on voice gain
        const voiceRamps = mockCtx.createdGains.flatMap((g) => g.gain.ramps);
        expect(
          voiceRamps.some(
            (r) => Math.abs(r.endTime - (mockCtx.currentTime + FADE_DURATION_SEC)) < 0.001
          )
        ).toBe(true);

        engine.dispose();
      }
    });
  });

  describe("5-Sound Cap Enforcement & Room Mute Sync", () => {
    it("enforces MAX_SIMULTANEOUS_SOUNDS = 5 and auto-dismisses the warning after 4 seconds", () => {
      vi.useFakeTimers();
      const store = useSoundscapeStore.getState();
      const firstSix = SOUNDS_CATALOG.slice(0, 6);

      for (let i = 0; i < MAX_SIMULTANEOUS_SOUNDS; i += 1) {
        expect(store.toggleSound(firstSix[i].id)).toBe(true);
      }

      expect(useSoundscapeStore.getState().activeSounds).toHaveLength(5);
      expect(useSettingsStore.getState().settings.sounds.active).toHaveLength(5);
      expect(useAppStore.getState().checklist.sound).toBe(true);
      expect(useSoundscapeStore.getState().limitWarningVisible).toBe(false);

      // Attempting a 6th sound must fail and display the 4-second toast warning
      expect(useSoundscapeStore.getState().toggleSound(firstSix[5].id)).toBe(false);
      expect(useSoundscapeStore.getState().activeSounds).toHaveLength(5);
      expect(useSoundscapeStore.getState().limitWarningVisible).toBe(true);
      expect(useSoundscapeStore.getState().limitWarningMessage).toBe(
        SOUND_LIMIT_WARNING_MESSAGE
      );

      // Still visible before 4s
      vi.advanceTimersByTime(SOUND_LIMIT_WARNING_MS - 100);
      expect(useSoundscapeStore.getState().limitWarningVisible).toBe(true);

      // Auto-dismisses at 4s
      vi.advanceTimersByTime(150);
      expect(useSoundscapeStore.getState().limitWarningVisible).toBe(false);
    });

    it("syncs mute/unmute bidirectionally with useAppStore.roomMutedSounds", () => {
      useSoundscapeStore.getState().addSound("rain", 0.6);
      expect(useSoundscapeStore.getState().isMuted).toBe(false);

      // Rooms banner toggles mute on useAppStore
      useAppStore.getState().setRoomMutedSounds(true);
      expect(useSoundscapeStore.getState().isMuted).toBe(true);

      // Unmuting via soundscape store updates useAppStore as well
      useSoundscapeStore.getState().setMuted(false);
      expect(useAppStore.getState().roomMutedSounds).toBe(false);
    });
  });

  describe("Mix Utilities: getMixState & suggestMixName", () => {
    const sampleMix: SoundMix = {
      id: "mix_1",
      name: "Rain + Fireplace",
      sounds: [
        { id: "rain", volume: 0.55 },
        { id: "Fireplace", volume: 0.4 },
      ],
    };

    it("computes none, current (within 0.01 tolerance), edited, and cleared states", () => {
      expect(getMixState(null, [{ id: "rain", volume: 0.55 }])).toBe("none");

      // Exact match (even in different order)
      expect(
        getMixState(sampleMix, [
          { id: "Fireplace", volume: 0.4 },
          { id: "rain", volume: 0.55 },
        ])
      ).toBe("current");

      // Within 0.01 tolerance -> still 'current'
      expect(
        getMixState(sampleMix, [
          { id: "rain", volume: 0.559 },
          { id: "Fireplace", volume: 0.391 },
        ])
      ).toBe("current");

      // Beyond 0.01 tolerance -> 'edited'
      expect(
        getMixState(sampleMix, [
          { id: "rain", volume: 0.7 },
          { id: "Fireplace", volume: 0.4 },
        ])
      ).toBe("edited");

      // Different sound membership -> 'edited'
      expect(getMixState(sampleMix, [{ id: "rain", volume: 0.55 }])).toBe("edited");

      // Cleared all sounds while mix was loaded -> 'cleared'
      expect(getMixState(sampleMix, [])).toBe("cleared");
    });

    it("suggests readable mix names for 0, 1, 2, and 3+ sounds", () => {
      expect(suggestMixName([])).toBe("My Mix");
      expect(suggestMixName([{ id: "rain", volume: 0.5 }])).toBe("Rain");
      expect(
        suggestMixName([
          { id: "rain", volume: 0.5 },
          { id: "Fireplace", volume: 0.5 },
        ])
      ).toBe("Rain + Fireplace");
      expect(
        suggestMixName([
          { id: "rain", volume: 0.5 },
          { id: "Fireplace", volume: 0.5 },
          { id: "cafe", volume: 0.5 },
        ])
      ).toBe("Rain + 2 more");
    });
  });

  describe("Soundscape Mix CRUD (Save / Load / Update / Rename / Delete / Max 12)", () => {
    it("supports full mix lifecycle and restores exact saved volumes on loadMix", () => {
      const store = useSoundscapeStore.getState();
      store.addSound("rain", 0.62);
      store.addSound("Fireplace", 0.33);

      // Save new mix with suggested default name
      const saved = useSoundscapeStore.getState().saveNewMix();
      expect(saved).not.toBeNull();
      expect(saved?.name).toBe("Rain + Fireplace");
      expect(useSoundscapeStore.getState().loadedMixId).toBe(saved?.id);
      expect(useSettingsStore.getState().settings.soundMixes.mixes).toHaveLength(1);

      // Adjust volume -> dirty state becomes 'edited'
      useSoundscapeStore.getState().setSoundVolume("rain", 0.85);
      const savedRef1 = useSettingsStore.getState().settings.soundMixes.mixes[0];
      expect(
        getMixState(savedRef1, useSoundscapeStore.getState().activeSounds)
      ).toBe("edited");

      // Update mix in-place -> dirty state returns to 'current'
      const updated = useSoundscapeStore.getState().updateMix(saved!.id);
      expect(updated?.sounds.find((s) => s.id === "rain")?.volume).toBe(0.85);
      expect(
        getMixState(updated, useSoundscapeStore.getState().activeSounds)
      ).toBe("current");

      // Rename mix
      const renamed = useSoundscapeStore
        .getState()
        .renameMix(saved!.id, "Cozy Cabin");
      expect(renamed?.name).toBe("Cozy Cabin");

      // Clear all sounds -> state becomes 'cleared', loadedMixId preserved
      useSoundscapeStore.getState().clearAllSounds();
      expect(useSoundscapeStore.getState().activeSounds).toHaveLength(0);
      expect(useSoundscapeStore.getState().loadedMixId).toBe(saved!.id);
      expect(
        getMixState(
          useSettingsStore.getState().settings.soundMixes.mixes[0],
          useSoundscapeStore.getState().activeSounds
        )
      ).toBe("cleared");

      // Switch to different sound, then loadMix stops old sounds and restores saved volumes
      useSoundscapeStore.getState().addSound("ocean", 0.9);
      expect(useSoundscapeStore.getState().loadMix(saved!.id)).toBe(true);
      expect(useSoundscapeStore.getState().activeSounds).toEqual([
        { id: "rain", volume: 0.85 },
        { id: "Fireplace", volume: 0.33 },
      ]);
      expect(useSoundscapeStore.getState().isPlaying).toBe(true);

      // Delete mix removes from settings and clears loadedMixId
      expect(useSoundscapeStore.getState().deleteMix(saved!.id)).toBe(true);
      expect(useSettingsStore.getState().settings.soundMixes.mixes).toHaveLength(0);
      expect(useSoundscapeStore.getState().loadedMixId).toBeNull();
    });

    it("caps saved mixes at MAX_SAVED_MIXES (12)", () => {
      useSoundscapeStore.getState().addSound("rain", 0.5);
      for (let i = 1; i <= MAX_SAVED_MIXES; i += 1) {
        expect(useSoundscapeStore.getState().saveNewMix(`Mix ${i}`)).not.toBeNull();
      }
      expect(useSettingsStore.getState().settings.soundMixes.mixes).toHaveLength(12);
      expect(useSoundscapeStore.getState().saveNewMix("Mix 13")).toBeNull();
      expect(useSettingsStore.getState().settings.soundMixes.mixes).toHaveLength(12);
    });
  });

  describe("SoundsMusicDrawer UI Integration", () => {
    it("renders all 43 sounds, filters by category, reveals volume sliders, and manages mixes", () => {
      render(<SoundsMusicDrawer initialTab="sounds" />);

      const soundGroup = screen.getByRole("group", { name: /Ambient soundscapes/i });
      expect(within(soundGroup).getAllByRole("button")).toHaveLength(43);

      // Filter by Focus -> 8 tiles (White/Pink/Brown + 5 Binaural) with descriptions
      fireEvent.change(
        screen.getByLabelText(/Filter sounds by category/i),
        { target: { value: "Focus" } }
      );
      expect(within(soundGroup).getAllByRole("button")).toHaveLength(8);
      expect(screen.getByText(/Problem-solving, high mental activity/i)).toBeTruthy();

      // Back to All and toggle Rain on
      fireEvent.change(
        screen.getByLabelText(/Filter sounds by category/i),
        { target: { value: "All" } }
      );
      fireEvent.click(screen.getByRole("button", { name: /^Rain$/i }));

      const slider = screen.getByLabelText("Rain volume") as HTMLInputElement;
      expect(slider).toBeTruthy();
      fireEvent.change(slider, { target: { value: "80" } });
      expect(useSoundscapeStore.getState().activeSounds[0].volume).toBe(0.8);

      // Open Mixes popover -> shows empty state first, then save current sounds
      fireEvent.click(screen.getByRole("button", { name: /Mixes/i }));
      expect(
        screen.getByText(/Turn on a few sounds, set their volumes, then save them here\./i)
      ).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: /Save current sounds/i }));
      const nameInput = screen.getByLabelText(/Mix name/i) as HTMLInputElement;
      expect(nameInput.value).toBe("Rain");
      fireEvent.change(nameInput, { target: { value: "Stormy Focus" } });
      fireEvent.click(screen.getByRole("button", { name: /^Save mix$/i }));

      expect(screen.getByText("Stormy Focus")).toBeTruthy();

      // Adjust volume while mix is loaded -> shows Update mix / Save as new actions
      act(() => {
        useSoundscapeStore.getState().setSoundVolume("rain", 0.45);
      });
      expect(screen.getByRole("button", { name: /Update mix/i })).toBeTruthy();
      expect(screen.getByRole("button", { name: /Save as new/i })).toBeTruthy();

      // Update mix in-place clears edited banner
      fireEvent.click(screen.getByRole("button", { name: /Update mix/i }));
      expect(screen.queryByRole("button", { name: /Update mix/i })).toBeNull();

      // Inline rename via UI
      fireEvent.click(screen.getByRole("button", { name: /Rename Stormy Focus/i }));
      const renameInput = screen.getByLabelText(/Rename mix/i) as HTMLInputElement;
      fireEvent.change(renameInput, { target: { value: "Midnight Rain" } });
      fireEvent.click(screen.getByRole("button", { name: /Save mix name/i }));
      expect(screen.getByText("Midnight Rain")).toBeTruthy();

      // Delete mix via UI returns to empty state
      fireEvent.click(screen.getByRole("button", { name: /Delete Midnight Rain/i }));
      expect(
        screen.getByText(/Turn on a few sounds, set their volumes, then save them here\./i)
      ).toBeTruthy();
    });
  });
});
