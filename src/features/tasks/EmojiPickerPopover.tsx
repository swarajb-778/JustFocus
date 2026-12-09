"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Shuffle, X } from "lucide-react";
import { getRandomTaskEmoji } from "@/data/tallies";

interface EmojiEntry {
  emoji: string;
  keywords: string;
}

interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  items: readonly EmojiEntry[];
}

const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  {
    id: "focus",
    label: "Focus",
    icon: "🎯",
    items: [
      { emoji: "🎯", keywords: "target goal focus bullseye" },
      { emoji: "✨", keywords: "sparkles magic shine" },
      { emoji: "🔥", keywords: "fire hot streak energy" },
      { emoji: "⚡", keywords: "lightning bolt fast energy" },
      { emoji: "🚀", keywords: "rocket launch ship start" },
      { emoji: "💡", keywords: "idea bulb light think" },
      { emoji: "🧠", keywords: "brain mind deep work" },
      { emoji: "📌", keywords: "pin priority important" },
      { emoji: "🏁", keywords: "finish flag done goal" },
      { emoji: "🏆", keywords: "trophy win award" },
      { emoji: "⏱️", keywords: "timer stopwatch clock time" },
      { emoji: "🧭", keywords: "compass plan direction" },
      { emoji: "🔑", keywords: "key unlock solution" },
      { emoji: "🧩", keywords: "puzzle problem solve" },
      { emoji: "✅", keywords: "check done complete" },
      { emoji: "🌟", keywords: "star glow highlight" },
    ],
  },
  {
    id: "work",
    label: "Work & Study",
    icon: "📚",
    items: [
      { emoji: "📚", keywords: "books study read library" },
      { emoji: "📝", keywords: "note write memo draft" },
      { emoji: "💻", keywords: "laptop code computer dev" },
      { emoji: "📖", keywords: "book open read chapter" },
      { emoji: "✍️", keywords: "write essay pen journal" },
      { emoji: "🗂️", keywords: "folder organize files" },
      { emoji: "📊", keywords: "chart analytics data stats" },
      { emoji: "💼", keywords: "briefcase work job meeting" },
      { emoji: "🎓", keywords: "graduation school exam study" },
      { emoji: "📐", keywords: "math geometry ruler stem" },
      { emoji: "🧪", keywords: "science lab experiment" },
      { emoji: "🛠️", keywords: "tools build fix engineering" },
      { emoji: "🗓️", keywords: "calendar schedule plan date" },
      { emoji: "🔖", keywords: "bookmark save reference" },
      { emoji: "📧", keywords: "email inbox mail reply" },
      { emoji: "📞", keywords: "call phone sync meeting" },
    ],
  },
  {
    id: "creative",
    label: "Creative",
    icon: "🎨",
    items: [
      { emoji: "🎨", keywords: "art paint design draw" },
      { emoji: "🎧", keywords: "headphones music lofi listen" },
      { emoji: "🎹", keywords: "piano music compose" },
      { emoji: "🎸", keywords: "guitar music play" },
      { emoji: "🎵", keywords: "music note song audio" },
      { emoji: "📷", keywords: "camera photo shoot" },
      { emoji: "🎬", keywords: "video film edit movie" },
      { emoji: "🪡", keywords: "craft sew make" },
      { emoji: "🧵", keywords: "thread craft sew" },
      { emoji: "🖌️", keywords: "brush paint illustrate" },
      { emoji: "🎤", keywords: "mic podcast record voice" },
      { emoji: "🎭", keywords: "theater drama story" },
    ],
  },
  {
    id: "nature",
    label: "Nature",
    icon: "🌱",
    items: [
      { emoji: "🌱", keywords: "seedling grow sprout plant" },
      { emoji: "🌿", keywords: "herb leaf calm green" },
      { emoji: "🪴", keywords: "potted plant desk cozy" },
      { emoji: "🌸", keywords: "sakura blossom flower pink" },
      { emoji: "🌻", keywords: "sunflower bright summer" },
      { emoji: "🍀", keywords: "clover luck green" },
      { emoji: "☀️", keywords: "sun morning warm" },
      { emoji: "🌙", keywords: "moon night calm sleep" },
      { emoji: "⭐", keywords: "star night shine" },
      { emoji: "🌈", keywords: "rainbow color joy" },
      { emoji: "🌊", keywords: "ocean wave water flow" },
      { emoji: "🏔️", keywords: "mountain climb peak" },
      { emoji: "🦋", keywords: "butterfly nature" },
      { emoji: "🕊️", keywords: "dove peace calm" },
      { emoji: "🫧", keywords: "bubbles fresh light" },
      { emoji: "🌧️", keywords: "rain cozy weather" },
    ],
  },
  {
    id: "life",
    label: "Life & Health",
    icon: "☕",
    items: [
      { emoji: "☕", keywords: "coffee cafe morning drink" },
      { emoji: "🍵", keywords: "matcha tea calm cup" },
      { emoji: "🧘", keywords: "meditate yoga breathe mindfulness" },
      { emoji: "💪", keywords: "workout gym exercise strong" },
      { emoji: "🏃", keywords: "run jog cardio walk" },
      { emoji: "🥗", keywords: "salad healthy meal food" },
      { emoji: "🛒", keywords: "groceries shop errands" },
      { emoji: "🧹", keywords: "clean tidy house chores" },
      { emoji: "💧", keywords: "water hydrate drink" },
      { emoji: "🛌", keywords: "sleep rest bed" },
      { emoji: "✈️", keywords: "travel flight trip" },
      { emoji: "💳", keywords: "bills finance budget money" },
      { emoji: "🎁", keywords: "gift birthday present" },
      { emoji: "❤️", keywords: "heart love care" },
      { emoji: "🙌", keywords: "celebrate hands yay" },
      { emoji: "🥳", keywords: "party celebrate done" },
    ],
  },
];

export interface EmojiPickerPopoverProps {
  currentEmoji: string;
  onSelect: (emoji: string) => void;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLElement | null>;
}

export function EmojiPickerPopover({
  currentEmoji,
  onSelect,
  onClose,
  anchorRef,
}: EmojiPickerPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");

  useEffect(() => {
    containerRef.current?.scrollIntoView?.({ block: "nearest" });
    searchInputRef.current?.focus();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [onClose, anchorRef]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const categories =
      q.length > 0 || activeCategory === "all"
        ? EMOJI_CATEGORIES
        : EMOJI_CATEGORIES.filter((cat) => cat.id === activeCategory);

    return categories.flatMap((cat) =>
      cat.items.filter(
        (item) =>
          q.length === 0 ||
          item.keywords.includes(q) ||
          item.emoji.includes(q) ||
          cat.label.toLowerCase().includes(q)
      )
    );
  }, [query, activeCategory]);

  const handleRandom = () => {
    const next = getRandomTaskEmoji(currentEmoji);
    onSelect(next);
    onClose();
  };

  const handleRemove = () => {
    onSelect("");
    onClose();
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Choose task emoji"
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-full z-50 mt-1.5 w-[268px] overflow-hidden rounded-2xl border border-[var(--jf-border-hover)] bg-[#141426]/98 text-[var(--jf-fg)] shadow-[var(--jf-shadow-popover)] backdrop-blur-xl"
    >
      {/* Search bar */}
      <div className="border-b border-[var(--jf-border)] p-2">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--jf-fg-subtle)]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emojis…"
            aria-label="Search emojis"
            className="w-full rounded-lg border border-[var(--jf-border)] bg-white/5 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
          />
        </div>

        {/* Category pills */}
        <div
          role="tablist"
          aria-label="Emoji categories"
          className="mt-2 flex items-center gap-1 overflow-x-auto pb-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === "all"}
            onClick={() => setActiveCategory("all")}
            className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              activeCategory === "all"
                ? "bg-[var(--jf-accent)]/25 text-white"
                : "text-[var(--jf-fg-muted)] hover:bg-white/10 hover:text-white"
            }`}
          >
            All
          </button>
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              title={cat.label}
              aria-label={cat.label}
              aria-selected={activeCategory === cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`shrink-0 rounded-md px-2 py-1 text-xs transition-colors ${
                activeCategory === cat.id
                  ? "bg-[var(--jf-accent)]/25 text-white"
                  : "text-[var(--jf-fg-muted)] hover:bg-white/10"
              }`}
            >
              {cat.icon}
            </button>
          ))}
        </div>
      </div>

      {/* Emoji grid */}
      <div className="jf-scroll grid max-h-[176px] grid-cols-7 gap-1 overflow-y-auto p-2">
        {filteredItems.length === 0 ? (
          <p className="col-span-7 py-6 text-center text-xs text-[var(--jf-fg-subtle)]">
            No matching emojis
          </p>
        ) : (
          filteredItems.map((item) => {
            const isSelected = currentEmoji === item.emoji;
            return (
              <button
                key={`${item.emoji}-${item.keywords}`}
                type="button"
                aria-label={`Select ${item.emoji}`}
                aria-pressed={isSelected}
                onClick={() => {
                  onSelect(item.emoji);
                  onClose();
                }}
                className={`flex size-8 items-center justify-center rounded-lg text-base transition-transform hover:scale-110 hover:bg-white/12 ${
                  isSelected
                    ? "bg-[var(--jf-accent)]/30 ring-1 ring-[var(--jf-accent)]"
                    : ""
                }`}
              >
                {item.emoji}
              </button>
            );
          })
        )}
      </div>

      {/* v2.6 Redesigned Footer: Random + Remove */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--jf-border)] bg-white/[0.02] px-2.5 py-2">
        <button
          type="button"
          onClick={handleRandom}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/8 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/14"
        >
          <Shuffle className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
          <span>Random</span>
        </button>
        <button
          type="button"
          onClick={handleRemove}
          disabled={!currentEmoji}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[var(--jf-fg-muted)] transition-colors hover:bg-white/12 hover:text-white disabled:opacity-40"
        >
          <X className="size-3.5" aria-hidden="true" />
          <span>Remove</span>
        </button>
      </div>
    </div>
  );
}
