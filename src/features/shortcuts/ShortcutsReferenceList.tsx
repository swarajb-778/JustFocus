"use client";

import { KEYBOARD_SHORTCUT_GROUPS } from "./shortcutsData";

export interface ShortcutsReferenceListProps {
  compact?: boolean;
  className?: string;
}

/**
 * Reusable grouped keyboard shortcut table rendered in both
 * `ShortcutsModal` (`?`) and `Settings → Support`.
 */
export function ShortcutsReferenceList({
  compact = false,
  className = "",
}: ShortcutsReferenceListProps) {
  return (
    <div
      data-testid="shortcuts-reference-list"
      className={`space-y-5 text-left ${className}`}
    >
      {KEYBOARD_SHORTCUT_GROUPS.map((group) => (
        <section key={group.id} aria-label={group.title}>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--jf-fg-subtle)]">
            {group.title}
          </h3>
          <ul
            className={`mt-2 divide-y divide-[var(--jf-border)] rounded-xl border border-[var(--jf-border)] bg-white/[0.02] ${
              compact ? "text-xs" : "text-sm"
            }`}
          >
            {group.items.map((item) => (
              <li
                key={item.id}
                className={`flex items-center justify-between gap-4 px-3.5 ${
                  compact ? "py-2" : "py-2.5"
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium text-white">{item.label}</div>
                  {!compact && (
                    <div className="text-[11px] text-[var(--jf-fg-muted)]">
                      {item.description}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {item.keys.map((keyLabel, idx) => (
                    <span
                      key={`${item.id}-${keyLabel}`}
                      className="inline-flex items-center gap-1"
                    >
                      {idx > 0 && (
                        <span className="text-[10px] text-[var(--jf-fg-subtle)]">
                          +
                        </span>
                      )}
                      <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-white/15 bg-white/[0.08] px-2 py-0.5 font-mono text-[11px] font-semibold text-white shadow-[inset_0_-1px_0_rgba(255,255,255,0.12)]">
                        {keyLabel}
                      </kbd>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
