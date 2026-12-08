import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/src/lib/utils";

export interface TeamHubSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  meta?: string;
  avatar?: string;
  initials?: string;
  flagEmoji?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  keywords?: string;
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

function getInitials(name: string): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return (parts[0] || "?").slice(0, 2).toUpperCase();
}

function highlightMatch(text: string, rawQuery: string): React.ReactNode {
  const q = rawQuery.trim();
  if (!q) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQ);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[#E4F2D3] text-[#0E4D41] rounded-[3px] px-0.5 font-semibold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function usePortalPosition(
  triggerRef: React.RefObject<HTMLElement | null>,
  menuRef: React.RefObject<HTMLDivElement | null>,
  isOpen: boolean,
  onClose: () => void,
  minMenuWidth = 220,
  estimatedHeight = 300
) {
  const [coords, setCoords] = React.useState<PopoverCoords>({
    top: 0,
    left: 0,
    width: minMenuWidth,
    maxHeight: estimatedHeight,
    openUp: false,
  });

  const updatePosition = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(rect.width, minMenuWidth), vw - 16);

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < Math.min(155, estimatedHeight) && spaceAbove > spaceBelow;
    const availableHeight = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(150, Math.min(estimatedHeight, availableHeight));

    const top = openUp ? undefined : rect.bottom + 6;
    const bottom = openUp ? Math.max(8, vh - rect.top + 6) : undefined;

    let left = rect.left;
    if (left + width > vw - 8) {
      left = Math.max(8, vw - width - 8);
    }
    if (left < 8) left = 8;

    setCoords({ top, bottom, left, width, maxHeight, openUp });
  }, [triggerRef, minMenuWidth, estimatedHeight]);

  React.useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onResize = () => updatePosition();
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      onClose();
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [isOpen, onClose, triggerRef, menuRef, updatePosition]);

  return coords;
}

function OptionVisual({ option }: { option: TeamHubSelectOption }) {
  if (option.avatar) {
    return (
      <img
        src={option.avatar}
        alt=""
        referrerPolicy="no-referrer"
        className="h-7 w-7 rounded-full object-cover shrink-0 border border-[#EBECEB] bg-[#F2F4F3]"
      />
    );
  }
  if (option.initials) {
    return (
      <span className="h-7 w-7 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-bold flex items-center justify-center shrink-0">
        {option.initials}
      </span>
    );
  }
  if (option.flagEmoji) {
    return (
      <span className="text-base leading-none shrink-0" aria-hidden="true">
        {option.flagEmoji}
      </span>
    );
  }
  if (option.icon) {
    return <span className="shrink-0 text-[#0E4D41]">{option.icon}</span>;
  }
  return null;
}

export interface TeamHubSelectProps {
  id?: string;
  value: string;
  options: TeamHubSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  error?: boolean;
  size?: "xs" | "sm" | "md" | "form";
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
  minMenuWidth?: number;
  estimatedMenuHeight?: number;
  renderTriggerValue?: (selected: TeamHubSelectOption | undefined) => React.ReactNode;
  headerNote?: React.ReactNode;
}

export function TeamHubSelect({
  id,
  value,
  options,
  onChange,
  placeholder = "Select an option",
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  error = false,
  size = "form",
  searchable = false,
  searchPlaceholder = "Search options...",
  emptyMessage = "No matching options found.",
  className,
  minMenuWidth = 220,
  estimatedMenuHeight = 300,
  renderTriggerValue,
  headerNote,
}: TeamHubSelectProps) {
  const reactId = React.useId();
  const listboxId = `th-select-listbox-${reactId}`;

  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(-1);

  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const optionRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const closeMenu = React.useCallback((restoreFocus = false) => {
    setIsOpen(false);
    setQuery("");
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const coords = usePortalPosition(
    triggerRef,
    menuRef,
    isOpen,
    () => closeMenu(false),
    minMenuWidth,
    estimatedMenuHeight
  );

  const selected = React.useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const q = query.trim().toLowerCase();
  const filteredOptions = React.useMemo(() => {
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle && o.subtitle.toLowerCase().includes(q)) ||
        (o.meta && o.meta.toLowerCase().includes(q)) ||
        (o.keywords && o.keywords.toLowerCase().includes(q))
    );
  }, [options, q]);

  React.useEffect(() => {
    if (!isOpen) return;
    const currentIdx = filteredOptions.findIndex((o) => o.value === value && !o.disabled);
    const firstEnabled = filteredOptions.findIndex((o) => !o.disabled);
    setActiveIndex(currentIdx >= 0 ? currentIdx : firstEnabled);

    if (searchable) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [isOpen, searchable]);

  // Reset active highlight when filter query changes
  React.useEffect(() => {
    if (!isOpen) return;
    const currentIdx = filteredOptions.findIndex((o) => o.value === value && !o.disabled);
    const firstEnabled = filteredOptions.findIndex((o) => !o.disabled);
    setActiveIndex(currentIdx >= 0 ? currentIdx : firstEnabled);
  }, [q, isOpen]);

  React.useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen]);

  const moveHighlight = (direction: 1 | -1) => {
    if (filteredOptions.length === 0) return;
    let next = activeIndex;
    for (let step = 0; step < filteredOptions.length; step++) {
      next = (next + direction + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const handleSelectOption = (opt: TeamHubSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    closeMenu(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveHighlight(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveHighlight(-1);
        break;
      case "Home":
        e.preventDefault();
        {
          const idx = filteredOptions.findIndex((o) => !o.disabled);
          if (idx >= 0) setActiveIndex(idx);
        }
        break;
      case "End":
        e.preventDefault();
        for (let i = filteredOptions.length - 1; i >= 0; i--) {
          if (!filteredOptions[i].disabled) {
            setActiveIndex(i);
            break;
          }
        }
        break;
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0 && filteredOptions[activeIndex]) {
          handleSelectOption(filteredOptions[activeIndex]);
        }
        break;
      case " ":
        // Allow typing space in search input
        if (searchable && document.activeElement === searchInputRef.current) return;
        e.preventDefault();
        if (activeIndex >= 0 && filteredOptions[activeIndex]) {
          handleSelectOption(filteredOptions[activeIndex]);
        }
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        break;
      case "Tab":
        closeMenu(false);
        break;
    }
  };

  const heightCls =
    size === "xs"
      ? "h-8 px-2.5 text-xs rounded-lg"
      : size === "sm"
        ? "h-9 px-3 text-xs rounded-[10px]"
        : size === "md"
          ? "h-10 px-3 text-[13px] rounded-[10px]"
          : "h-[44px] px-3.5 text-[14px] rounded-[10px]";

  const activeDescendantId =
    isOpen && activeIndex >= 0 && filteredOptions[activeIndex]
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={() => !disabled && setIsOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={cn(
          "w-full inline-flex items-center justify-between gap-2 border bg-white text-left transition-colors cursor-pointer select-none outline-none",
          heightCls,
          error
            ? "border-[#475569] bg-[#F7F9F8]"
            : isOpen
              ? "border-[#0E4D41] ring-2 ring-[#0E4D41]/12"
              : "border-[#DCE2E0] hover:border-[#0E4D41]/45 hover:bg-[#FAFBFB]",
          "focus-visible:border-[#0E4D41] focus-visible:ring-2 focus-visible:ring-[#0E4D41]/15",
          disabled && "opacity-60 cursor-not-allowed bg-[#F4F6F5] text-[#63716E]",
          className
        )}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {renderTriggerValue ? (
            renderTriggerValue(selected)
          ) : selected ? (
            <>
              {(selected.avatar || selected.initials || selected.flagEmoji || selected.icon) && (
                <span className="shrink-0 flex items-center">
                  {selected.avatar ? (
                    <img
                      src={selected.avatar}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-5 w-5 rounded-full object-cover border border-[#EBECEB]"
                    />
                  ) : selected.initials ? (
                    <span className="h-5 w-5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[9.5px] font-bold flex items-center justify-center">
                      {selected.initials}
                    </span>
                  ) : selected.flagEmoji ? (
                    <span className="text-sm leading-none">{selected.flagEmoji}</span>
                  ) : (
                    selected.icon
                  )}
                </span>
              )}
              <span className="truncate font-medium text-[#203430]">{selected.label}</span>
            </>
          ) : (
            <span className="truncate text-[#63716E] font-normal">{placeholder}</span>
          )}
        </span>

        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-[#63716E] transition-transform duration-150",
            isOpen && "rotate-180 text-[#0E4D41]"
          )}
        />
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            onKeyDown={handleKeyDown}
            style={{
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
            }}
            className={cn(
              "animate-popover-in fixed z-[1650] rounded-2xl bg-white border border-[#EBECEB] shadow-xl overflow-hidden",
              coords.openUp ? "origin-bottom" : "origin-top"
            )}
          >
            {searchable && (
              <div className="p-2 border-b border-[#EBECEB] bg-[#FAFBFB] space-y-1.5">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#63716E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="w-full h-9 pl-8 pr-7 rounded-[8px] bg-white border border-[#DCE2E0] text-xs text-[#203430] placeholder:text-[#63716E]/70 outline-none focus:border-[#0E4D41]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#63716E] hover:text-[#203430] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {headerNote && <div className="px-0.5">{headerNote}</div>}
              </div>
            )}

            {!searchable && headerNote && (
              <div className="px-3 py-2 border-b border-[#EBECEB] bg-[#FAFBFB]">{headerNote}</div>
            )}

            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel || placeholder}
              style={{ maxHeight: coords.maxHeight - (searchable ? 54 : 0) }}
              className="overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar"
            >
              {filteredOptions.length === 0 ? (
                <div className="py-6 px-3 text-center space-y-1.5">
                  <p className="text-xs font-medium text-[#63716E]">{emptyMessage}</p>
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      className="text-[11px] font-semibold text-[#0E4D41] hover:underline cursor-pointer"
                    >
                      Clear search
                    </button>
                  )}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      id={`${listboxId}-opt-${idx}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => !opt.disabled && setActiveIndex(idx)}
                      onClick={() => handleSelectOption(opt)}
                      className={cn(
                        "w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer outline-none",
                        isSelected
                          ? "bg-[#E4F2D3]/55 text-[#0E4D41]"
                          : isHighlighted
                            ? "bg-[#F4F6F5] text-[#203430]"
                            : "hover:bg-[#F7F9F8] text-[#203430]",
                        opt.disabled && "opacity-45 cursor-not-allowed"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <OptionVisual option={opt} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "text-[13px] truncate",
                                isSelected ? "font-semibold text-[#0E4D41]" : "font-medium text-[#203430]"
                              )}
                            >
                              {searchable && q ? highlightMatch(opt.label, query) : opt.label}
                            </span>
                          </div>
                          {opt.subtitle && (
                            <p className="text-[11px] text-[#63716E] truncate mt-0.5">
                              {searchable && q ? highlightMatch(opt.subtitle, query) : opt.subtitle}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {opt.meta && (
                          <span className="text-[11px] font-medium text-[#63716E] tabular-nums">
                            {opt.meta}
                          </span>
                        )}
                        {isSelected && (
                          <Check className="h-4 w-4 text-[#0E4D41] shrink-0 stroke-[2.25]" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export interface TeamHubComboboxProps {
  id?: string;
  value: string;
  suggestions: TeamHubSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  error?: boolean;
  emptySuggestionLabel?: string;
  className?: string;
}

export function TeamHubCombobox({
  id,
  value,
  suggestions,
  onChange,
  placeholder = "Type or choose a role",
  ariaLabel,
  error = false,
  emptySuggestionLabel = "Press Enter to use custom title",
  className,
}: TeamHubComboboxProps) {
  const reactId = React.useId();
  const listboxId = `th-combo-listbox-${reactId}`;

  const [isOpen, setIsOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const optionRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const closeMenu = React.useCallback(() => {
    setIsOpen(false);
    setActiveIndex(-1);
  }, []);

  const coords = usePortalPosition(containerRef, menuRef, isOpen, closeMenu, 260, 260);

  const q = value.trim().toLowerCase();
  const filteredSuggestions = React.useMemo(() => {
    if (!q) return suggestions;
    const matched = suggestions.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        (s.subtitle && s.subtitle.toLowerCase().includes(q))
    );
    return matched;
  }, [suggestions, q]);

  React.useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setIsOpen(true);
      setActiveIndex(0);
      return;
    }
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredSuggestions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredSuggestions.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredSuggestions.length > 0) {
        setActiveIndex((prev) =>
          prev <= 0 ? filteredSuggestions.length - 1 : prev - 1
        );
      }
    } else if (e.key === "Enter") {
      if (activeIndex >= 0 && filteredSuggestions[activeIndex]) {
        e.preventDefault();
        onChange(filteredSuggestions[activeIndex].value);
        closeMenu();
      } else {
        closeMenu();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeMenu();
    } else if (e.key === "Tab") {
      closeMenu();
    }
  };

  return (
    <>
      <div
        ref={containerRef}
        className={cn(
          "relative flex items-center h-[44px] rounded-[10px] border bg-white transition-colors",
          error
            ? "border-[#475569] bg-[#F7F9F8]"
            : isOpen
              ? "border-[#0E4D41] ring-2 ring-[#0E4D41]/12"
              : "border-[#DCE2E0] hover:border-[#0E4D41]/45",
          className
        )}
      >
        <input
          id={id}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          aria-activedescendant={
            isOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          aria-label={ariaLabel}
          value={value}
          onFocus={() => setIsOpen(true)}
          onBlur={(e) => {
            const next = e.relatedTarget as Node | null;
            if (
              next &&
              (containerRef.current?.contains(next) || menuRef.current?.contains(next))
            ) {
              return;
            }
            closeMenu();
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full h-full pl-3.5 pr-9 bg-transparent text-[14px] text-[#203430] placeholder:text-[#63716E]/75 outline-none"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle role suggestions"
          onClick={() => {
            setIsOpen((v) => !v);
            inputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#63716E] hover:text-[#203430] cursor-pointer"
        >
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform duration-150",
              isOpen && "rotate-180 text-[#0E4D41]"
            )}
          />
        </button>
      </div>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
            }}
            className={cn(
              "animate-popover-in fixed z-[1650] rounded-2xl bg-white border border-[#EBECEB] shadow-xl overflow-hidden",
              coords.openUp ? "origin-bottom" : "origin-top"
            )}
          >
            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel || "Suggested roles"}
              style={{ maxHeight: coords.maxHeight }}
              className="overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar"
            >
              {filteredSuggestions.length === 0 ? (
                <div className="py-4 px-3 text-center text-xs text-[#63716E]">
                  {value.trim()
                    ? `Custom role: "${value.trim()}" — ${emptySuggestionLabel}`
                    : "Type a custom job title."}
                </div>
              ) : (
                filteredSuggestions.map((opt, idx) => {
                  const isSelected =
                    opt.value.toLowerCase() === value.trim().toLowerCase();
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      id={`${listboxId}-opt-${idx}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onChange(opt.value);
                        closeMenu();
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={cn(
                        "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer",
                        isSelected
                          ? "bg-[#E4F2D3]/55 text-[#0E4D41]"
                          : isHighlighted
                            ? "bg-[#F4F6F5] text-[#203430]"
                            : "hover:bg-[#F7F9F8] text-[#203430]"
                      )}
                    >
                      <div className="min-w-0">
                        <p
                          className={cn(
                            "text-[13px] truncate",
                            isSelected ? "font-semibold text-[#0E4D41]" : "font-medium text-[#203430]"
                          )}
                        >
                          {q ? highlightMatch(opt.label, value) : opt.label}
                        </p>
                        {opt.subtitle && (
                          <p className="text-[11px] text-[#63716E] truncate">
                            {q ? highlightMatch(opt.subtitle, value) : opt.subtitle}
                          </p>
                        )}
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-[#0E4D41] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function buildPeopleOptions(
  employees: { id: string; name: string; role: string; dept: string; avatar?: string }[],
  includeNoneOption = true
): TeamHubSelectOption[] {
  const opts: TeamHubSelectOption[] = includeNoneOption
    ? [
        {
          value: "",
          label: "Unassigned (no direct manager)",
          subtitle: "Can be assigned later in Reporting Structure",
          initials: "—",
        },
      ]
    : [];

  employees.forEach((m) => {
    opts.push({
      value: m.id,
      label: m.name,
      subtitle: `${m.role} · ${m.dept}`,
      avatar: m.avatar,
      initials: m.avatar ? undefined : getInitials(m.name),
      keywords: `${m.name} ${m.role} ${m.dept} ${m.id}`,
    });
  });

  return opts;
}
