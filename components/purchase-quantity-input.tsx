"use client";

import { useState } from "react";

type Props = { value: number; onValueChange: (quantity: number) => void };

// Keep unfinished decimals while editing and remove leading zeroes only
// from the integer part. The cart and its persisted drafts remain numeric.
export function normalizePurchaseQuantityEdit(text: string): string | null {
  if (!/^\d*(?:\.\d{0,3})?$/.test(text)) return null;
  return text.replace(/^0+(?=\d)/, "");
}

function numericQuantity(text: string): number {
  return text === "." || text === "" ? 0 : Number(text);
}

export function PurchaseQuantityInput({ value, onValueChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const display = draft !== null && numericQuantity(draft) === value
    ? draft
    : value === 0 ? "" : String(Number(value.toFixed(3)));

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label="Quantity"
      placeholder="0"
      value={display}
      onFocus={event => { event.currentTarget.select(); }}
      onBlur={() => setDraft(null)}
      onChange={event => {
        const next = normalizePurchaseQuantityEdit(event.currentTarget.value);
        if (next === null || !Number.isFinite(numericQuantity(next))) return;
        setDraft(next);
        onValueChange(numericQuantity(next));
      }}
      onKeyDown={event => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const next = Math.max(0.001, Math.round(value * 1000 + (event.key === "ArrowUp" ? 1 : -1)) / 1000);
        setDraft(null);
        onValueChange(next);
      }}
    />
  );
}
