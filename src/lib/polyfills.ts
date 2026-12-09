"use client";

/**
 * Progressive-enhancement polyfills aligned with Modern Web Guidance.
 *
 * 1. Safari light-dismiss fallback for `<dialog closedby="any">`:
 *    Native `closedby` is supported in Chromium 134+ and Firefox 141+, but not yet
 *    in Safari. Feature-detected on `HTMLDialogElement.prototype`, never loaded
 *    unconditionally. Requires BOTH pointerdown and pointerup outside the dialog
 *    rect so text-selection drags ending on the backdrop never dismiss accidentally.
 */

const boundDialogs = new WeakSet<HTMLDialogElement>();

function isPointerOutsideDialog(
  event: PointerEvent,
  dialog: HTMLDialogElement
): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

/**
 * Attaches the Safari light-dismiss fallback to a single `<dialog closedby="any">`
 * element when native `closedBy` support is absent. Returns a cleanup callback.
 */
export function attachDialogClosedByFallback(
  dialog: HTMLDialogElement
): () => void {
  if (typeof window === "undefined") return () => {};
  if ("closedBy" in HTMLDialogElement.prototype) return () => {};
  if (dialog.getAttribute("closedby") !== "any") return () => {};
  if (boundDialogs.has(dialog)) return () => {};

  boundDialogs.add(dialog);
  let pressedOutside = false;

  const onPointerDown = (event: PointerEvent) => {
    if (!dialog.open) return;
    pressedOutside = isPointerOutsideDialog(event, dialog);
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!dialog.open) return;
    if (pressedOutside && isPointerOutsideDialog(event, dialog)) {
      dialog.close();
    }
    pressedOutside = false;
  };

  dialog.addEventListener("pointerdown", onPointerDown);
  dialog.addEventListener("pointerup", onPointerUp);

  return () => {
    dialog.removeEventListener("pointerdown", onPointerDown);
    dialog.removeEventListener("pointerup", onPointerUp);
    boundDialogs.delete(dialog);
  };
}

/**
 * Installs a lightweight MutationObserver-backed `dialog[closedby="any"]`
 * light-dismiss fallback for browsers without native `HTMLDialogElement.prototype.closedBy`.
 * Safe to invoke once from the root client shell; returns a teardown function.
 */
export function installDialogClosedByPolyfill(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }
  if ("closedBy" in HTMLDialogElement.prototype) {
    return () => {};
  }

  const cleanups = new Map<HTMLDialogElement, () => void>();

  const scan = (root: ParentNode) => {
    const dialogs = root.querySelectorAll<HTMLDialogElement>(
      'dialog[closedby="any"]'
    );
    for (const dialog of dialogs) {
      if (!cleanups.has(dialog)) {
        cleanups.set(dialog, attachDialogClosedByFallback(dialog));
      }
    }
  };

  scan(document);

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node instanceof HTMLDialogElement) {
          if (node.getAttribute("closedby") === "any" && !cleanups.has(node)) {
            cleanups.set(node, attachDialogClosedByFallback(node));
          }
        } else if (node instanceof Element) {
          scan(node);
        }
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  return () => {
    observer.disconnect();
    for (const cleanup of cleanups.values()) {
      cleanup();
    }
    cleanups.clear();
  };
}

/** Alias matching Wave 3 shell integration naming convention. */
export const installDialogLightDismissFallback = installDialogClosedByPolyfill;
