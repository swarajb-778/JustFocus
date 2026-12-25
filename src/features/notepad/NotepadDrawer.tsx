"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Extension, type Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import CharacterCount from "@tiptap/extension-character-count";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Heading1,
  Heading2,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListChecks,
  ListOrdered,
  NotebookPen,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Trash2,
  Underline as UnderlineIcon,
  X,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import {
  NOTEPAD_FLUSH_EVENT,
  NOTEPAD_REPLACED_EVENT,
  clearNotepadContent,
  countWordsAndChars,
  loadNotepadContent,
  saveNotepadContent,
  type NotepadCounts,
} from "./notepadStorage";

const MAX_INDENT_LEVEL = 6;
const PERSIST_DEBOUNCE_MS = 250;

/**
 * Lightweight TipTap paragraph/heading indent extension so `Indent -` and `Indent +`
 * work both inside lists (via sink/lift) and on regular prose blocks.
 */
const BlockIndent = Extension.create({
  name: "blockIndent",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element: HTMLElement) => {
              const raw = element.getAttribute("data-indent");
              const parsed = raw ? Number.parseInt(raw, 10) : 0;
              return Number.isFinite(parsed)
                ? Math.max(0, Math.min(MAX_INDENT_LEVEL, parsed))
                : 0;
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const level = Number(attributes.indent ?? 0);
              if (!level || level <= 0) return {};
              return {
                "data-indent": String(level),
                style: `margin-inline-start: ${level * 1.5}rem`,
              };
            },
          },
        },
      },
    ];
  },
});

function adjustBlockIndent(editor: Editor, delta: 1 | -1): void {
  // First try native nested list / checklist indentation
  if (editor.isActive("taskItem")) {
    if (delta > 0 && editor.can().sinkListItem("taskItem")) {
      editor.chain().focus().sinkListItem("taskItem").run();
      return;
    }
    if (delta < 0 && editor.can().liftListItem("taskItem")) {
      editor.chain().focus().liftListItem("taskItem").run();
      return;
    }
  }

  if (editor.isActive("listItem")) {
    if (delta > 0 && editor.can().sinkListItem("listItem")) {
      editor.chain().focus().sinkListItem("listItem").run();
      return;
    }
    if (delta < 0 && editor.can().liftListItem("listItem")) {
      editor.chain().focus().liftListItem("listItem").run();
      return;
    }
  }

  // Otherwise adjust block indent attribute on selected paragraph/heading nodes
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let modified = false;

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === "paragraph" || node.type.name === "heading") {
      const current = Number(node.attrs.indent ?? 0);
      const next = Math.max(0, Math.min(MAX_INDENT_LEVEL, current + delta));
      if (next !== current) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
        modified = true;
      }
    }
  });

  if (modified) {
    view.dispatch(tr);
  }
  editor.commands.focus();
}

function readEditorCounts(editor: Editor | null): NotepadCounts {
  if (!editor) return { words: 0, chars: 0 };
  const ccStorage = (
    editor.storage as {
      characterCount?: { words?: () => number; characters?: () => number };
    }
  ).characterCount;

  if (
    ccStorage &&
    typeof ccStorage.words === "function" &&
    typeof ccStorage.characters === "function"
  ) {
    return {
      words: ccStorage.words(),
      chars: ccStorage.characters(),
    };
  }

  return countWordsAndChars(editor.getText());
}

export interface NotepadDrawerProps {
  className?: string;
}

interface ToolbarButtonProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => {
        // Preserve editor text selection when clicking toolbar buttons
        e.preventDefault();
      }}
      onClick={onClick}
      className={`flex size-[26px] items-center justify-center rounded-md transition-colors disabled:opacity-35 ${
        active
          ? "bg-[var(--jf-accent)]/30 text-white ring-1 ring-[var(--jf-accent)]/50"
          : "text-[var(--jf-fg-muted)] hover:bg-white/10 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

export function NotepadDrawer({ className = "" }: NotepadDrawerProps) {
  const setActiveDrawer = useAppStore((s) => s.setActiveDrawer);
  const [confirmClear, setConfirmClear] = useState(false);
  const [counts, setCounts] = useState<NotepadCounts>({ words: 0, chars: 0 });
  const [, setToolbarTick] = useState(0);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestHtmlRef = useRef<string | null>(null);

  const initialContent = useMemo(() => loadNotepadContent(), []);

  const schedulePersist = useCallback((html: string) => {
    latestHtmlRef.current = html;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      saveNotepadContent(html);
      debounceRef.current = null;
    }, PERSIST_DEBOUNCE_MS);
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        underline: false,
        heading: { levels: [1, 2] },
      }),
      Underline,
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      CharacterCount,
      Placeholder.configure({
        placeholder:
          "Brain dump your best ideas, meeting notes, or quick thoughts…",
      }),
      BlockIndent,
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        "aria-label": "Notepad editor",
        class:
          "jf-notepad-editor min-h-[210px] w-full px-3.5 py-3 text-[13px] leading-relaxed text-white focus:outline-none",
      },
    },
    onCreate: ({ editor: instance }) => {
      setCounts(readEditorCounts(instance));
    },
    onUpdate: ({ editor: instance }) => {
      const nextCounts = readEditorCounts(instance);
      setCounts(nextCounts);
      setToolbarTick((t) => t + 1);
      const html = instance.isEmpty ? "" : instance.getHTML();
      schedulePersist(html);
    },
    onSelectionUpdate: () => {
      setToolbarTick((t) => t + 1);
    },
  });

  // Flush any pending debounced save on unmount and when the page is hidden
  useEffect(() => {
    const flush = () => {
      if (!debounceRef.current) return;
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
      if (latestHtmlRef.current !== null) {
        saveNotepadContent(latestHtmlRef.current);
      }
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener(NOTEPAD_FLUSH_EVENT, flush);
    // Capture phase: save before the cloud sync's own listener reads the note.
    document.addEventListener("visibilitychange", flush, true);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener(NOTEPAD_FLUSH_EVENT, flush);
      document.removeEventListener("visibilitychange", flush, true);
      flush();
    };
  }, []);

  // Show the version that just arrived from another device
  useEffect(() => {
    if (!editor) return;
    const handleReplaced = () => {
      editor.commands.setContent(loadNotepadContent(), { emitUpdate: false });
      setCounts(readEditorCounts(editor));
    };
    window.addEventListener(NOTEPAD_REPLACED_EVENT, handleReplaced);
    return () =>
      window.removeEventListener(NOTEPAD_REPLACED_EVENT, handleReplaced);
  }, [editor]);

  const isEmpty = counts.chars === 0;

  const handleConfirmClear = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    latestHtmlRef.current = "";
    editor?.chain().focus().clearContent(true).run();
    clearNotepadContent();
    setCounts({ words: 0, chars: 0 });
    setConfirmClear(false);
  };

  const handleClearFormatting = () => {
    if (!editor) return;
    editor.chain().focus().unsetAllMarks().clearNodes().run();
    // Also reset custom paragraph indent on current selection
    const { state, view } = editor;
    const { from, to } = state.selection;
    const tr = state.tr;
    let changed = false;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (
        (node.type.name === "paragraph" || node.type.name === "heading") &&
        Number(node.attrs.indent ?? 0) > 0
      ) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: 0 });
        changed = true;
      }
    });
    if (changed) view.dispatch(tr);
  };

  const wordLabel = counts.words === 1 ? "word" : "words";
  const charLabel = counts.chars === 1 ? "char" : "chars";

  return (
    <section
      aria-label="Notepad"
      data-testid="notepad-drawer"
      className={`jf-glass-panel flex w-[min(92vw,464px)] flex-col overflow-hidden max-sm:max-h-[calc(100dvh-11rem)] max-sm:overflow-y-auto text-left ${className}`}
    >
      {/* Scoped TipTap Prose & Checklist Styling */}
      <style>{`
        .jf-notepad-editor p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          float: left;
          color: rgba(255, 255, 255, 0.38);
          pointer-events: none;
          height: 0;
        }
        .jf-notepad-editor h1 {
          font-size: 1.25rem;
          font-weight: 700;
          line-height: 1.3;
          margin: 0.45rem 0 0.25rem;
          color: #ffffff;
        }
        .jf-notepad-editor h2 {
          font-size: 1.05rem;
          font-weight: 600;
          line-height: 1.35;
          margin: 0.4rem 0 0.2rem;
          color: rgba(255, 255, 255, 0.94);
        }
        .jf-notepad-editor p {
          margin: 0.2rem 0;
        }
        .jf-notepad-editor blockquote {
          border-left: 3px solid #7432ff;
          padding-left: 0.75rem;
          margin: 0.4rem 0;
          color: rgba(255, 255, 255, 0.78);
          font-style: italic;
        }
        .jf-notepad-editor ul {
          list-style-type: disc;
          padding-left: 1.25rem;
          margin: 0.25rem 0;
        }
        .jf-notepad-editor ol {
          list-style-type: decimal;
          padding-left: 1.25rem;
          margin: 0.25rem 0;
        }
        .jf-notepad-editor ul[data-type="taskList"] {
          list-style: none;
          padding-left: 0.15rem;
        }
        .jf-notepad-editor ul[data-type="taskList"] li {
          display: flex;
          align-items: flex-start;
          gap: 0.5rem;
          margin: 0.25rem 0;
        }
        .jf-notepad-editor ul[data-type="taskList"] li > label {
          flex: 0 0 auto;
          margin-top: 0.2rem;
          user-select: none;
        }
        .jf-notepad-editor ul[data-type="taskList"] li > label input[type="checkbox"] {
          accent-color: #7432ff;
          width: 0.9rem;
          height: 0.9rem;
          cursor: pointer;
        }
        .jf-notepad-editor ul[data-type="taskList"] li > div {
          flex: 1 1 auto;
        }
        .jf-notepad-editor ul[data-type="taskList"] li[data-checked="true"] > div {
          text-decoration: line-through;
          color: rgba(255, 255, 255, 0.48);
        }
      `}</style>

      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-[var(--jf-border)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--jf-accent)]/20 text-[#a78bfa]">
            <NotebookPen className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold leading-tight text-white">
              Notepad
            </h2>
            <p
              data-testid="notepad-counts"
              className="mt-0.5 text-[11px] tabular-nums text-[var(--jf-fg-muted)]"
            >
              {counts.words} {wordLabel} · {counts.chars} {charLabel}
            </p>
          </div>
        </div>

        {/* Clear notepad trash action / inline confirm */}
        {confirmClear ? (
          <div
            role="group"
            aria-label="Confirm clear notepad"
            className="flex items-center gap-1.5"
          >
            <span className="text-[11px] text-[var(--jf-fg-muted)]">
              Clear note?
            </span>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="rounded-md bg-white/8 px-2 py-1 text-[11px] font-medium text-white hover:bg-white/15"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClear}
              className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-500"
            >
              Clear
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Clear notepad"
              title="Clear notepad"
              disabled={isEmpty}
              onClick={() => setConfirmClear(true)}
              className="flex size-8 items-center justify-center rounded-lg text-[var(--jf-fg-muted)] transition-colors hover:bg-white/10 hover:text-red-300 disabled:opacity-35"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Close notepad"
              title="Close"
              onClick={() => setActiveDrawer(null)}
              className="flex size-8 items-center justify-center rounded-lg text-[var(--jf-fg-muted)] transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Rich-Text Editor Card (matching 20-notepad-view.png) */}
      <div className="p-3">
        <div className="overflow-hidden rounded-xl border border-[var(--jf-border)] bg-white/[0.025]">
          {/* Formatting Toolbar */}
          <div
            role="toolbar"
            aria-label="Text formatting"
            className="flex flex-wrap items-center gap-0.5 border-b border-[var(--jf-border)] bg-white/[0.02] px-2 py-1.5"
          >
            <ToolbarButton
              label="Bold"
              active={Boolean(editor?.isActive("bold"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <Bold className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="Italic"
              active={Boolean(editor?.isActive("italic"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <Italic className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="Underline"
              active={Boolean(editor?.isActive("underline"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="Strike"
              active={Boolean(editor?.isActive("strike"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
            >
              <Strikethrough className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <span
              aria-hidden="true"
              className="mx-0.5 h-4 w-px bg-[var(--jf-border)]"
            />

            <ToolbarButton
              label="H1"
              active={Boolean(editor?.isActive("heading", { level: 1 }))}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 1 }).run()
              }
            >
              <Heading1 className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="H2"
              active={Boolean(editor?.isActive("heading", { level: 2 }))}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 2 }).run()
              }
            >
              <Heading2 className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="Blockquote"
              active={Boolean(editor?.isActive("blockquote"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            >
              <Quote className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <span
              aria-hidden="true"
              className="mx-0.5 h-4 w-px bg-[var(--jf-border)]"
            />

            <ToolbarButton
              label="Ordered List"
              active={Boolean(editor?.isActive("orderedList"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="Bullet List"
              active={Boolean(editor?.isActive("bulletList"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <List className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="Checklist"
              active={Boolean(editor?.isActive("taskList"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
            >
              <ListChecks className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <span
              aria-hidden="true"
              className="mx-0.5 h-4 w-px bg-[var(--jf-border)]"
            />

            <ToolbarButton
              label="Indent -"
              disabled={!editor}
              onClick={() => {
                if (editor) adjustBlockIndent(editor, -1);
              }}
            >
              <IndentDecrease className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton
              label="Indent +"
              disabled={!editor}
              onClick={() => {
                if (editor) adjustBlockIndent(editor, 1);
              }}
            >
              <IndentIncrease className="size-3.5" aria-hidden="true" />
            </ToolbarButton>

            <span
              aria-hidden="true"
              className="mx-0.5 h-4 w-px bg-[var(--jf-border)]"
            />

            <ToolbarButton
              label="Clear formatting"
              disabled={!editor}
              onClick={handleClearFormatting}
            >
              <RemoveFormatting className="size-3.5" aria-hidden="true" />
            </ToolbarButton>
          </div>

          {/* Scrollable Editor Surface */}
          <div className="jf-scroll max-h-[290px] overflow-y-auto">
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>
    </section>
  );
}
