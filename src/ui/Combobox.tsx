import clsx from "clsx";
import { LoaderCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { common } from "../copy/common";
import { useAnchored } from "./floating";
import { useLatest, useLingering } from "./hooks";
import { SearchBox } from "./SearchField";

interface ComboboxProps<T> {
  label: string;
  hideLabel?: boolean;
  placeholder?: string;
  /** Called as the user types. May be slow: late answers to old queries are dropped. */
  search: (query: string, signal: AbortSignal) => T[] | Promise<T[]>;
  getKey: (item: T) => string;
  /** Plain text of an item: what the input shows after choosing it. */
  getLabel: (item: T) => string;
  renderItem?: (item: T, active: boolean) => ReactNode;
  onSelect: (item: T) => void;
  /** Empties the input after choosing, for adding several things in a row. */
  clearOnSelect?: boolean;
  /** Also search with an empty input, to offer suggestions on focus. */
  suggest?: boolean;
  /** Enter with nothing highlighted. */
  onSubmit?: (query: string) => void;
  size?: "md" | "lg";
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}

type Results<T> =
  | { state: "idle" | "searching" | "failed" }
  | { state: "done"; items: T[]; query: string };

const DEBOUNCE_MS = 90;
/** As long as `.wl-pop` in src/index.css takes to leave. */
const LEAVE_MS = 160;

export function Combobox<T>({
  label,
  hideLabel = false,
  placeholder,
  search,
  getKey,
  getLabel,
  renderItem,
  onSelect,
  clearOnSelect = false,
  suggest = false,
  onSubmit,
  size = "md",
  inputRef,
  className,
}: ComboboxProps<T>) {
  const id = useId();
  const listId = `${id}-list`;
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const ownInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownInput;
  const searchRef = useLatest(search);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [results, setResults] = useState<Results<T>>({ state: "idle" });

  const items = results.state === "done" ? results.items : [];
  const wanted = open && (suggest || query.trim() !== "");
  const showPanel = wanted && results.state !== "idle";
  // What the list held stays in it while it leaves.
  const present = useLingering(showPanel, LEAVE_MS);
  const [held, setHeld] = useState(results);
  if (showPanel && held !== results) setHeld(results);
  const seen = present && held.state === "done" ? held.items : [];

  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      // Old results stay up while the next ones load, so the list does not blink on every key.
      setResults((now) => (now.state === "done" ? now : { state: "searching" }));
      try {
        const found = await searchRef.current(query.trim(), controller.signal);
        if (controller.signal.aborted) return;
        setResults({ state: "done", items: found, query: query.trim() });
        setActive(found.length && query.trim() ? 0 : -1);
      } catch {
        if (!controller.signal.aborted) setResults({ state: "failed" });
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, wanted, searchRef]);

  useEffect(() => {
    const el = panel.current;
    if (!showPanel || !el) return;
    el.showPopover();
    return () => {
      if (el.isConnected) el.hidePopover();
    };
  }, [showPanel]);
  useAnchored(box, panel, showPanel, "bottom-start", true);

  useEffect(() => {
    if (active >= 0)
      document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);

  const choose = (item: T) => {
    onSelect(item);
    setQuery(clearOnSelect ? "" : getLabel(item));
    setOpen(false);
    setActive(-1);
    setResults({ state: "idle" });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const last = items.length - 1;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (event.key === "ArrowDown") setActive((i) => (i >= last ? 0 : i + 1));
      else setActive((i) => (i <= 0 ? last : i - 1));
    } else if (event.key === "Enter") {
      const item = showPanel ? items[active] : undefined;
      if (item) {
        event.preventDefault();
        choose(item);
      } else if (onSubmit && query.trim()) {
        event.preventDefault();
        setOpen(false);
        onSubmit(query.trim());
      }
    } else if (event.key === "Escape" && open) {
      event.stopPropagation();
      event.preventDefault();
      setOpen(false);
    }
  };

  const said = (now: Results<T>) =>
    now.state === "done"
      ? now.items.length
        ? common.combobox.results(now.items.length)
        : common.combobox.empty(now.query)
      : now.state === "failed"
        ? common.combobox.failed
        : common.combobox.searching;

  return (
    <div className={clsx("min-w-0", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-2 block text-sm font-medium"}>
        {label}
      </label>
      <SearchBox
        ref={box}
        size={size}
        onClear={
          query
            ? () => {
                setQuery("");
                setResults({ state: "idle" });
                input.current?.focus();
              }
            : undefined
        }
      >
        {(look) => (
          <input
            ref={input}
            id={id}
            role="combobox"
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            aria-expanded={showPanel}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showPanel && active >= 0 ? `${id}-${active}` : undefined}
            placeholder={placeholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            className={look}
          />
        )}
      </SearchBox>
      <div
        ref={panel}
        popover="manual"
        style={{ visibility: "hidden" }}
        className="wl-pop pane fixed inset-auto m-0 overflow-y-auto overscroll-contain rounded-lg shadow-float"
        // Keeps focus in the input when the list is clicked or scrolled.
        onMouseDown={(event) => event.preventDefault()}
      >
        <div className="p-1.5">
          {present && seen.length === 0 && (
            <p className="flex items-center gap-2 px-3.5 py-2.5 text-base text-silt">
              {held.state === "searching" && (
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
              )}
              {said(held)}
            </p>
          )}
          <ul id={listId} role="listbox" aria-label={label}>
            {seen.map((item, index) => (
              <li
                key={getKey(item)}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                onPointerMove={() => active !== index && setActive(index)}
                onClick={() => showPanel && choose(item)}
                className={clsx(
                  "flex min-h-11 cursor-pointer flex-col justify-center rounded-md px-3.5 py-2 text-base",
                  index === active && "bg-water",
                )}
              >
                {renderItem ? renderItem(item, index === active) : getLabel(item)}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="sr-only" role="status">
        {showPanel ? said(results) : ""}
      </p>
    </div>
  );
}
