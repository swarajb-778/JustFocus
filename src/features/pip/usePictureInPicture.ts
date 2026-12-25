"use client";

import { createElement, useCallback, useEffect, useRef } from "react";
import { create } from "zustand";
import { createRoot, type Root } from "react-dom/client";
import type { ThemeItem, TimerMode, TimerPhase } from "@/types";
import { getThemeById } from "@/data/themes";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import {
  formatTimerClock,
  getPhaseDisplayLabel,
  type ActiveFocusTask,
} from "@/features/timer/timerUtils";
import {
  DOCUMENT_PIP_STYLES,
  DocumentPipView,
} from "@/features/pip/DocumentPipView";

export type PipEngineKind = "document" | "video" | null;

export interface DocumentPictureInPictureApi {
  requestWindow: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
  }) => Promise<Window>;
  window?: Window | null;
}

export interface WebkitPipVideoElement extends HTMLVideoElement {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
}

interface WindowWithPip extends Window {
  documentPictureInPicture?: DocumentPictureInPictureApi;
}

export interface PipStoreState {
  isPipActive: boolean;
  pipEngine: PipEngineKind;
  setPipState: (active: boolean, engine: PipEngineKind) => void;
}

export const usePipStore = create<PipStoreState>()((set) => ({
  isPipActive: false,
  pipEngine: null,
  setPipState: (isPipActive, pipEngine) => set({ isPipActive, pipEngine }),
}));

export interface PipCanvasFrameState {
  mode: TimerMode;
  phase: TimerPhase;
  remainingSec: number;
  elapsedSec: number;
  durationSec: number;
  isRunning: boolean;
  activeTask: ActiveFocusTask | null;
  showPipTask: boolean;
  theme: ThemeItem | undefined;
}

const HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b/g;

export function extractThemeStops(theme?: ThemeItem): [string, string, string] {
  if (!theme) {
    return ["#16092c", "#6d28d9", "#ff6b4a"];
  }
  if (theme.shaderColors && theme.shaderColors.length >= 3) {
    return [
      theme.shaderColors[0],
      theme.shaderColors[1],
      theme.shaderColors[2],
    ];
  }
  const source =
    theme.fallbackGradient || theme.gradient || theme.background || "";
  const matches = source.match(HEX_COLOR_RE);
  if (matches && matches.length >= 3) {
    return [matches[0], matches[1], matches[2]];
  }
  if (matches && matches.length === 2) {
    return [matches[0], matches[1], matches[1]];
  }
  if (matches && matches.length === 1) {
    return [matches[0], matches[0], matches[0]];
  }
  return theme.isLight
    ? ["#f4f4f6", "#e5e7eb", "#d1d5db"]
    : ["#16092c", "#6d28d9", "#ff6b4a"];
}

/**
 * Detects the best Picture-in-Picture engine for the current browser environment.
 */
export function detectPipEngine(win?: Window | null): PipEngineKind {
  const target = win ?? (typeof window !== "undefined" ? window : null);
  if (!target) return null;

  const pipApi = (target as WindowWithPip).documentPictureInPicture;
  if (pipApi && typeof pipApi.requestWindow === "function") {
    return "document";
  }

  if (typeof document !== "undefined") {
    const testVideo = document.createElement(
      "video"
    ) as WebkitPipVideoElement;
    const hasWebkitPip =
      typeof testVideo.webkitSupportsPresentationMode === "function" &&
      testVideo.webkitSupportsPresentationMode("picture-in-picture");
    const hasStandardVideoPip =
      typeof testVideo.requestPictureInPicture === "function" &&
      document.pictureInPictureEnabled !== false;
    const testCanvas = document.createElement("canvas");
    const hasCaptureStream = typeof testCanvas.captureStream === "function";

    if (hasCaptureStream && (hasWebkitPip || hasStandardVideoPip)) {
      return "video";
    }
  }

  return null;
}

/**
 * Renders one crisp 800×500 Retina frame onto a 2D canvas for Safari / Firefox Video PiP.
 */
export function drawPipCanvasFrame(
  ctx: CanvasRenderingContext2D,
  frame: PipCanvasFrameState
): void {
  const width = ctx.canvas.width || 800;
  const height = ctx.canvas.height || 500;
  const [c1, c2, c3] = extractThemeStops(frame.theme);
  const isLight = Boolean(frame.theme?.isLight);

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.52, c2);
  grad.addColorStop(1, c3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Calibrated readability scrim
  ctx.fillStyle = isLight
    ? "rgba(255, 255, 255, 0.28)"
    : "rgba(9, 9, 20, 0.42)";
  ctx.fillRect(0, 0, width, height);

  const fg = isLight ? "#111118" : "#ffffff";
  const fgMuted = isLight
    ? "rgba(17, 17, 24, 0.72)"
    : "rgba(255, 255, 255, 0.78)";
  const trackColor = isLight
    ? "rgba(17, 17, 24, 0.14)"
    : "rgba(255, 255, 255, 0.2)";

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Optional active task
  if (frame.showPipTask && frame.activeTask && frame.activeTask.name.trim()) {
    const taskLine = `${frame.activeTask.emoji ? `${frame.activeTask.emoji} ` : ""}${frame.activeTask.name.trim()}`;
    ctx.font = "600 26px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = fgMuted;
    ctx.fillText(taskLine.slice(0, 44), width / 2, 92, width - 96);
  }

  // Phase label
  const phaseLabel = getPhaseDisplayLabel(frame.mode, frame.phase);
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = fgMuted;
  ctx.fillText(
    phaseLabel,
    width / 2,
    frame.showPipTask && frame.activeTask ? 148 : 132
  );

  // Big formatted timer readout
  const displaySec =
    frame.mode === "stopwatch" || frame.phase === "stopwatch"
      ? frame.elapsedSec
      : frame.remainingSec;
  const clockText = formatTimerClock(displaySec);
  ctx.font = "800 132px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = fg;
  ctx.fillText(clockText, width / 2, height / 2 + 12);

  // Progress bar
  const barWidth = width - 160;
  const barHeight = 12;
  const barX = (width - barWidth) / 2;
  const barY = height - 96;
  const progress =
    frame.durationSec > 0
      ? Math.max(
          0,
          Math.min(
            1,
            (frame.durationSec - frame.remainingSec) / frame.durationSec
          )
        )
      : 0;

  ctx.fillStyle = trackColor;
  ctx.fillRect(barX, barY, barWidth, barHeight);

  ctx.fillStyle = isLight ? "#7432ff" : "#ffffff";
  ctx.fillRect(barX, barY, Math.max(0, barWidth * progress), barHeight);

  // Subtle status footer
  ctx.font = "500 20px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = fgMuted;
  ctx.fillText(
    frame.isRunning ? "Running · JustFocus" : "Paused · JustFocus",
    width / 2,
    height - 44
  );
}

/**
 * Dual Picture-in-Picture Engine:
 * - Chromium: Interactive Document Picture-in-Picture (`400×250` live React window w/ Space shortcut)
 * - Safari / Firefox fallback: Retina `<canvas>` (800×500) -> `captureStream(2)` -> `<video>` PiP
 */
export function usePictureInPicture(): {
  isPipActive: boolean;
  pipEngine: PipEngineKind;
  isPipSupported: boolean;
  openPip: () => Promise<boolean>;
  closePip: () => Promise<void>;
  togglePip: () => Promise<boolean>;
} {
  const isPipActive = usePipStore((s) => s.isPipActive);
  const pipEngine = usePipStore((s) => s.pipEngine);
  const setPipState = usePipStore((s) => s.setPipState);

  const docPipWindowRef = useRef<Window | null>(null);
  const docPipRootRef = useRef<Root | null>(null);
  const docPipCleanupRef = useRef<(() => void) | null>(null);

  const videoPipRef = useRef<{
    video: WebkitPipVideoElement;
    canvas: HTMLCanvasElement;
    stream: MediaStream;
    unsubscribeTimer: () => void;
    unsubscribeSettings: () => void;
    intervalId: number;
    cleanupListeners: () => void;
  } | null>(null);

  const detectedEngine = detectPipEngine();
  const isPipSupported = detectedEngine !== null;

  const cleanupDocumentPip = useCallback(() => {
    docPipCleanupRef.current?.();
    docPipCleanupRef.current = null;

    if (docPipRootRef.current) {
      try {
        docPipRootRef.current.unmount();
      } catch {
        // Ignore unmount race on closed window
      }
      docPipRootRef.current = null;
    }

    const win = docPipWindowRef.current;
    docPipWindowRef.current = null;
    if (win && !win.closed) {
      try {
        win.close();
      } catch {
        // Ignore already-closed window
      }
    }

    setPipState(false, null);
  }, [setPipState]);

  const cleanupVideoPip = useCallback(async () => {
    const current = videoPipRef.current;
    videoPipRef.current = null;

    if (current) {
      window.clearInterval(current.intervalId);
      current.unsubscribeTimer();
      current.unsubscribeSettings();
      current.cleanupListeners();

      try {
        if (
          typeof current.video.webkitSetPresentationMode === "function" &&
          current.video.webkitPresentationMode === "picture-in-picture"
        ) {
          current.video.webkitSetPresentationMode("inline");
        } else if (
          typeof document !== "undefined" &&
          document.pictureInPictureElement === current.video &&
          typeof document.exitPictureInPicture === "function"
        ) {
          await document.exitPictureInPicture();
        }
      } catch {
        // Ignore exit errors
      }

      for (const track of current.stream.getTracks()) {
        track.stop();
      }
      current.video.pause();
      current.video.srcObject = null;
      current.video.remove();
    }

    setPipState(false, null);
  }, [setPipState]);

  const closePip = useCallback(async () => {
    if (docPipWindowRef.current || docPipRootRef.current) {
      cleanupDocumentPip();
    }
    if (videoPipRef.current) {
      await cleanupVideoPip();
    }
    setPipState(false, null);
  }, [cleanupDocumentPip, cleanupVideoPip, setPipState]);

  const openDocumentPip = useCallback(async (): Promise<boolean> => {
    const pipApi = (window as WindowWithPip).documentPictureInPicture;
    if (!pipApi || typeof pipApi.requestWindow !== "function") {
      return false;
    }

    try {
      const pipWin = await pipApi.requestWindow({
        width: 400,
        height: 250,
      });

      pipWin.document.title = "JustFocus";
      const styleEl = pipWin.document.createElement("style");
      styleEl.textContent = DOCUMENT_PIP_STYLES;
      pipWin.document.head.appendChild(styleEl);

      const container = pipWin.document.createElement("div");
      container.style.width = "100%";
      container.style.height = "100%";
      pipWin.document.body.appendChild(container);

      const root = createRoot(container);
      root.render(createElement(DocumentPipView));

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.code === "Space" || event.key === " ") {
          const target = event.target as HTMLElement | null;
          if (
            target &&
            (target.tagName === "INPUT" ||
              target.tagName === "TEXTAREA" ||
              target.isContentEditable)
          ) {
            return;
          }
          event.preventDefault();
          if (event.repeat) return;
          const timerState = useTimerStore.getState();
          if (!timerState.roomControlled) {
            timerState.toggle();
          }
        }
      };

      const handlePageHide = () => {
        cleanupDocumentPip();
      };

      pipWin.addEventListener("keydown", handleKeyDown);
      pipWin.addEventListener("pagehide", handlePageHide);

      docPipWindowRef.current = pipWin;
      docPipRootRef.current = root;
      docPipCleanupRef.current = () => {
        pipWin.removeEventListener("keydown", handleKeyDown);
        pipWin.removeEventListener("pagehide", handlePageHide);
      };

      setPipState(true, "document");
      return true;
    } catch {
      cleanupDocumentPip();
      return false;
    }
  }, [cleanupDocumentPip, setPipState]);

  const openVideoPip = useCallback(async (): Promise<boolean> => {
    if (typeof document === "undefined") return false;

    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 500;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") {
      return false;
    }

    const renderFrame = () => {
      const t = useTimerStore.getState();
      const s = useSettingsStore.getState().effectiveSettings();
      drawPipCanvasFrame(ctx, {
        mode: t.mode,
        phase: t.phase,
        remainingSec: t.remainingSec,
        elapsedSec: t.elapsedSec,
        durationSec: t.durationSec,
        isRunning: t.isRunning,
        activeTask: t.activeTask,
        showPipTask: s.pomodorotimer.showPipTask,
        theme: getThemeById(s.focusTheme.focusTheme),
      });
    };

    renderFrame();

    const stream = canvas.captureStream(2);
    const video = document.createElement("video") as WebkitPipVideoElement;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;
    video.style.position = "fixed";
    video.style.width = "1px";
    video.style.height = "1px";
    video.style.opacity = "0";
    video.style.pointerEvents = "none";
    document.body.appendChild(video);

    try {
      await video.play();

      if (
        typeof video.webkitSupportsPresentationMode === "function" &&
        video.webkitSupportsPresentationMode("picture-in-picture") &&
        typeof video.webkitSetPresentationMode === "function"
      ) {
        video.webkitSetPresentationMode("picture-in-picture");
      } else if (typeof video.requestPictureInPicture === "function") {
        await video.requestPictureInPicture();
      } else {
        throw new Error("Video Picture-in-Picture is not supported");
      }

      const handleLeave = () => {
        void cleanupVideoPip();
      };

      const handleWebkitModeChange = () => {
        if (video.webkitPresentationMode !== "picture-in-picture") {
          void cleanupVideoPip();
        }
      };

      video.addEventListener("leavepictureinpicture", handleLeave);
      video.addEventListener(
        "webkitpresentationmodechanged",
        handleWebkitModeChange
      );

      const unsubscribeTimer = useTimerStore.subscribe(renderFrame);
      const unsubscribeSettings = useSettingsStore.subscribe(renderFrame);
      const intervalId = window.setInterval(renderFrame, 1000);

      videoPipRef.current = {
        video,
        canvas,
        stream,
        unsubscribeTimer,
        unsubscribeSettings,
        intervalId,
        cleanupListeners: () => {
          video.removeEventListener("leavepictureinpicture", handleLeave);
          video.removeEventListener(
            "webkitpresentationmodechanged",
            handleWebkitModeChange
          );
        },
      };

      setPipState(true, "video");
      return true;
    } catch {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      video.remove();
      setPipState(false, null);
      return false;
    }
  }, [cleanupVideoPip, setPipState]);

  const openPip = useCallback(async (): Promise<boolean> => {
    const engine = detectPipEngine();
    if (!engine) return false;
    if (engine === "document") {
      return openDocumentPip();
    }
    return openVideoPip();
  }, [openDocumentPip, openVideoPip]);

  const togglePip = useCallback(async (): Promise<boolean> => {
    if (usePipStore.getState().isPipActive) {
      await closePip();
      return false;
    }
    return openPip();
  }, [closePip, openPip]);

  useEffect(() => {
    return () => {
      if (docPipWindowRef.current || docPipRootRef.current) {
        cleanupDocumentPip();
      }
      if (videoPipRef.current) {
        void cleanupVideoPip();
      }
    };
  }, [cleanupDocumentPip, cleanupVideoPip]);

  return {
    isPipActive,
    pipEngine,
    isPipSupported,
    openPip,
    closePip,
    togglePip,
  };
}
