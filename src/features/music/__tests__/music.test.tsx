import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CURATED_STATIONS } from "@/data/music";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { SoundsMusicDrawer, disposeSoundEngine, useSoundscapeStore } from "@/features/sounds";
import {
  MAX_MUSIC_FAVORITES,
  MyMusicTab,
  PlaylistLibraryTab,
  addMusicFavorite,
  useMusicStore,
} from "../index";

const SAMPLE_URLS = {
  spotify: "https://open.spotify.com/playlist/4Zjli1P13J5mmSCD5iKAXK",
  youtubeVideo: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
  youtubePlaylist: "https://www.youtube.com/playlist?list=PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i",
  apple: "https://music.apple.com/us/playlist/lofi-beats/pl.u-1234567890",
  soundcloud: "https://soundcloud.com/lofi_girl/sets/lofi-hip-hop-beats",
  amazon: "https://music.amazon.com/playlists/B08EXAMPLE12",
};

function resetStores() {
  window.localStorage.clear();
  disposeSoundEngine();
  useSettingsStore.getState().resetSettings();
  useSettingsStore.getState().clearPresetOverlay();
  useAppStore.setState({
    dashboardMode: "focus",
    activeDrawer: "sounds",
    roomMutedSounds: false,
  });
  useSoundscapeStore.getState().resetRuntime();
  useMusicStore.getState().resetRuntime();
}

describe("Wave 1D — Music Player, 5 Platforms, Favorites Cap & Auto-Resume", () => {
  beforeEach(() => {
    resetStores();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe("My Music Favorites Max-5 Cap & Multi-Platform Parsing", () => {
    it("saves up to 5 favorites across all 5 platforms and rejects the 6th", () => {
      const store = useMusicStore.getState();

      expect(store.saveFavorite(SAMPLE_URLS.spotify, "Study Spotify").ok).toBe(true);
      expect(store.saveFavorite(SAMPLE_URLS.youtubeVideo, "Lofi Girl Live").ok).toBe(true);
      expect(store.saveFavorite(SAMPLE_URLS.apple, "Apple Focus").ok).toBe(true);
      expect(store.saveFavorite(SAMPLE_URLS.soundcloud, "SC Beats").ok).toBe(true);
      expect(store.saveFavorite(SAMPLE_URLS.amazon, "Amazon Chill").ok).toBe(true);

      const saved = useSettingsStore.getState().settings.music.favorites;
      expect(saved).toHaveLength(MAX_MUSIC_FAVORITES);
      expect(saved.map((f) => f.type)).toEqual([
        "spotify",
        "youtube",
        "apple",
        "soundcloud",
        "amazon",
      ]);

      // 6th favorite must be rejected with limit reason
      const sixth = useMusicStore
        .getState()
        .saveFavorite(SAMPLE_URLS.youtubePlaylist, "Sixth Item");
      expect(sixth.ok).toBe(false);
      if (!sixth.ok) {
        expect(sixth.reason).toBe("limit");
      }
      expect(useSettingsStore.getState().settings.music.favorites).toHaveLength(5);

      // Removing one allows adding another
      useMusicStore.getState().removeFavorite(saved[0].uri);
      expect(useSettingsStore.getState().settings.music.favorites).toHaveLength(4);
      expect(
        useMusicStore.getState().saveFavorite(SAMPLE_URLS.youtubePlaylist, "Sixth Allowed")
          .ok
      ).toBe(true);
      expect(useSettingsStore.getState().settings.music.favorites).toHaveLength(5);
    });

    it("deduplicates Spotify HTTPS URLs and spotify: URIs cleanly", () => {
      const first = addMusicFavorite([], {
        uri: SAMPLE_URLS.spotify,
        name: "My Lofi",
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      const duplicate = addMusicFavorite(first.favorites, {
        uri: "spotify:playlist:4Zjli1P13J5mmSCD5iKAXK",
        name: "Duplicate",
      });
      expect(duplicate.ok).toBe(false);
      if (!duplicate.ok) {
        expect(duplicate.reason).toBe("duplicate");
      }
    });
  });

  describe("v2.6 Last-Favorite Persistence & Auto-Resume", () => {
    it("persists lastFavorite when selecting a favorite and auto-resumes on remount", () => {
      const res = useMusicStore
        .getState()
        .saveFavorite(SAMPLE_URLS.youtubeVideo, "Deep Coding Mix");
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      useMusicStore.getState().selectFavorite(res.added);
      expect(useSettingsStore.getState().settings.music.lastFavorite).toBe(
        SAMPLE_URLS.youtubeVideo
      );

      // Simulate fresh session runtime state while settings still hold lastFavorite
      useMusicStore.setState({
        activeCustomEmbed: null,
        customUrlInput: "",
      });

      render(<MyMusicTab />);

      const iframe = screen.getByTitle(/Deep Coding Mix — YouTube player/i) as HTMLIFrameElement;
      expect(iframe).toBeTruthy();
      expect(iframe.src).toContain("https://www.youtube.com/embed/jfKfPfyJRdk");
    });

    it("loads custom URLs, rejects invalid links, and allows favoriting & deleting via UI", () => {
      render(<MyMusicTab />);

      const input = screen.getByLabelText(/Playlist or video link/i);
      const loadBtn = screen.getByRole("button", { name: /^Load$/i });

      // Invalid link shows accessible error alert
      fireEvent.change(input, { target: { value: "https://example.com/not-music" } });
      fireEvent.click(loadBtn);
      expect(screen.getByRole("alert").textContent).toMatch(/Unsupported link/i);

      // Valid Apple Music link mounts accessible iframe
      fireEvent.change(input, { target: { value: SAMPLE_URLS.apple } });
      fireEvent.click(loadBtn);
      const iframe = screen.getByTitle(/Apple Music Playlist — Apple Music player/i) as HTMLIFrameElement;
      expect(iframe.src).toContain("embed.music.apple.com");

      // Favorite with custom label
      fireEvent.click(screen.getByRole("button", { name: /^Favorite$/i }));
      const labelInput = screen.getByLabelText(/Favorite label/i);
      fireEvent.change(labelInput, { target: { value: "Morning Study" } });
      fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));

      const favoritesList = screen.getByRole("list", {
        name: /Saved music favorites/i,
      });
      expect(within(favoritesList).getByText("Morning Study")).toBeTruthy();
      expect(useSettingsStore.getState().settings.music.favorites).toHaveLength(1);

      // Delete favorite
      fireEvent.click(
        screen.getByRole("button", { name: /Remove Morning Study from favorites/i })
      );
      expect(useSettingsStore.getState().settings.music.favorites).toHaveLength(0);
    });
  });

  describe("short links from SoundCloud's app", () => {
    /** What SoundCloud's oEmbed service answers for a track. */
    const answerFor = (target: string) =>
      JSON.stringify({
        title: "internet $tar by Atlantic Records",
        html: `<iframe width="100%" height="400" scrolling="no" frameborder="no" allow="autoplay; encrypted-media" src="https://w.soundcloud.com/player/?visual=true&url=${encodeURIComponent(target)}&show_artwork=true"></iframe>`,
      });
    const load = (link: string) => {
      render(<MyMusicTab />);
      fireEvent.change(screen.getByLabelText(/Playlist or video link/i), {
        target: { value: link },
      });
      fireEvent.click(screen.getByRole("button", { name: /^Load$/i }));
    };

    it("play, and resume later without looking them up again", async () => {
      const track = "https://api.soundcloud.com/tracks/2443391742";
      const fetchMock = vi.fn(async (_url: string) => new Response(answerFor(track)));
      vi.stubGlobal("fetch", fetchMock);
      load("on.soundcloud.com/UVdJAq4KBuzU92WpEk");

      const player = (await screen.findByTitle(/SoundCloud player/i)) as HTMLIFrameElement;
      expect(new URL(player.src).searchParams.get("url")).toBe(track);
      const asked = new URL(fetchMock.mock.calls[0][0]);
      expect(asked.searchParams.get("url")).toBe(
        "https://on.soundcloud.com/UVdJAq4KBuzU92WpEk"
      );

      useMusicStore.getState().resetRuntime();
      expect(useMusicStore.getState().activeCustomEmbed?.embedUrl).toBe(player.src);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("don't replace what was chosen while they were looked up", async () => {
      let answer: (response: Response) => void = () => {};
      vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
      );
      load("https://on.soundcloud.com/UVdJAq4KBuzU92WpEk");
      fireEvent.change(screen.getByLabelText(/Playlist or video link/i), {
        target: { value: SAMPLE_URLS.apple },
      });
      fireEvent.click(screen.getByRole("button", { name: /^Load$/i }));

      answer(new Response(answerFor("https://api.soundcloud.com/tracks/2443391742")));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screen.getByTitle(/Apple Music player/i)).toBeTruthy();
      expect(screen.queryByTitle(/SoundCloud player/i)).toBeNull();
    });

    it.each([
      ["SoundCloud doesn't know", () => Promise.resolve(new Response("", { status: 404 }))],
      ["can't be looked up offline", () => Promise.reject(new TypeError("Failed to fetch"))],
      ["lead to another site", () => Promise.resolve(new Response(answerFor("https://evil.example/tracks/1")))],
    ])("that %s are explained instead of played", async (_case, answer) => {
      vi.stubGlobal("fetch", vi.fn(answer));
      load("https://on.soundcloud.com/zzzzzzzzzz");
      expect((await screen.findByRole("alert")).textContent).toMatch(
        /full soundcloud\.com link/i
      );
      expect(screen.queryByTitle(/player/i)).toBeNull();
    });
  });

  describe("Playlist Library Tab & Drawer Tab Switching", () => {
    it("renders all 8 stations, lazy-loads Spotify player on click, and dismisses Spotify tip", () => {
      render(<PlaylistLibraryTab />);

      // All 8 curated stations rendered
      const stationGroup = screen.getByRole("group", {
        name: /Curated music stations/i,
      });
      expect(CURATED_STATIONS).toHaveLength(8);
      expect(within(stationGroup).getAllByRole("button")).toHaveLength(8);
      for (const station of CURATED_STATIONS) {
        expect(
          within(stationGroup).getByRole("button", { name: station.name })
        ).toBeTruthy();
      }

      // Lazy preview before clicking Load Spotify player
      expect(screen.getByText("Load Spotify player")).toBeTruthy();
      expect(screen.getByText("Plays Lofi")).toBeTruthy();
      expect(screen.queryByTitle(/Spotify playlist player/i)).toBeNull();

      // Selecting Paris Café updates preview label
      fireEvent.click(screen.getByRole("button", { name: /Paris Café/i }));
      expect(screen.getByText("Plays Paris Café")).toBeTruthy();
      expect(useSettingsStore.getState().settings.music.playlist).toBe("pariscafe");

      // Clicking Load Spotify player mounts live Spotify embed iframe
      fireEvent.click(screen.getByRole("button", { name: /Load Spotify player/i }));
      const iframe = screen.getByTitle(/Paris Café — Spotify playlist player/i) as HTMLIFrameElement;
      expect(iframe.src).toContain("open.spotify.com/embed/playlist/");

      // Dismissible Spotify web player note persists to settings
      fireEvent.click(screen.getByRole("button", { name: /Dismiss Spotify note/i }));
      expect(useSettingsStore.getState().settings.music.spotifyNoteClosed).toBe(true);
      expect(
        screen.queryByText(/Log in to Spotify web player to hear playlists in full/i)
      ).toBeNull();
    });

    it("switches cleanly between Sounds, My Music, and Playlist Library segmented tabs", () => {
      render(<SoundsMusicDrawer initialTab="sounds" />);

      const soundsTab = screen.getByRole("tab", { name: /^Sounds$/i });
      const musicTab = screen.getByRole("tab", { name: /^My Music$/i });
      const playlistsTab = screen.getByRole("tab", { name: /^Playlist Library$/i });

      expect(soundsTab.getAttribute("aria-selected")).toBe("true");
      fireEvent.click(playlistsTab);
      expect(playlistsTab.getAttribute("aria-selected")).toBe("true");
      expect(useMusicStore.getState().activeTab).toBe("playlists");

      // Keyboard navigation with ArrowLeft moves back to My Music
      fireEvent.keyDown(playlistsTab, { key: "ArrowLeft" });
      expect(musicTab.getAttribute("aria-selected")).toBe("true");
      expect(useMusicStore.getState().activeTab).toBe("music");
    });
  });
});
