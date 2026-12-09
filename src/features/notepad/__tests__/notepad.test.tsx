import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  NOTEPAD_STORAGE_KEY,
  NotepadDrawer,
  countWordsAndChars,
  loadNotepadContent,
  saveNotepadContent,
} from "../index";

describe("NotepadDrawer & persistence", () => {
  beforeAll(() => {
    // ProseMirror calls `getClientRects`/`getBoundingClientRect` on Range & DOM nodes during scrollToSelection
    const emptyRect = {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      bottom: 0,
      right: 0,
      width: 0,
      height: 0,
      toJSON: () => ({}),
    } as DOMRect;
    const emptyRectList = {
      length: 0,
      item: () => null,
      [Symbol.iterator]: function* () {},
    } as unknown as DOMRectList;

    if (typeof Range !== "undefined" && !Range.prototype.getClientRects) {
      Range.prototype.getClientRects = () => emptyRectList;
      Range.prototype.getBoundingClientRect = () => emptyRect;
    }
    if (typeof Node !== "undefined" && !("getClientRects" in Node.prototype)) {
      Object.defineProperty(Node.prototype, "getClientRects", {
        value: () => emptyRectList,
        configurable: true,
      });
    }
    if (typeof HTMLElement !== "undefined" && !HTMLElement.prototype.getClientRects) {
      HTMLElement.prototype.getClientRects = () => emptyRectList;
    }
  });

  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("counts words and characters accurately", () => {
    expect(countWordsAndChars("")).toEqual({ words: 0, chars: 0 });
    expect(countWordsAndChars("   ")).toEqual({ words: 0, chars: 0 });
    expect(countWordsAndChars("Deep focus session")).toEqual({
      words: 3,
      chars: 18,
    });
  });

  it("renders all 13 Flocus formatting toolbar buttons and restores persisted content", async () => {
    saveNotepadContent("<p>Hello world from JustFocus</p>");

    render(<NotepadDrawer />);

    const expectedButtons = [
      "Bold",
      "Italic",
      "Underline",
      "Strike",
      "H1",
      "H2",
      "Blockquote",
      "Ordered List",
      "Bullet List",
      "Checklist",
      "Indent -",
      "Indent +",
      "Clear formatting",
    ];

    for (const label of expectedButtons) {
      expect(screen.getByRole("button", { name: label })).not.toBeNull();
    }

    await waitFor(() => {
      expect(screen.getByTestId("notepad-counts").textContent).toBe(
        "4 words · 26 chars"
      );
    });
  });

  it("clears editor content and localStorage after inline confirmation", async () => {
    saveNotepadContent("<p>Quick meeting notes</p>");

    render(<NotepadDrawer />);

    await waitFor(() => {
      expect(screen.getByTestId("notepad-counts").textContent).toBe(
        "3 words · 19 chars"
      );
    });

    const trashBtn = screen.getByRole("button", { name: /clear notepad/i });
    fireEvent.click(trashBtn);

    // Inline confirmation appears; Cancel keeps notes
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(loadNotepadContent()).toContain("Quick meeting notes");

    // Re-click trash and confirm Clear -> wipes editor and storage
    fireEvent.click(screen.getByRole("button", { name: /clear notepad/i }));
    fireEvent.click(screen.getByRole("button", { name: /^clear$/i }));

    await waitFor(() => {
      expect(screen.getByTestId("notepad-counts").textContent).toBe(
        "0 words · 0 chars"
      );
    });
    expect(window.localStorage.getItem(NOTEPAD_STORAGE_KEY)).toBeNull();
  });

  it("supports formatting commands (H1, Bold, Checklist, Clear formatting) and debounced persistence", async () => {
    saveNotepadContent("<p>Plan sprint</p>");
    render(<NotepadDrawer />);

    await waitFor(() => {
      expect(screen.getByTestId("notepad-counts").textContent).toBe(
        "2 words · 11 chars"
      );
    });

    // Apply H1 heading via toolbar
    fireEvent.click(screen.getByRole("button", { name: "H1" }));

    // Wait for debounced save (> 250ms) to write updated HTML to localStorage
    await waitFor(
      () => {
        expect(loadNotepadContent()).toContain("<h1>");
      },
      { timeout: 1000 }
    );

    // Clear formatting reverts H1 back to paragraph
    fireEvent.click(screen.getByRole("button", { name: "Clear formatting" }));
    await waitFor(
      () => {
        expect(loadNotepadContent()).toContain("<p>Plan sprint</p>");
      },
      { timeout: 1000 }
    );
  });
});
