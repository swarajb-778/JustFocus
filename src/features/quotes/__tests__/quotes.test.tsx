import { beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getQuotesByCategory } from "@/data/quotes";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  QuoteDisplay,
  SettingsQuotesPanel,
  useQuoteRotationStore,
} from "../index";

describe("Wave 2A — Quotes Display & SettingsQuotesPanel", () => {
  beforeEach(() => {
    cleanup();
    useSettingsStore.getState().resetSettings();
    useQuoteRotationStore.getState().reset();
    useAppStore.setState({ dashboardMode: "home" });
  });

  it("maintains separate Home vs Focus quote rotations and cycles on click", () => {
    render(
      <>
        <QuoteDisplay placement="home" />
        <QuoteDisplay placement="focus" />
      </>
    );

    const homeBtn = screen.getByTestId("quote-display-home");
    const focusBtn = screen.getByTestId("quote-display-focus");

    const initialHomeId = homeBtn.getAttribute("data-quote-id");
    const initialFocusId = focusBtn.getAttribute("data-quote-id");
    expect(initialHomeId).not.toBe(initialFocusId);

    // Clicking Home cycles Home without changing Focus
    fireEvent.click(homeBtn);
    expect(
      screen.getByTestId("quote-display-home").getAttribute("data-quote-id")
    ).not.toBe(initialHomeId);
    expect(
      screen.getByTestId("quote-display-focus").getAttribute("data-quote-id")
    ).toBe(initialFocusId);
  });

  it("filters quotes strictly by selected category across all categories", () => {
    const categories = [
      "Motivational",
      "Inspirational",
      "Self Care",
      "Gratitude",
    ] as const;

    const { rerender } = render(<QuoteDisplay placement="home" />);

    for (const category of categories) {
      act(() => {
        useSettingsStore.getState().setSetting("quotes", "tags", category);
      });
      rerender(<QuoteDisplay placement="home" />);

      const expectedIds = new Set(
        getQuotesByCategory(category).map((q) => q.id)
      );
      for (let i = 0; i < 4; i++) {
        const el = screen.getByTestId("quote-display-home");
        expect(el.getAttribute("data-quote-category")).toBe(category);
        expect(expectedIds.has(el.getAttribute("data-quote-id") ?? "")).toBe(
          true
        );
        fireEvent.click(el);
      }
    }
  });

  it("respects quoteShowHome, quoteShowFocus, Ambient mode, and font style", () => {
    const { rerender } = render(<QuoteDisplay />);

    // Home mode visible by default
    expect(screen.getByTestId("quote-display-home")).toBeTruthy();
    expect(
      screen.getByTestId("quote-display-home").getAttribute("data-quote-font")
    ).toBe("serif");

    // Disable Home quotes -> hidden
    act(() => {
      useSettingsStore.getState().setSetting("quotes", "quoteShowHome", false);
    });
    rerender(<QuoteDisplay />);
    expect(screen.queryByTestId("quote-display-home")).toBeNull();

    // Switch to Focus mode -> visible
    act(() => {
      useAppStore.setState({ dashboardMode: "focus" });
      useSettingsStore.getState().setSetting("quotes", "font", "sans");
    });
    rerender(<QuoteDisplay />);
    expect(
      screen.getByTestId("quote-display-focus").getAttribute("data-quote-font")
    ).toBe("sans");

    // Disable Focus quotes -> hidden
    act(() => {
      useSettingsStore.getState().setSetting("quotes", "quoteShowFocus", false);
    });
    rerender(<QuoteDisplay />);
    expect(screen.queryByTestId("quote-display-focus")).toBeNull();

    // Ambient mode -> hidden
    act(() => {
      useSettingsStore.getState().setSetting("quotes", "quoteShowFocus", true);
      useAppStore.setState({ dashboardMode: "ambient" });
    });
    rerender(<QuoteDisplay />);
    expect(screen.queryByTestId("quote-display-home")).toBeNull();
    expect(screen.queryByTestId("quote-display-focus")).toBeNull();
  });

  it("SettingsQuotesPanel updates category, font style, and visibility switches", () => {
    render(<SettingsQuotesPanel />);

    const select = screen.getByTestId(
      "quotes-category-select"
    ) as HTMLSelectElement;
    expect(select.value).toBe("All");

    fireEvent.change(select, { target: { value: "Gratitude" } });
    expect(useSettingsStore.getState().settings.quotes.tags).toBe("Gratitude");
    expect(screen.getByTestId("quotes-preview").textContent).toContain(
      "Gratitude preview"
    );

    fireEvent.click(screen.getByTestId("quotes-font-sans"));
    expect(useSettingsStore.getState().settings.quotes.font).toBe("sans");

    fireEvent.click(screen.getByLabelText(/Show quotes in Focus Mode/i));
    expect(useSettingsStore.getState().settings.quotes.quoteShowFocus).toBe(
      false
    );

    fireEvent.click(screen.getByLabelText(/Show quotes in Home/i));
    expect(useSettingsStore.getState().settings.quotes.quoteShowHome).toBe(
      false
    );
  });
});
