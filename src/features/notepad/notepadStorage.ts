export const NOTEPAD_STORAGE_KEY = "justfocus_notepad_v1";
/** Fired after the user edits the note on this device. */
export const NOTEPAD_CHANGED_EVENT = "justfocus:notepad-changed";
/** Asks an open editor to save keystrokes that are still being debounced. */
export const NOTEPAD_FLUSH_EVENT = "justfocus:notepad-flush";
/** Fired after the note was replaced by the version from another device. */
export const NOTEPAD_REPLACED_EVENT = "justfocus:notepad-replaced";

export interface NotepadPersistedData {
  html: string;
  updatedAt: number;
}

export interface NotepadCounts {
  words: number;
  chars: number;
}

/**
 * Pure word & character counter for plain text (used as initial/fallback count).
 */
export function countWordsAndChars(text: string): NotepadCounts {
  const normalized = text.replace(/\u200B/g, "");
  const chars = normalized.length;
  const trimmed = normalized.trim();
  if (!trimmed) {
    return { words: 0, chars: 0 };
  }
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  return { words, chars };
}

/**
 * Loads saved notepad HTML from `localStorage` (`justfocus_notepad_v1`).
 * Supports both structured JSON payloads and raw HTML strings gracefully.
 */
export function loadNotepadContent(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem(NOTEPAD_STORAGE_KEY);
    if (!raw) return "";
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw) as Partial<NotepadPersistedData>;
      if (typeof parsed.html === "string") {
        return parsed.html;
      }
    }
    return raw;
  } catch {
    return "";
  }
}

/**
 * Saves notepad HTML into `localStorage` (`justfocus_notepad_v1`).
 */
export function saveNotepadContent(html: string): void {
  writeNotepadContent(html);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(NOTEPAD_CHANGED_EVENT));
  }
}

export function flushPendingNote(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(NOTEPAD_FLUSH_EVENT));
  }
}

/** Stores a note that came from the cloud and refreshes an open editor. */
export function replaceNotepadContent(html: string): void {
  writeNotepadContent(html);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(NOTEPAD_REPLACED_EVENT));
  }
}

function writeNotepadContent(html: string): void {
  if (typeof window === "undefined") return;
  try {
    const payload: NotepadPersistedData = {
      html,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(NOTEPAD_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota/privacy storage errors
  }
}

/**
 * Clears saved notepad content from `localStorage`.
 */
export function clearNotepadContent(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(NOTEPAD_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(NOTEPAD_CHANGED_EVENT));
  } catch {
    // Ignore storage errors
  }
}
