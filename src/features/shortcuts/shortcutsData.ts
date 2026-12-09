export interface ShortcutEntry {
  id: string;
  keys: readonly string[];
  label: string;
  description: string;
  scope?: string;
}

export interface ShortcutGroup {
  id: string;
  title: string;
  items: readonly ShortcutEntry[];
}

export const KEYBOARD_SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    id: "timer",
    title: "Timer",
    items: [
      {
        id: "timer-toggle",
        keys: ["Space"],
        label: "Start or pause timer",
        description: "Works in Focus and Ambient modes",
      },
      {
        id: "timer-reset",
        keys: ["R"],
        label: "Reset timer",
        description: "Resets the current segment in Focus mode",
      },
      {
        id: "timer-skip",
        keys: ["S"],
        label: "Skip break",
        description: "Skips ahead during a short or long break",
      },
      {
        id: "pip-toggle",
        keys: ["P"],
        label: "Toggle Picture-in-Picture",
        description: "Pop out the mini floating timer window",
      },
    ],
  },
  {
    id: "navigation",
    title: "Dashboard Modes",
    items: [
      {
        id: "mode-home",
        keys: ["H"],
        label: "Home mode",
        description: "Clock, greeting, and daily quote",
      },
      {
        id: "mode-focus",
        keys: ["F"],
        label: "Focus mode",
        description: "Pomodoro timer, active task, and streak",
      },
      {
        id: "mode-ambient",
        keys: ["A"],
        label: "Ambient mode",
        description: "Full-bleed scene with compact mini timer",
      },
      {
        id: "clear-mode",
        keys: ["C"],
        label: "Toggle Clear mode",
        description: "Dims surrounding UI while focusing",
      },
    ],
  },
  {
    id: "panels",
    title: "Panels & Overlays",
    items: [
      {
        id: "drawer-tasks",
        keys: ["T"],
        label: "Toggle Tasks",
        description: "Open or close your focus priorities",
      },
      {
        id: "drawer-notepad",
        keys: ["N"],
        label: "Toggle Notepad",
        description: "Open or close your rich-text scratchpad",
      },
      {
        id: "drawer-sounds",
        keys: ["M"],
        label: "Toggle Sounds & Music",
        description: "Open or close soundscapes and playlists",
      },
      {
        id: "shortcuts-help",
        keys: ["?"],
        label: "Keyboard shortcuts",
        description: "Open this shortcuts reference modal",
      },
      {
        id: "close-overlay",
        keys: ["Esc"],
        label: "Close panel or dialog",
        description: "Dismiss active drawer, settings, or modal",
      },
    ],
  },
  {
    id: "tasks-editor",
    title: "Task Editor",
    items: [
      {
        id: "task-enter",
        keys: ["Enter"],
        label: "Add task below",
        description: "On an empty subtask, promotes it to a regular task",
      },
      {
        id: "task-nest",
        keys: ["Tab"],
        label: "Nest as subtask",
        description: "Indent the focused task under the one above it",
      },
      {
        id: "task-promote",
        keys: ["Shift", "Tab"],
        label: "Promote subtask",
        description: "Outdent a subtask back to top-level",
      },
    ],
  },
] as const;
