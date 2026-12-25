import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { THEMES_CATALOG } from "@/data/themes";
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  mergeWithDefaultSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import { justFocusDb } from "@/db/indexedDb";
import {
  FIRST_PAINT_SCRIPT,
  PLAIN_BACKDROP,
  saveFirstPaint,
} from "@/features/themes/firstPaint";
import {
  AnimatedSceneCanvas,
  BackgroundRenderer,
  MAX_CUSTOM_UPLOADS,
  MAX_UPLOAD_SIZE_BYTES,
  MAX_YOUTUBE_VIDEOS,
  SettingsThemesPanel,
  WebGLGradientCanvas,
  buildYouTubeBackgroundEmbedUrl,
  extractYouTubeVideoId,
  filterThemesCatalog,
  pickSessionRandomTheme,
  resetRandomThemeSessionCache,
  resolveEffectiveTheme,
  validateCustomBackgroundFile,
  validateImageDimensions,
} from "@/features/themes";

function createMockWebGL2Context() {
  const gl = {
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    ARRAY_BUFFER: 34962,
    STATIC_DRAW: 35044,
    FLOAT: 5126,
    TRIANGLES: 4,
    createShader: vi.fn((type: number) => ({ kind: "shader", type })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ kind: "program" })),
    attachShader: vi.fn(),
    detachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    createBuffer: vi.fn(() => ({ kind: "buffer" })),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    deleteBuffer: vi.fn(),
    createVertexArray: vi.fn(() => ({ kind: "vao" })),
    bindVertexArray: vi.fn(),
    deleteVertexArray: vi.fn(),
    getAttribLocation: vi.fn(() => 0),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    getUniformLocation: vi.fn((_p: unknown, name: string) => ({ name })),
    uniform1f: vi.fn(),
    uniform2f: vi.fn(),
    uniform3f: vi.fn(),
    viewport: vi.fn(),
    drawArrays: vi.fn(),
  };
  return gl;
}

describe("JustFocus Wave 1A — Themes & WebGL Background Engine", () => {
  beforeEach(async () => {
    // Silence jsdom's unimplemented canvas getContext warning by returning null cleanly by default
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    window.localStorage.clear();
    window.sessionStorage.clear();
    resetRandomThemeSessionCache();
    await justFocusDb.clearAll();
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useAppStore.setState({
      dashboardMode: "home",
      activeDrawer: null,
      settingsOpen: false,
      settingsTab: "themes",
      clearModeActive: false,
      toasts: [],
    });
    document.documentElement.dataset.themeTone = "dark";
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
  });

  // --------------------------------------------------------------------------
  // 1. Theme Resolution & Legacy Aliases
  // --------------------------------------------------------------------------
  describe("resolveEffectiveTheme", () => {
    it("resolves independent mode themes including Flocus legacy aliases", () => {
      const settings = mergeWithDefaultSettings({
        homeTheme: { homeTheme: "Thermal" },
        focusTheme: { focusTheme: "animated" }, // legacy alias -> LavaLamp
        ambientTheme: { ambientTheme: "totoforest" }, // legacy alias -> TotoForest
      });

      const home = resolveEffectiveTheme("home", settings);
      expect(home.kind).toBe("catalog");
      expect(home.rawId).toBe("Thermal");
      expect(home.isLight).toBe(false);

      const focus = resolveEffectiveTheme("focus", settings);
      expect(focus.kind).toBe("catalog");
      if (focus.kind === "catalog") {
        expect(focus.theme.id).toBe("LavaLamp");
        expect(focus.theme.type).toBe("animated");
      }

      const ambient = resolveEffectiveTheme("ambient", settings);
      expect(ambient.kind).toBe("catalog");
      if (ambient.kind === "catalog") {
        expect(ambient.theme.id).toBe("TotoForest");
      }
    });

    it("resolves custom upload, YouTube video, and explicit custom|<flip> theme prefixes", () => {
      const settings = mergeWithDefaultSettings({
        homeTheme: { homeTheme: "upload|01TESTUPLOAD" },
        focusTheme: { focusTheme: "youtube|jfKfPfyJRdk" },
        ambientTheme: { ambientTheme: "custom|matcha" },
        customBackgrounds: {
          uploads: [
            {
              id: "01TESTUPLOAD",
              name: "Cozy Desk",
              mimeType: "image/webp",
              createdAt: 1000,
              thumbDataUrl: "data:image/webp;base64,AAAA",
            },
          ],
        },
        themes: {
          videos: [
            {
              id: "jfKfPfyJRdk",
              videoId: "jfKfPfyJRdk",
              url: "https://youtu.be/jfKfPfyJRdk",
              title: "Lofi Girl Study",
            },
          ],
        },
      });

      const home = resolveEffectiveTheme("home", settings);
      expect(home.kind).toBe("upload");
      if (home.kind === "upload") {
        expect(home.uploadId).toBe("01TESTUPLOAD");
        expect(home.displayName).toBe("Cozy Desk");
      }

      const focus = resolveEffectiveTheme("focus", settings);
      expect(focus.kind).toBe("youtube");
      if (focus.kind === "youtube") {
        expect(focus.videoId).toBe("jfKfPfyJRdk");
        expect(focus.displayName).toBe("Lofi Girl Study");
        expect(focus.embedUrl).toContain("autoplay=1");
        expect(focus.embedUrl).toContain("mute=1");
        expect(focus.embedUrl).toContain("loop=1");
        expect(focus.embedUrl).toContain("playlist=jfKfPfyJRdk");
      }

      const ambient = resolveEffectiveTheme("ambient", settings);
      expect(ambient.kind).toBe("flip");
      if (ambient.kind === "flip") {
        expect(ambient.rawId).toBe("custom|matcha");
        expect(ambient.isLight).toBe(true);
      }
    });
  });

  // --------------------------------------------------------------------------
  // 2. Flip Clock / Flip Timer Background Preservation & Opt-in Override
  // --------------------------------------------------------------------------
  describe("Flip Clock / Flip Timer Background Behavior", () => {
    it("preserves the selected background image/theme when Flip Clock is active on Home or Focus", () => {
      const homeSettings = mergeWithDefaultSettings({
        homeTheme: { homeTheme: "LofiCafe" },
        clock: { useFlip: true, flipClockTheme: "sakura" },
      });

      const home = resolveEffectiveTheme("home", homeSettings);
      expect(home.kind).toBe("catalog");
      expect(home.rawId).toBe("LofiCafe");

      const focusSettings = mergeWithDefaultSettings({
        focusTheme: { focusTheme: "LofiCafe" },
        pomodorotimer: {
          useFlip: true,
          timerStyle: "flip",
          flipTimerTheme: "black",
        },
      });
      const focus = resolveEffectiveTheme("focus", focusSettings);
      expect(focus.kind).toBe("catalog");
      expect(focus.rawId).toBe("LofiCafe");
    });

    it("supports opt-in solid flip override when respectFlipOverride is explicitly true", () => {
      const settings = mergeWithDefaultSettings({
        homeTheme: { homeTheme: "Thermal" },
        focusTheme: { focusTheme: "LofiCafe" },
        clock: { useFlip: true, flipClockTheme: "sakura" },
        pomodorotimer: {
          useFlip: false,
          timerStyle: "flip",
          flipTimerTheme: "sky",
        },
      });

      const home = resolveEffectiveTheme("home", settings, {
        respectFlipOverride: true,
      });
      expect(home.kind).toBe("flip");
      expect(home.rawId).toBe("custom|sakura");
      expect(home.isLight).toBe(true);
      expect(home.overlayOpacity).toBe(0);

      const focus = resolveEffectiveTheme("focus", settings, {
        respectFlipOverride: true,
      });
      expect(focus.kind).toBe("flip");
      expect(focus.rawId).toBe("custom|sky");
      expect(focus.isLight).toBe(true);
    });

    it("does NOT apply flip override on Ambient mode even when respectFlipOverride is true", () => {
      const settings = mergeWithDefaultSettings({
        ambientTheme: { ambientTheme: "TotoForest" },
        clock: { useFlip: true, flipClockTheme: "white" },
        pomodorotimer: {
          useFlip: true,
          timerStyle: "flip",
          flipTimerTheme: "peach",
        },
      });

      const ambient = resolveEffectiveTheme("ambient", settings, {
        respectFlipOverride: true,
      });
      expect(ambient.kind).toBe("catalog");
      expect(ambient.rawId).toBe("TotoForest");
    });
  });

  // --------------------------------------------------------------------------
  // 3. Theme Randomizer & Category / Attribute Filtering
  // --------------------------------------------------------------------------
  describe("Theme Randomizer & Catalog Filters", () => {
    it("picks a session-stable theme restricted strictly to the selected randomTheme category", () => {
      const settings = mergeWithDefaultSettings({
        extras: { randomTheme: "nature" },
      });

      let rollIndex = 0;
      const rolls = [0.2, 0.85, 0.5];
      const rng = () => rolls[rollIndex++ % rolls.length];

      const first = resolveEffectiveTheme("home", settings, { rng });
      const second = resolveEffectiveTheme("home", settings, { rng });

      expect(first.kind).toBe("catalog");
      expect(first.isRandomized).toBe(true);
      if (first.kind === "catalog") {
        expect(first.theme.category).toBe("nature");
      }
      // Session-stable: subsequent resolution returns identical theme ID
      expect(second.rawId).toBe(first.rawId);

      // Different mode caches independently
      const focusPick = resolveEffectiveTheme("focus", settings, { rng });
      expect(focusPick.kind).toBe("catalog");
      if (focusPick.kind === "catalog") {
        expect(focusPick.theme.category).toBe("nature");
      }
      expect(focusPick.rawId).not.toBe(first.rawId);
    });

    it("pickSessionRandomTheme supports every category scope and resets cleanly", () => {
      const animatedPick = pickSessionRandomTheme("focus", "animated", {
        rng: () => 0.1,
      });
      expect(animatedPick.category).toBe("animated");

      resetRandomThemeSessionCache();
      const repicked = pickSessionRandomTheme("focus", "animated", {
        rng: () => 0.9,
      });
      expect(repicked.category).toBe("animated");
      expect(repicked.id).not.toBe(animatedPick.id);
    });

    it("filters catalog accurately by Brightness, comma-separated Color, and Type", () => {
      const lightBlue = filterThemesCatalog(THEMES_CATALOG, {
        brightness: "Light",
        color: "Blue",
        type: "All",
      });
      expect(lightBlue.length).toBeGreaterThan(0);
      expect(
        lightBlue.every(
          (t) =>
            t.filters.brightness === "Light" &&
            t.filters.color.toLowerCase().includes("blue")
        )
      ).toBe(true);
      // Includes multi-color theme Cotton ("Blue, Pink")
      expect(lightBlue.some((t) => t.id === "Cotton")).toBe(true);

      const animatedOnly = filterThemesCatalog(THEMES_CATALOG, {
        brightness: "All",
        color: "All",
        type: "Animated",
      });
      expect(animatedOnly).toHaveLength(7);
      expect(animatedOnly.every((t) => t.category === "animated")).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // 4. YouTube URL Extraction
  // --------------------------------------------------------------------------
  describe("YouTube URL Extraction", () => {
    it("extracts valid 11-char video IDs from all YouTube URL formats", () => {
      const validCases: Array<[string, string]> = [
        ["https://www.youtube.com/watch?v=jfKfPfyJRdk", "jfKfPfyJRdk"],
        [
          "https://youtube.com/watch?v=4xDzrJKXOOY&t=120s&list=PL12345",
          "4xDzrJKXOOY",
        ],
        ["https://youtu.be/5qap5aO4i9A?si=abcdef", "5qap5aO4i9A"],
        ["https://m.youtube.com/watch?v=DWcJFNfaw9c", "DWcJFNfaw9c"],
        ["https://music.youtube.com/watch?v=rUxyKA_-grg", "rUxyKA_-grg"],
        ["https://www.youtube.com/embed/jfKfPfyJRdk", "jfKfPfyJRdk"],
        ["https://www.youtube-nocookie.com/embed/jfKfPfyJRdk", "jfKfPfyJRdk"],
        ["https://www.youtube.com/shorts/jfKfPfyJRdk", "jfKfPfyJRdk"],
        ["https://www.youtube.com/live/jfKfPfyJRdk?feature=share", "jfKfPfyJRdk"],
        ["youtu.be/jfKfPfyJRdk", "jfKfPfyJRdk"],
      ];

      for (const [url, expectedId] of validCases) {
        expect(extractYouTubeVideoId(url)).toBe(expectedId);
      }

      const embedUrl = buildYouTubeBackgroundEmbedUrl("jfKfPfyJRdk");
      expect(embedUrl).toContain("youtube-nocookie.com/embed/jfKfPfyJRdk");
      expect(embedUrl).toContain("autoplay=1");
      expect(embedUrl).toContain("mute=1");
      expect(embedUrl).toContain("loop=1");
      expect(embedUrl).toContain("playlist=jfKfPfyJRdk");
      expect(embedUrl).toContain("controls=0");
    });

    it("rejects non-YouTube domains, invalid IDs, playlists without video, and unsafe schemes", () => {
      const invalidCases = [
        "",
        "not a url",
        "https://vimeo.com/123456789",
        "https://www.youtube.com/playlist?list=PL12345678901234",
        "https://www.youtube.com/watch?v=short",
        "javascript:alert(1)",
        "https://evil-youtube.com/watch?v=jfKfPfyJRdk",
      ];

      for (const input of invalidCases) {
        expect(extractYouTubeVideoId(input)).toBeNull();
      }
    });
  });

  // --------------------------------------------------------------------------
  // 5. Custom Upload File & Dimension Validation
  // --------------------------------------------------------------------------
  describe("Custom Upload Validation", () => {
    it("accepts JPG, PNG, WEBP, and HEIC files within 5 MB", () => {
      expect(
        validateCustomBackgroundFile({
          name: "wallpaper.jpg",
          type: "image/jpeg",
          size: 1_500_000,
        })
      ).toEqual({ ok: true });

      expect(
        validateCustomBackgroundFile({
          name: "desk.png",
          type: "image/png",
          size: MAX_UPLOAD_SIZE_BYTES,
        })
      ).toEqual({ ok: true });

      expect(
        validateCustomBackgroundFile({
          name: "scene.webp",
          type: "image/webp",
          size: 250_000,
        })
      ).toEqual({ ok: true });

      // HEIC often has empty MIME type on desktop browsers; extension fallback passes
      expect(
        validateCustomBackgroundFile({
          name: "IMG_1024.HEIC",
          type: "",
          size: 2_000_000,
        })
      ).toEqual({ ok: true });
    });

    it("rejects unsupported formats, empty files, oversized files, and limit exceeded", () => {
      const gif = validateCustomBackgroundFile({
        name: "anim.gif",
        type: "image/gif",
        size: 100_000,
      });
      expect(gif.ok).toBe(false);
      if (!gif.ok) expect(gif.code).toBe("unsupported-format");

      const empty = validateCustomBackgroundFile({
        name: "empty.png",
        type: "image/png",
        size: 0,
      });
      expect(empty.ok).toBe(false);
      if (!empty.ok) expect(empty.code).toBe("empty-file");

      const huge = validateCustomBackgroundFile({
        name: "4k.png",
        type: "image/png",
        size: MAX_UPLOAD_SIZE_BYTES + 1,
      });
      expect(huge.ok).toBe(false);
      if (!huge.ok) expect(huge.code).toBe("file-too-large");

      const full = validateCustomBackgroundFile(
        { name: "sixth.jpg", type: "image/jpeg", size: 500_000 },
        MAX_CUSTOM_UPLOADS
      );
      expect(full.ok).toBe(false);
      if (!full.ok) expect(full.code).toBe("limit-reached");
    });

    it("validates minimum 800px resolution on longer side", () => {
      expect(validateImageDimensions(1920, 1080)).toEqual({ ok: true });
      expect(validateImageDimensions(1280, 720)).toEqual({ ok: true });
      expect(validateImageDimensions(800, 600)).toEqual({ ok: true });
      expect(validateImageDimensions(600, 800)).toEqual({ ok: true });

      const small = validateImageDimensions(799, 600);
      expect(small.ok).toBe(false);
      if (!small.ok) expect(small.code).toBe("dimensions-too-small");

      const invalid = validateImageDimensions(0, 1000);
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) expect(invalid.code).toBe("read-error");
    });
  });

  // --------------------------------------------------------------------------
  // 6. BackgroundRenderer, WebGLGradientCanvas & AnimatedSceneCanvas DOM Tests
  // --------------------------------------------------------------------------
  describe("BackgroundRenderer & Animated Canvases", () => {
    it("renders #bg-image and toggles documentElement.dataset.themeTone for light & dark themes", () => {
      useSettingsStore.getState().setModeTheme("home", "white");
      const { container } = render(<BackgroundRenderer />);

      expect(container.querySelector("#bg-image")).toBeTruthy();
      expect(document.documentElement.dataset.themeTone).toBe("light");

      act(() => {
        useSettingsStore.getState().setModeTheme("home", "Thermal");
      });
      expect(document.documentElement.dataset.themeTone).toBe("dark");

      // Enabling Flip Clock keeps the selected background image/theme intact
      act(() => {
        useSettingsStore.getState().setModeTheme("home", "LofiCafe");
        useSettingsStore
          .getState()
          .updateGroup("clock", { useFlip: true, flipClockTheme: "sakura" });
      });
      expect(document.documentElement.dataset.themeTone).toBe("dark");
      expect(
        screen
          .getByTestId("background-renderer")
          .getAttribute("data-active-theme")
      ).toBe("LofiCafe");
      expect(container.querySelector("#bg-image img")).toBeTruthy();

      // Explicit custom|<flipTheme> theme still renders solid light flip theme
      act(() => {
        useSettingsStore.getState().setModeTheme("home", "custom|sakura");
      });
      expect(document.documentElement.dataset.themeTone).toBe("light");
      expect(
        screen
          .getByTestId("background-renderer")
          .getAttribute("data-active-theme")
      ).toBe("custom|sakura");
    });

    it("initializes WebGL2 shader, pauses RAF on document hidden, and releases all GPU buffers/shaders/program on unmount", () => {
      const mockGl = createMockWebGL2Context();
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        ((contextId: string) =>
          contextId === "webgl2" ? mockGl : null) as HTMLCanvasElement["getContext"]
      );
      const cancelRafSpy = vi.spyOn(window, "cancelAnimationFrame");

      const { unmount } = render(
        <WebGLGradientCanvas
          colors={["#DF437A", "#3d57d6", "#a117fd", "#ec634b"]}
        />
      );

      expect(
        document.querySelector("[data-renderer='webgl2']")
      ).toBeTruthy();
      expect(mockGl.createShader).toHaveBeenCalledTimes(2);
      expect(mockGl.createProgram).toHaveBeenCalledTimes(1);
      expect(mockGl.createBuffer).toHaveBeenCalledTimes(1);
      expect(mockGl.createVertexArray).toHaveBeenCalledTimes(1);
      expect(mockGl.drawArrays).toHaveBeenCalled();

      // Simulate tab becoming hidden -> pauses RAF cleanly
      act(() => {
        Object.defineProperty(document, "visibilityState", {
          value: "hidden",
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(
        document.querySelector("[data-animation-paused='true']")
      ).toBeTruthy();
      expect(cancelRafSpy).toHaveBeenCalled();

      // Unmount releases all WebGL GPU allocations cleanly (zero leaks)
      unmount();
      expect(mockGl.useProgram).toHaveBeenCalledWith(null);
      expect(mockGl.deleteBuffer).toHaveBeenCalledTimes(1);
      expect(mockGl.deleteVertexArray).toHaveBeenCalledTimes(1);
      expect(mockGl.deleteShader).toHaveBeenCalledTimes(2);
      expect(mockGl.deleteProgram).toHaveBeenCalledTimes(1);
    });

    it("renders #bg-canvas for WebGL animated & scene themes and respects noAnimatedThemes", () => {
      useSettingsStore.getState().setModeTheme("home", "LavaLamp");
      const { container } = render(<BackgroundRenderer />);

      const canvasLayer = container.querySelector("#bg-canvas");
      expect(canvasLayer).toBeTruthy();
      // Without GPU context, WebGLGradientCanvas falls back seamlessly to CSS mesh
      expect(
        canvasLayer?.querySelector("[data-renderer='css-fallback']")
      ).toBeTruthy();

      // Enable noAnimatedThemes -> marks animation paused and does not mount live <canvas>
      act(() => {
        useSettingsStore
          .getState()
          .setSetting("extras", "noAnimatedThemes", true);
      });
      expect(
        container.querySelector("#bg-canvas [data-animation-paused='true']")
      ).toBeTruthy();
      expect(container.querySelector("#bg-canvas canvas")).toBeNull();

      // Animated scene theme (`RainyLofiCafe`) renders AnimatedSceneCanvas with `rain`
      act(() => {
        useSettingsStore
          .getState()
          .setSetting("extras", "noAnimatedThemes", false);
        useSettingsStore.getState().setModeTheme("home", "RainyLofiCafe");
      });
      expect(
        container.querySelector("#bg-canvas [data-scene-effect='rain']")
      ).toBeTruthy();
    });

    it("respects prefers-reduced-motion: reduce on WebGLGradientCanvas and AnimatedSceneCanvas", () => {
      vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      const { rerender } = render(
        <WebGLGradientCanvas
          colors={["#DF437A", "#3d57d6", "#a117fd", "#ec634b"]}
        />
      );
      expect(
        document.querySelector("[data-animation-paused='true']")
      ).toBeTruthy();
      expect(document.querySelector("canvas")).toBeNull();

      rerender(<AnimatedSceneCanvas effect="snow" />);
      expect(
        document.querySelector(
          "[data-scene-effect='snow'][data-animation-paused='true']"
        )
      ).toBeTruthy();
      expect(document.querySelector("canvas")).toBeNull();
    });

    it("loads upload|<id> from justFocusDb and renders #bg-youtube iframe for youtube|<videoId>", async () => {
      await justFocusDb.putCustomTheme({
        id: "UPLOAD_01",
        name: "Studio",
        mimeType: "image/png",
        dataUrl: "data:image/png;base64,iVBORw0KGgo=",
        sizeBytes: 2048,
        createdAt: Date.now(),
      });
      useSettingsStore.getState().updateGroup("customBackgrounds", {
        uploads: [
          {
            id: "UPLOAD_01",
            name: "Studio",
            mimeType: "image/png",
            createdAt: Date.now(),
          },
        ],
      });
      useSettingsStore.getState().setModeTheme("home", "upload|UPLOAD_01");

      const { container } = render(<BackgroundRenderer />);

      await waitFor(() => {
        const img = container.querySelector("#bg-image img");
        expect(img?.getAttribute("src")).toBe(
          "data:image/png;base64,iVBORw0KGgo="
        );
      });

      // Switch to YouTube video background
      act(() => {
        useSettingsStore.getState().setModeTheme("home", "youtube|jfKfPfyJRdk");
      });

      const iframe = container.querySelector("#bg-youtube iframe");
      expect(iframe).toBeTruthy();
      expect(iframe?.getAttribute("src")).toContain(
        "youtube-nocookie.com/embed/jfKfPfyJRdk"
      );
      expect(iframe?.getAttribute("tabindex")).toBe("-1");
      expect(iframe?.getAttribute("aria-hidden")).toBe("true");
    });
  });

  describe("while a page or a picture is still loading", () => {
    const root = document.documentElement;
    const backdrop = () => root.style.getPropertyValue("--jf-backdrop");
    const photoOf = (id: string) => THEMES_CATALOG.find((t) => t.id === id)!.imageUrl!;

    /** What the browser does with the page head, before it draws anything. */
    const openPage = (path: string) => {
      root.removeAttribute("style");
      root.dataset.themeTone = "dark";
      window.history.replaceState(null, "", path);
      new Function(FIRST_PAINT_SCRIPT)();
    };

    beforeEach(() => root.removeAttribute("style"));
    afterEach(() => {
      root.removeAttribute("style");
      window.history.replaceState(null, "", "/");
      vi.useRealTimers();
    });

    it("the server sends no theme, because it can't know the visitor's", () => {
      const html = renderToString(<BackgroundRenderer modeOverride="home" />);
      expect(html).toContain("var(--jf-backdrop,");
      expect(html).not.toMatch(/bg-image|bg-canvas|<img/);
    });

    it("the page head shows each page's own theme before anything is drawn", () => {
      saveFirstPaint(
        mergeWithDefaultSettings({
          homeTheme: { homeTheme: "FujiConvenience" },
          focusTheme: { focusTheme: "white" },
          ambientTheme: { ambientTheme: "custom|black" },
        })
      );
      openPage("/");
      expect(backdrop()).toContain(photoOf("FujiConvenience"));
      expect(root.style.getPropertyValue("--jf-backdrop-scrim")).toMatch(/^rgba/);
      expect(root.dataset.themeTone).toBe("dark");

      for (const path of ["/focus", "/r/abc", "/p/abc"]) {
        openPage(path);
        expect(root.dataset.themeTone).toBe("light");
      }
      openPage("/ambient");
      expect(backdrop()).not.toContain("url(");
    });

    it("starts plain when the theme can't be known yet, but not for a new visitor", () => {
      window.localStorage.clear();
      openPage("/");
      expect(backdrop()).toBe("");

      window.localStorage.setItem(SETTINGS_STORAGE_KEY, "{}");
      openPage("/");
      expect(backdrop()).toBe(PLAIN_BACKDROP);

      const random = mergeWithDefaultSettings({ extras: { randomTheme: "all" } });
      saveFirstPaint(random);
      openPage("/");
      expect(backdrop()).toBe(PLAIN_BACKDROP);
    });

    it("never shows a photo theme's substitute gradient unless the photo fails", () => {
      useSettingsStore.getState().setModeTheme("home", "FujiConvenience");
      const { container } = render(<BackgroundRenderer />);
      const layer = container.querySelector<HTMLElement>("#bg-image")!;
      expect(layer.style.background).toBe("");

      vi.useFakeTimers();
      fireEvent.error(layer.querySelector("img")!);
      expect(layer.style.background).toContain("linear-gradient");
      // The next photo then fades in over the gradient, not over the missing photo
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(backdrop()).toContain("linear-gradient");
    });

    it("uses the gradient when an uploaded photo isn't on this device", async () => {
      useSettingsStore.getState().setModeTheme("home", "upload|MISSING");
      const { container } = render(<BackgroundRenderer />);
      const layer = container.querySelector<HTMLElement>("#bg-image")!;
      await waitFor(() => expect(layer.style.background).toContain("gradient"));
    });

    it("draws a theme even if the saved settings could not be read", () => {
      useSettingsStore.setState({ hasHydrated: false });
      const { container } = render(<BackgroundRenderer />);
      expect(container.querySelector("#bg-image")).not.toBeNull();
      useSettingsStore.setState({ hasHydrated: true });
    });

    it("remembers a new theme at once, and isn't bothered by other settings", () => {
      render(<BackgroundRenderer />);
      const remembered = () => window.localStorage.getItem("justfocus_first_paint_v1");
      act(() => useSettingsStore.getState().setModeTheme("focus", "FujiConvenience"));
      expect(remembered()).toContain(photoOf("FujiConvenience"));

      window.localStorage.removeItem("justfocus_first_paint_v1");
      act(() => useSettingsStore.getState().setSetting("clock", "showSeconds", true));
      expect(remembered()).toBeNull();
    });

    it("doesn't remember the theme of a shared room or setup as the user's own", () => {
      useSettingsStore.getState().applyPresetOverlay({
        homeTheme: { homeTheme: "FujiConvenience" },
      });
      render(<BackgroundRenderer />);
      openPage("/");
      expect(backdrop()).not.toBe("");
      expect(backdrop()).not.toContain(photoOf("FujiConvenience"));
    });

    it("fades a newly chosen photo in over what was on screen before", () => {
      vi.useFakeTimers();
      useSettingsStore.getState().setModeTheme("home", "FujiConvenience");
      const { container } = render(<BackgroundRenderer />);
      const finishLoading = () => {
        fireEvent.load(container.querySelector("#bg-image img")!);
        act(() => {
          vi.advanceTimersByTime(1000);
        });
      };
      finishLoading();
      expect(backdrop()).toContain(photoOf("FujiConvenience"));

      act(() => useSettingsStore.getState().setModeTheme("home", "LofiCafe"));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(backdrop()).toContain(photoOf("FujiConvenience"));
      finishLoading();
      expect(backdrop()).toContain(photoOf("LofiCafe"));
    });

    it("draws the settings preview without a fade, which iPhones put in the wrong place", () => {
      const { container } = render(
        <BackgroundRenderer previewMode themeIdOverride="FujiConvenience" />
      );
      const photo = container.querySelector("img")!;
      expect(photo.className).not.toMatch(/opacity|transition/);
    });
  });

  // --------------------------------------------------------------------------
  // 7. SettingsThemesPanel Interactive Flows
  // --------------------------------------------------------------------------
  describe("SettingsThemesPanel", () => {
    it("switches modes, applies theme on click, applies to all modes, and toggles See all / Show less", () => {
      render(<SettingsThemesPanel initialMode="home" />);

      // Hero preview initially displays Thermal (default Home theme)
      expect(screen.getByTestId("hero-theme-name").textContent).toBe("Thermal");

      // Switch to Focus tab and expand Scenic row
      fireEvent.click(screen.getByRole("tab", { name: "Focus" }));
      const scenicSection = document.querySelector(
        "[data-category-section='scenic']"
      ) as HTMLElement;
      expect(scenicSection).toBeTruthy();

      // Initially shows 3 cards + "See all (24)" button
      const seeAllBtn = within(scenicSection).getByRole("button", {
        name: "See all (24)",
      });
      expect(seeAllBtn).toBeTruthy();
      fireEvent.click(seeAllBtn);
      expect(
        within(scenicSection).getByRole("button", { name: "Show less" })
      ).toBeTruthy();

      // Select "Winter Cabin" (index > 3, visible after expanding)
      fireEvent.click(
        within(scenicSection).getByRole("button", { name: "Winter Cabin" })
      );
      expect(useSettingsStore.getState().settings.focusTheme.focusTheme).toBe(
        "WinterCabin"
      );
      expect(useAppStore.getState().checklist.theme).toBe(true);
      expect(screen.getByTestId("hero-theme-name").textContent).toBe(
        "Winter Cabin"
      );

      // Apply to all modes from hero button
      fireEvent.click(
        within(screen.getByTestId("theme-hero-preview")).getByRole("button", {
          name: /Apply to all modes/i,
        })
      );
      const { homeTheme, focusTheme, ambientTheme } =
        useSettingsStore.getState().settings;
      expect(homeTheme.homeTheme).toBe("WinterCabin");
      expect(focusTheme.focusTheme).toBe("WinterCabin");
      expect(ambientTheme.ambientTheme).toBe("WinterCabin");
    });

    it("filters Theme Library via Brightness/Color/Type dropdowns and manages YouTube video backgrounds (max 5 + delete fallback)", () => {
      render(<SettingsThemesPanel initialMode="home" />);

      // Filter by Type = Animated -> only Animated section remains
      fireEvent.change(screen.getByLabelText("Type"), {
        target: { value: "Animated" },
      });
      expect(
        document.querySelector("[data-category-section='animated']")
      ).toBeTruthy();
      expect(
        document.querySelector("[data-category-section='scenic']")
      ).toBeNull();

      // Expand Custom Background card
      fireEvent.click(
        screen.getByRole("button", { name: /Custom Background/i })
      );

      const ytInput = screen.getByLabelText("YouTube video URL");
      const saveBtn = screen.getByRole("button", { name: "Save Video" });

      // Invalid URL shows alert
      fireEvent.change(ytInput, { target: { value: "https://vimeo.com/123" } });
      fireEvent.click(saveBtn);
      expect(screen.getByRole("alert").textContent).toMatch(/valid YouTube/i);

      // Add 5 valid YouTube videos
      const ids = [
        "jfKfPfyJRdk",
        "4xDzrJKXOOY",
        "5qap5aO4i9A",
        "DWcJFNfaw9c",
        "rUxyKA_-grg",
      ];
      for (const id of ids) {
        fireEvent.change(ytInput, {
          target: { value: `https://youtu.be/${id}` },
        });
        fireEvent.click(saveBtn);
      }

      expect(useSettingsStore.getState().settings.themes.videos).toHaveLength(
        MAX_YOUTUBE_VIDEOS
      );
      expect(useSettingsStore.getState().settings.homeTheme.homeTheme).toBe(
        `youtube|${ids[4]}`
      );

      // 6th video is blocked with clear message
      fireEvent.change(ytInput, {
        target: { value: "https://youtu.be/dQw4w9WgXcQ" },
      });
      fireEvent.click(saveBtn);
      expect(screen.getByRole("alert").textContent).toMatch(/up to 5/i);
      expect(useSettingsStore.getState().settings.themes.videos).toHaveLength(
        MAX_YOUTUBE_VIDEOS
      );

      // Deleting the currently active YouTube video falls homeTheme back to Thermal
      const activeTitle =
        useSettingsStore.getState().settings.themes.videos[0].title;
      fireEvent.click(
        screen.getByRole("button", {
          name: `Delete YouTube video ${activeTitle}`,
        })
      );
      expect(useSettingsStore.getState().settings.themes.videos).toHaveLength(
        MAX_YOUTUBE_VIDEOS - 1
      );
      expect(useSettingsStore.getState().settings.homeTheme.homeTheme).toBe(
        "Thermal"
      );

      // Verify DEFAULT_SETTINGS untouched
      expect(DEFAULT_SETTINGS.themes.videos).toHaveLength(0);
    });
  });
});
