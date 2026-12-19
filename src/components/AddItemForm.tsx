"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { addItemAction, suggestItemsAction } from "@/lib/offline/actions";
import { displayCategoryName, displayUnit } from "@/lib/presentation";
import ShoppingScanDialog from "./ShoppingScanDialog";
import type { ShoppingScanResult } from "@/lib/shopping-scan-types";
import { onlineAvailable, useOffline } from "@/lib/offline/client";

type Suggestion = {
  display_name: string;
  category_name: string;
  default_quantity: number | null;
  default_unit: string | null;
};

const DEBOUNCE_MS = 120;

export default function AddItemForm({
  recentItems,
}: {
  recentItems?: Suggestion[];
}) {
  const offline = useOffline();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const [isPending, startTransition] = useTransition();
  const [inputValue, setInputValue] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestionGenerationRef = useRef(0);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const scanButtonRef = useRef<HTMLButtonElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ShoppingScanResult | null>(null);

  const visibleItems = showSuggestions
    ? suggestions
    : showRecent
      ? (recentItems ?? [])
      : [];
  const isOpen = visibleItems.length > 0;

  const fetchSuggestions = useCallback((value: string) => {
    const trimmed = value.trim();
    if (trimmed.length < 1) {
      suggestionGenerationRef.current += 1;
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const generation = ++suggestionGenerationRef.current;
    suggestItemsAction(trimmed).then((result) => {
      if (generation !== suggestionGenerationRef.current) return;
      setSuggestions(result);
      setShowSuggestions(result.length > 0);
      setShowRecent(false);
    }).catch(() => {
      if (generation !== suggestionGenerationRef.current) return;
      setSuggestions([]);
      setShowSuggestions(false);
    });
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(
      () => fetchSuggestions(inputValue),
      DEBOUNCE_MS
    );
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [inputValue, fetchSuggestions]);

  function selectSuggestion(suggestion: Suggestion) {
    const formData = new FormData();
    formData.set("name", suggestion.display_name);
    if (suggestion.default_quantity != null) {
      formData.set("quantity", String(suggestion.default_quantity));
    }
    if (suggestion.default_unit) {
      formData.set("unit", suggestion.default_unit);
    }
    startTransition(async () => {
      try {
        const result = await addItemAction(formData);
        if (result.error) { setError(result.error); return; }
        formRef.current?.reset();
        setInputValue("");
        setSuggestions([]);
        setShowSuggestions(false);
        setShowRecent(false);
        setActiveIndex(-1);
        inputRef.current?.focus();
      } catch (error) {
        setError(error instanceof Error ? error.message : "This item could not be saved on this device. Check saved changes and connection.");
      }
    });
  }

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await addItemAction(formData);
        if (result.error) { setError(result.error); return; }
        formRef.current?.reset();
        setInputValue("");
        setSuggestions([]);
        setShowSuggestions(false);
        setShowRecent(false);
        setActiveIndex(-1);
      } catch (error) {
        setError(error instanceof Error ? error.message : "This item could not be saved on this device. Check saved changes and connection.");
      }
    });
  }

  async function scanImage(file: File) {
    if (!onlineAvailable()) { setError("AI scanning requires a connection."); return; }
    setError(null);
    setIsScanning(true);
    try {
      const formData = new FormData();
      formData.set("image", file);
      const response = await fetch("/api/scan-shopping-list", {
        method: "POST",
        body: formData,
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !isShoppingScanResult(data)) {
        const message = isErrorResponse(data)
          ? data.error
          : "Der Einkaufszettel konnte nicht gescannt werden. Bitte erneut versuchen.";
        setError(message);
        return;
      }
      setScanResult(data);
    } catch {
      setError("Der Einkaufszettel konnte nicht gescannt werden. Bitte erneut versuchen.");
    } finally {
      setIsScanning(false);
      if (scanInputRef.current) scanInputRef.current.value = "";
    }
  }

  function optionElements(): HTMLElement[] {
    const container = suggestionsRef.current;
    if (!container) return [];
    return Array.from(
      container.querySelectorAll<HTMLElement>('[role="option"]')
    );
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!isOpen) {
      if (event.key === "ArrowDown" && (recentItems?.length ?? 0) > 0) {
        event.preventDefault();
        setShowRecent(true);
        setShowSuggestions(false);
        setActiveIndex(-1);
      }
      return;
    }

    const opts = optionElements();
    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        const next = (activeIndex + 1) % visibleItems.length;
        setActiveIndex(next);
        opts[next]?.scrollIntoView({ block: "nearest" });
        break;
      }
      case "ArrowUp": {
        event.preventDefault();
        const next = activeIndex <= 0 ? visibleItems.length - 1 : activeIndex - 1;
        setActiveIndex(next);
        opts[next]?.scrollIntoView({ block: "nearest" });
        break;
      }
      case "Enter":
        if (activeIndex >= 0 && activeIndex < visibleItems.length) {
          event.preventDefault();
          selectSuggestion(visibleItems[activeIndex]!);
        }
        break;
      case "Escape":
        event.preventDefault();
        setShowSuggestions(false);
        setShowRecent(false);
        setActiveIndex(-1);
        break;
      case "Tab":
        setShowSuggestions(false);
        setShowRecent(false);
        setActiveIndex(-1);
        break;
    }
  }

  function onInputBlur(event: React.FocusEvent<HTMLInputElement>) {
    if (!suggestionsRef.current?.contains(event.relatedTarget as Node)) {
      setTimeout(() => {
        setShowSuggestions(false);
        setShowRecent(false);
        setActiveIndex(-1);
      }, 120);
    }
  }

  function onInputFocus() {
    if (inputValue.trim().length >= 1 && suggestions.length > 0) {
      setShowSuggestions(true);
      setShowRecent(false);
    } else if (
      inputValue.trim().length === 0 &&
      (recentItems?.length ?? 0) > 0
    ) {
      setShowRecent(true);
      setShowSuggestions(false);
    }
  }

  return (
    <div className="spl-add-form-wrap">
      <form
        ref={formRef}
        action={handleSubmit}
        className="spl-add-form"
        onSubmit={() => {
          setShowSuggestions(false);
          setShowRecent(false);
        }}
      >
        <div className="spl-add-input-wrap">
          <input
            ref={inputRef}
            name="name"
            placeholder="What do you need?"
            required
            maxLength={200}
            autoComplete="off"
            className="spl-input"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setActiveIndex(-1);
            }}
            onKeyDown={onInputKeyDown}
            onBlur={onInputBlur}
            onFocus={onInputFocus}
            role="combobox"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
            }
          />
          {(recentItems?.length ?? 0) > 0 && inputValue.trim().length === 0 && (
            <button
              type="button"
              className="spl-recent-btn"
              onClick={() => {
                setShowRecent(!showRecent);
                setShowSuggestions(false);
                setActiveIndex(-1);
              }}
              aria-label="Recently used items"
              title="Recently used"
              aria-expanded={showRecent}
              aria-haspopup="listbox"
              aria-controls={showRecent ? listboxId : undefined}
            >
              <i className="fa-solid fa-clock-rotate-left" aria-hidden="true" />
            </button>
          )}
        </div>

        <input
          ref={scanInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="spl-sr-only"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void scanImage(file);
          }}
        />
        <button
          ref={scanButtonRef}
          type="button"
          className="spl-icon-btn spl-scan-btn"
          disabled={isScanning || !offline.connected || offline.locked}
          onClick={() => scanInputRef.current?.click()}
          aria-label={isScanning ? "Einkaufszettel wird gescannt" : "Einkaufszettel scannen"}
          title="Einkaufszettel scannen"
        >
          <i className={`fa-solid ${isScanning ? "fa-spinner fa-spin" : "fa-camera"}`} aria-hidden="true" />
        </button>

        <button
          type="submit"
          className="spl-btn spl-btn-primary spl-btn-icon-only"
          disabled={isPending}
          aria-label="Add item"
          title="Add item"
        >
          <i className="fa-solid fa-plus" aria-hidden="true" />
        </button>
      </form>
      {!offline.connected && <span className="spl-row-sub">AI scanning requires a connection.</span>}
      {isScanning && <div className="spl-scan-status" role="status" aria-live="polite">Einkaufszettel wird gescannt …</div>}
      {error && <div className="spl-error" role="alert">{error}</div>}

      {isOpen && (
        <div
          ref={suggestionsRef}
          className="spl-suggestions"
          role="listbox"
          id={listboxId}
          aria-label={
            showSuggestions
              ? "Item suggestions"
              : "Recently used"
          }
        >
          {visibleItems.map((s, i) => {
            const qtyStr =
              s.default_quantity != null
                ? <>{s.default_quantity}{s.default_unit ? " " + displayUnit(s.default_unit) : <i className="fa-solid fa-x" aria-hidden="true" />}</>
                : "";
            return (
              <div
                key={`${s.display_name}-${i}`}
                id={`${listboxId}-${i}`}
                role="option"
                aria-selected={activeIndex === i}
                data-active={activeIndex === i}
                className="spl-suggestion-item"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectSuggestion(s)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectSuggestion(s);
                  }
                }}
                tabIndex={-1}
              >
                <span className="spl-suggestion-name">
                  <span>{highlightMatch(s.display_name, inputValue || "")}</span>
                  {qtyStr && (
                    <span className="spl-suggestion-qty">{qtyStr}</span>
                  )}
                </span>
                <span className="spl-suggestion-cat">{displayCategoryName(s.category_name)}</span>
              </div>
            );
          })}
        </div>
      )}
      {scanResult && (
        <ShoppingScanDialog
          result={scanResult}
          onClose={() => {
            setScanResult(null);
            requestAnimationFrame(() => scanButtonRef.current?.focus());
          }}
        />
      )}
    </div>
  );
}

function isErrorResponse(value: unknown): value is { error: string } {
  return typeof value === "object" && value !== null && "error" in value &&
    typeof (value as { error: unknown }).error === "string";
}

function isShoppingScanResult(value: unknown): value is ShoppingScanResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Partial<ShoppingScanResult>;
  return Number.isInteger(result.total_detected_lines) &&
    Number.isInteger(result.successfully_parsed_count) &&
    Number.isInteger(result.unreadable_count) &&
    Array.isArray(result.items) &&
    result.items.every((item) => typeof item?.name === "string");
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const normalized = text.toLowerCase();
  const idx = normalized.indexOf(query.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <strong className="spl-highlight">{text.slice(idx, idx + query.length)}</strong>
      {text.slice(idx + query.length)}
    </>
  );
}
