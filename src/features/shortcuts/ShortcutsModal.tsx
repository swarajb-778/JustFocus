"use client";

import { useEffect, useId, useRef } from "react";
import { Keyboard, X } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { ShortcutsReferenceList } from "./ShortcutsReferenceList";

export interface ShortcutsModalProps {
  open?: boolean;
  onClose?: () => void;
}

/**
 * Native `<dialog closedby="any">` keyboard shortcuts reference modal
 * triggered via `?` or `Settings → Support`.
 */
export function ShortcutsModal({ open: openProp, onClose }: ShortcutsModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const storeOpen = useAppStore((s) => s.shortcutsModalOpen);
  const setShortcutsModalOpen = useAppStore((s) => s.setShortcutsModalOpen);

  const isOpen = openProp !== undefined ? openProp : storeOpen;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) {
          dialog.showModal();
        }
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [isOpen]);

  const dismiss = () => {
    if (onClose) {
      onClose();
    } else {
      setShortcutsModalOpen(false);
    }
  };

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    if (isOpen) {
      dismiss();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={handleClose}
      data-testid="shortcuts-modal"
      className="m-auto w-[min(94vw,540px)] overflow-hidden p-0 text-left"
    >
      <div className="flex max-h-[86dvh] flex-col">
        <header className="flex items-center justify-between border-b border-[var(--jf-border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-8 items-center justify-center rounded-xl bg-[#7432ff]/20 text-[#c4b5fd]">
              <Keyboard className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h1
                id={titleId}
                className="text-base font-bold tracking-tight text-white"
              >
                Keyboard Shortcuts
              </h1>
              <p className="text-xs text-[var(--jf-fg-muted)]">
                Navigate modes, timer, and tools without touching the mouse.
              </p>
            </div>
          </div>

          <button
            type="button"
            autoFocus
            aria-label="Close Keyboard Shortcuts"
            onClick={dismiss}
            className="rounded-lg p-1.5 text-[var(--jf-fg-muted)] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="jf-scroll overflow-y-auto px-6 py-5">
          <ShortcutsReferenceList />
        </div>

        <footer className="flex items-center justify-between border-t border-[var(--jf-border)] bg-white/[0.02] px-6 py-3 text-[11px] text-[var(--jf-fg-subtle)]">
          <span>Shortcuts automatically pause while typing in inputs.</span>
          <span>
            Press{" "}
            <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-white">
              ?
            </kbd>{" "}
            anytime
          </span>
        </footer>
      </div>
    </dialog>
  );
}
