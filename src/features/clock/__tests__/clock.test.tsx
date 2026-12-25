import { beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { CLOCK_FONTS, fitClockText, getClockFont } from "@/data/fonts";
import { FLIP_CLOCK_THEMES } from "@/data/tallies";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  HomeClockHero,
  SettingsClockPanel,
  formatClockParts,
  selectGreetingTemplate,
} from "../index";

describe("Wave 2A — Clock Utilities, HomeClockHero & Inline Name Prompt", () => {
  beforeEach(() => {
    cleanup();
    useSettingsStore.getState().resetSettings();
  });

  it("formats 12h and 24h clocks accurately with and without seconds", () => {
    const afternoon = new Date(2026, 11, 9, 14, 24, 9);
    const midnight = new Date(2026, 11, 9, 0, 5, 3);

    expect(formatClockParts(afternoon, "12h", false)).toMatchObject({
      hours: "2",
      minutes: "24",
      period: "PM",
      formatted: "2:24",
    });
    expect(formatClockParts(afternoon, "12h", true).formatted).toBe("2:24:09");
    expect(formatClockParts(afternoon, "24h", false)).toMatchObject({
      hours: "14",
      minutes: "24",
      period: null,
      formatted: "14:24",
    });
    expect(formatClockParts(afternoon, "24h", true).formatted).toBe("14:24:09");

    expect(formatClockParts(midnight, "12h", false).formatted).toBe("12:05");
    expect(formatClockParts(midnight, "24h", false).formatted).toBe("00:05");
  });

  it("selects period-appropriate dynamic greetings vs generic greetings", () => {
    expect(selectGreetingTemplate(8, true, 0)).toContain("Good morning");
    expect(selectGreetingTemplate(14, true, 0)).toContain("Good afternoon");
    expect(selectGreetingTemplate(19, true, 0)).toContain("Good evening");
    expect(selectGreetingTemplate(23, true, 0)).toContain("midnight");
    expect(selectGreetingTemplate(8, false, 0)).toBe("Welcome back, {name}.");
  });

  it("renders HomeClockHero in 12h, 24h, seconds, Flip Clock, and hides greetings cleanly", () => {
    const fixedDate = new Date(2026, 11, 9, 14, 24, 9);
    const { rerender } = render(
      <HomeClockHero now={fixedDate} greetingIndex={0} />
    );

    expect(screen.getByTestId("home-clock-time").textContent).toBe("2:24");
    expect(screen.getByTestId("home-greeting").textContent).toContain(
      "Good afternoon,"
    );

    // Switch to 24h + showSeconds
    act(() => {
      useSettingsStore.getState().updateGroup("clock", {
        clockStyle: "24h",
        showSeconds: true,
        clockScale: 1.8,
      });
    });
    rerender(<HomeClockHero now={fixedDate} greetingIndex={0} />);
    expect(screen.getByTestId("home-clock-time").textContent).toBe("14:24:09");
    expect(
      screen.getByTestId("home-clock-time").getAttribute("data-clock-scale")
    ).toBe("1.8");

    // Hide greetings
    act(() => {
      useSettingsStore.getState().setSetting("clock", "showGreetings", false);
    });
    rerender(<HomeClockHero now={fixedDate} greetingIndex={0} />);
    expect(screen.queryByTestId("home-greeting")).toBeNull();

    // Enable Flip Clock mode with Sakura theme
    act(() => {
      useSettingsStore.getState().updateGroup("clock", {
        useFlip: true,
        flipClockTheme: "sakura",
      });
    });
    rerender(<HomeClockHero now={fixedDate} greetingIndex={0} />);
    const flip = screen.getByTestId("flip-clock-display");
    expect(flip.getAttribute("data-flip-theme")).toBe("sakura");
    expect(screen.getByTestId("flip-card-hours").textContent).toContain("14");
    expect(screen.getByTestId("flip-card-minutes").textContent).toContain("24");
    expect(screen.getByTestId("flip-card-seconds").textContent).toContain("09");
  });

  it("shows the time at once, without a placeholder", () => {
    // Effects don't run here, so this is the very first thing anybody sees
    expect(renderToString(<HomeClockHero />)).toMatch(/>\d{1,2}:\d{2}</);
  });

  it("limits the drawn clock by the width of its row", () => {
    render(<HomeClockHero now={new Date(2026, 11, 9, 14, 24, 9)} />);
    expect(screen.getByTestId("home-clock-time").getAttribute("style")).toContain("cqi");
  });

  it("never makes a clock wider than its row, whatever the font and size", () => {
    const shareOfRow = (text: string, id: string) =>
      Number(/^min\(9rem, ([\d.]+)cqi\)$/.exec(fitClockText("9rem", text, getClockFont(id)))?.[1]);

    for (const { id, digitWidth } of CLOCK_FONTS) {
      const sixDigits = shareOfRow("00:00:00", id) * 6 * digitWidth;
      expect(sixDigits).toBeGreaterThan(60);
      expect(sixDigits).toBeLessThan(92);
    }
    expect(shareOfRow("00:00:00", "Heavy Wide")).toBeLessThan(shareOfRow("00:00:00", "Serif"));
    expect(shareOfRow("00:00:00", "Serif")).toBeLessThan(shareOfRow("00:00", "Serif"));

    render(<HomeClockHero now={new Date(2026, 11, 9, 14, 24, 9)} />);
    for (const showSeconds of [true, false]) {
      for (const clockScale of [1, 1.35, 1.8] as const) {
        act(() =>
          useSettingsStore
            .getState()
            .updateGroup("clock", { useFlip: true, showSeconds, clockScale })
        );
        const flip = screen.getByTestId("flip-clock-display");
        const cards = flip.querySelectorAll('[data-testid^="flip-card-"]').length;
        const share = parseFloat(flip.style.getPropertyValue("--fit"));
        expect(cards * share).toBeGreaterThan(60);
        expect(cards * share).toBeLessThan(88); // the rest is for colons and gaps
      }
    }
  });

  it("runs the v2.6 Inline Name Prompt flow saving to extras.dashboardName on Enter & blur and cancelling on Escape", () => {
    const fixedDate = new Date(2026, 11, 9, 9, 10, 0);
    render(<HomeClockHero now={fixedDate} greetingIndex={0} />);

    // Initially dashboardName is null -> clickable "your name" button appears
    const promptBtn = screen.getByTestId("inline-name-prompt");
    expect(promptBtn.textContent).toBe("your name");

    // Click -> input appears; Escape cancels without saving
    fireEvent.click(promptBtn);
    const input = screen.getByTestId("inline-name-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Temporary" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(useSettingsStore.getState().settings.extras.dashboardName).toBeNull();
    expect(screen.getByTestId("inline-name-prompt")).toBeTruthy();

    // Click again -> type name + press Enter -> saves to extras.dashboardName
    fireEvent.click(screen.getByTestId("inline-name-prompt"));
    const input2 = screen.getByTestId("inline-name-input") as HTMLInputElement;
    fireEvent.change(input2, { target: { value: "  Swaraj  " } });
    fireEvent.keyDown(input2, { key: "Enter" });

    expect(useSettingsStore.getState().settings.extras.dashboardName).toBe(
      "Swaraj"
    );
    expect(screen.getByTestId("greeting-user-name").textContent).toBe("Swaraj");
    expect(screen.getByTestId("inline-name-saved").textContent).toContain(
      "Settings → Extras"
    );

    // Reset dashboardName and verify blur also commits
    act(() => {
      useSettingsStore.getState().setSetting("extras", "dashboardName", null);
    });
    fireEvent.click(screen.getByTestId("inline-name-prompt"));
    const input3 = screen.getByTestId("inline-name-input") as HTMLInputElement;
    fireEvent.change(input3, { target: { value: "Maya" } });
    fireEvent.blur(input3);
    expect(useSettingsStore.getState().settings.extras.dashboardName).toBe(
      "Maya"
    );
  });
});

describe("Wave 2A — SettingsClockPanel UI", () => {
  beforeEach(() => {
    cleanup();
    useSettingsStore.getState().resetSettings();
  });

  it("controls Clock Format, Size, Flip Clock + 9 Themes, Switches, and all 12 Clock Fonts", () => {
    render(<SettingsClockPanel />);

    // Clock Format cards
    fireEvent.click(screen.getByTestId("clock-format-24h"));
    expect(useSettingsStore.getState().settings.clock.clockStyle).toBe("24h");

    // Clock & Timer Size cards
    fireEvent.click(screen.getByTestId("clock-size-regular"));
    expect(useSettingsStore.getState().settings.clock.clockScale).toBe(1.35);
    fireEvent.click(screen.getByTestId("clock-size-huge"));
    expect(useSettingsStore.getState().settings.clock.clockScale).toBe(1.8);

    // Flip Clock themes hidden until useFlip is enabled
    expect(screen.queryByTestId("flip-clock-themes")).toBeNull();
    fireEvent.click(screen.getByLabelText(/Use flip clock/i));
    expect(useSettingsStore.getState().settings.clock.useFlip).toBe(true);
    expect(screen.getByTestId("flip-clock-themes")).toBeTruthy();

    // All 9 Flip Clock themes present
    for (const theme of FLIP_CLOCK_THEMES) {
      expect(screen.getByTestId(`flip-theme-${theme.id}`)).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId("flip-theme-matcha"));
    expect(useSettingsStore.getState().settings.clock.flipClockTheme).toBe(
      "matcha"
    );

    // Seconds & Greeting switches
    fireEvent.click(screen.getByLabelText(/Show clock seconds/i));
    expect(useSettingsStore.getState().settings.clock.showSeconds).toBe(true);
    fireEvent.click(screen.getByLabelText(/Show dynamic greetings/i));
    expect(
      useSettingsStore.getState().settings.clock.showDynamicGreetings
    ).toBe(false);
    fireEvent.click(screen.getByLabelText(/^Show greetings/i));
    expect(useSettingsStore.getState().settings.clock.showGreetings).toBe(false);

    // All 12 Clock Fonts rendered and selectable
    expect(CLOCK_FONTS).toHaveLength(12);
    for (const font of CLOCK_FONTS) {
      const btn = screen.getByTestId(`clock-font-${font.id}`);
      expect(btn.textContent).toContain("2:24");
      expect(btn.textContent).toContain(font.label);
    }
    fireEvent.click(screen.getByTestId("clock-font-Digital"));
    expect(useSettingsStore.getState().settings.clock.clockFont).toBe("Digital");
  });
});
