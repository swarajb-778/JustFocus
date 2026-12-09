import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { getThemeById } from "@/data/themes";
import { useTimerStore } from "@/features/timer/useTimerStore";
import {
  detectPipEngine,
  drawPipCanvasFrame,
  extractThemeStops,
  usePictureInPicture,
  usePipStore,
} from "@/features/pip/usePictureInPicture";

describe("JustFocus Dual Picture-in-Picture Engine", () => {
  beforeEach(() => {
    usePipStore.getState().setPipState(false, null);
    useTimerStore.getState().resetStoreForTest();
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>)
      .documentPictureInPicture;
    vi.restoreAllMocks();
  });

  it("selects Chromium Document PiP when window.documentPictureInPicture is present", () => {
    (
      window as unknown as {
        documentPictureInPicture?: { requestWindow: () => Promise<Window> };
      }
    ).documentPictureInPicture = {
      requestWindow: vi.fn(),
    };
    expect(detectPipEngine(window)).toBe("document");
  });

  it("opens Chromium Document PiP (400x250), toggles via Space, and cleans up on pagehide", async () => {
    const pipListeners = new Map<string, Set<EventListener>>();
    const pipDoc = document.implementation.createHTMLDocument("JustFocus");
    let closed = false;

    const fakePipWindow = {
      document: pipDoc,
      get closed() {
        return closed;
      },
      close: vi.fn(() => {
        closed = true;
      }),
      addEventListener: (type: string, cb: EventListener) => {
        if (!pipListeners.has(type)) pipListeners.set(type, new Set());
        pipListeners.get(type)?.add(cb);
      },
      removeEventListener: (type: string, cb: EventListener) => {
        pipListeners.get(type)?.delete(cb);
      },
    } as unknown as Window;

    const requestWindow = vi.fn().mockResolvedValue(fakePipWindow);
    (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow: typeof requestWindow;
        };
      }
    ).documentPictureInPicture = { requestWindow };

    const { result, unmount } = renderHook(() => usePictureInPicture());
    expect(result.current.isPipSupported).toBe(true);

    let opened = false;
    await act(async () => {
      opened = await result.current.openPip();
    });

    expect(opened).toBe(true);
    expect(requestWindow).toHaveBeenCalledWith({ width: 400, height: 250 });
    expect(usePipStore.getState().isPipActive).toBe(true);
    expect(usePipStore.getState().pipEngine).toBe("document");

    // Pressing Space inside PiP window toggles the timer
    act(() => {
      for (const cb of pipListeners.get("keydown") ?? []) {
        cb(new KeyboardEvent("keydown", { code: "Space", key: " " }));
      }
    });
    expect(useTimerStore.getState().isRunning).toBe(true);

    // Firing pagehide cleans up PiP state cleanly
    act(() => {
      for (const cb of pipListeners.get("pagehide") ?? []) {
        cb(new Event("pagehide"));
      }
    });
    expect(usePipStore.getState().isPipActive).toBe(false);
    expect(usePipStore.getState().pipEngine).toBeNull();
    unmount();
  });

  it("draws Retina 800x500 canvas frames for Safari/Firefox Video PiP fallback", () => {
    const fillText = vi.fn();
    const fillRect = vi.fn();
    const addColorStop = vi.fn();
    const createLinearGradient = vi.fn(() => ({ addColorStop }));

    const fakeCtx = {
      canvas: { width: 800, height: 500 },
      createLinearGradient,
      fillRect,
      fillText,
      fillStyle: "",
      font: "",
      textAlign: "center",
      textBaseline: "middle",
    } as unknown as CanvasRenderingContext2D;

    const theme = getThemeById("Thermal");
    const stops = extractThemeStops(theme);
    expect(stops).toHaveLength(3);

    drawPipCanvasFrame(fakeCtx, {
      mode: "pomodoro",
      phase: "pomodoro",
      remainingSec: 1200,
      elapsedSec: 300,
      durationSec: 1500,
      isRunning: true,
      activeTask: {
        ulid: "t1",
        name: "Deep Study",
        emoji: "📚",
        durationSec: 1500,
      },
      showPipTask: true,
      theme,
    });

    expect(createLinearGradient).toHaveBeenCalledWith(0, 0, 800, 500);
    expect(fillText).toHaveBeenCalledWith("20:00", 400, 262);
    expect(fillText).toHaveBeenCalledWith("FOCUS", 400, 148);
    expect(fillText).toHaveBeenCalledWith("📚 Deep Study", 400, 92, 704);
  });

  it("opens Safari/Firefox videoPip fallback using canvas.captureStream(2) and cleans up on leave", async () => {
    const trackStop = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: trackStop }],
    } as unknown as MediaStream;

    const fakeCtx = {
      canvas: { width: 800, height: 500 },
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      fillStyle: "",
      font: "",
      textAlign: "center",
      textBaseline: "middle",
    } as unknown as CanvasRenderingContext2D;

    const webkitSetMode = vi.fn();
    let presentationMode = "inline";
    const originalCreateElement = document.createElement.bind(document);

    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName.toLowerCase() === "canvas") {
        const canvas = el as HTMLCanvasElement;
        canvas.getContext = vi.fn(() => fakeCtx) as unknown as HTMLCanvasElement["getContext"];
        canvas.captureStream = vi.fn(() => fakeStream);
      }
      if (tagName.toLowerCase() === "video") {
        const vid = el as HTMLVideoElement & {
          webkitSupportsPresentationMode?: (mode: string) => boolean;
          webkitSetPresentationMode?: (mode: string) => void;
          webkitPresentationMode?: string;
        };
        vid.play = vi.fn().mockResolvedValue(undefined);
        vid.pause = vi.fn();
        vid.webkitSupportsPresentationMode = (mode) => mode === "picture-in-picture";
        vid.webkitSetPresentationMode = (mode) => {
          presentationMode = mode;
          webkitSetMode(mode);
        };
        Object.defineProperty(vid, "webkitPresentationMode", {
          get: () => presentationMode,
          configurable: true,
        });
      }
      return el;
    }) as typeof document.createElement);

    expect(detectPipEngine(window)).toBe("video");

    const { result, unmount } = renderHook(() => usePictureInPicture());

    let opened = false;
    await act(async () => {
      opened = await result.current.openPip();
    });

    expect(opened).toBe(true);
    expect(webkitSetMode).toHaveBeenCalledWith("picture-in-picture");
    expect(usePipStore.getState().isPipActive).toBe(true);
    expect(usePipStore.getState().pipEngine).toBe("video");

    await act(async () => {
      await result.current.closePip();
    });

    expect(trackStop).toHaveBeenCalled();
    expect(usePipStore.getState().isPipActive).toBe(false);
    expect(usePipStore.getState().pipEngine).toBeNull();
    unmount();
  });
});
