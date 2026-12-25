"use client";

import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";

const VIEWPORT_MARGIN_PX = 8;
const ANCHOR_GAP_PX = 6;

interface AnchoredPopoverProps {
  anchorRef?: RefObject<HTMLElement | null>;
  ref?: Ref<HTMLDivElement>;
  align?: "start" | "end";
  role: "dialog" | "menu";
  "aria-label": string;
  className?: string;
  children: ReactNode;
}

/**
 * Popover rendered in the browser's top layer, so a scrolling or clipped parent
 * can't cut it off. It flips above its anchor and stays inside the viewport.
 */
export function AnchoredPopover({
  anchorRef,
  ref,
  align = "start",
  className = "",
  children,
  ...a11yProps
}: AnchoredPopoverProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  useImperativeHandle(ref, () => popoverRef.current as HTMLDivElement);

  useLayoutEffect(() => {
    const popover = popoverRef.current;
    const anchor = anchorRef?.current;
    if (!popover || !anchor) return;
    popover.showPopover?.();

    const place = () => {
      const anchorBox = anchor.getBoundingClientRect();
      const { width, height } = popover.getBoundingClientRect();
      const below = anchorBox.bottom + ANCHOR_GAP_PX;
      const fitsBelow =
        below + height <= window.innerHeight - VIEWPORT_MARGIN_PX;
      const top = fitsBelow ? below : anchorBox.top - ANCHOR_GAP_PX - height;
      const left = align === "end" ? anchorBox.right - width : anchorBox.left;
      const keepInside = (value: number, size: number, viewport: number) =>
        Math.max(
          VIEWPORT_MARGIN_PX,
          Math.min(value, viewport - size - VIEWPORT_MARGIN_PX)
        );
      popover.style.top = `${keepInside(top, height, window.innerHeight)}px`;
      popover.style.left = `${keepInside(left, width, window.innerWidth)}px`;
    };

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef, align]);

  return (
    <div
      {...a11yProps}
      ref={popoverRef}
      popover="manual"
      onClick={(event) => event.stopPropagation()}
      style={{ position: "fixed", inset: "auto", margin: 0 }}
      className={className}
    >
      {children}
    </div>
  );
}
