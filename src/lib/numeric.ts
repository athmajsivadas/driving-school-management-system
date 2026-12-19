import type { InputHTMLAttributes } from "react";
import { z } from "zod";

export const phone = z
  .string()
  .trim()
  .regex(
    /^\+?[0-9]+(?:[ -][0-9]+)*$/,
    "Use digits with optional spaces, hyphens or an initial +",
  )
  .transform((s) => s.replace(/[ -]/g, ""))
  .pipe(z.string().regex(/^\+?\d{10,15}$/, "Enter 10 to 15 digits"));
export type Kind = "phone" | "integer" | "money" | "litres";
const formats = {
  phone: /^\+?[0-9 -]*$/,
  integer: /^\d*$/,
  money: /^\d*(?:\.\d{0,2})?$/,
  litres: /^\d*(?:\.\d{0,3})?$/,
};
// Check whether the proposed text is allowed for this kind of numeric input.
export function accepts(kind: Kind, value: string) {
  return formats[kind].test(value);
}

// Reject the whole invalid insertion. Never turn a pasted "1e3" into "13".
// Provide reusable input rules for fields such as phone numbers, prices and distances.
export function numeric(
  kind: Kind,
  min = 0,
  max = 2147483647,
): InputHTMLAttributes<HTMLInputElement> {
  const decimal = kind === "money" || kind === "litres";
  const hint =
    kind === "phone"
      ? "Enter 10 to 15 digits, optionally with +, spaces or hyphens"
      : kind === "integer"
        ? "Enter whole numbers only"
        : kind === "money"
          ? "Use up to two decimal places"
          : "Use up to three decimal places";
  function valid(el: HTMLInputElement) {
    const v = el.value;
    if (!v) return "";
    if (kind === "phone") return phone.safeParse(v).success ? "" : hint;
    if (
      !accepts(kind, v) ||
      !/\d/.test(v) ||
      v.startsWith(".") ||
      v.endsWith(".")
    )
      return hint;
    return Number(v) < min || Number(v) > max
      ? "Enter a value from " + min + " to " + max
      : "";
  }
  function insert(el: HTMLInputElement, text: string) {
    return accepts(
      kind,
      el.value.slice(0, el.selectionStart ?? 0) +
        text +
        el.value.slice(el.selectionEnd ?? el.value.length),
    );
  }
  return {
    type: kind === "phone" ? "tel" : "text",
    inputMode: kind === "phone" ? "tel" : decimal ? "decimal" : "numeric",
    title: hint,
    pattern:
      kind === "phone"
        ? String.raw`\+?(?:[0-9][ \x2d]?){9,14}[0-9]`
        : kind === "integer"
          ? "[0-9]+"
          : kind === "money"
            ? "[0-9]+([.][0-9]{1,2})?"
            : "[0-9]+([.][0-9]{1,3})?",
    onKeyDown: (e) => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 &&
          !insert(e.currentTarget, e.key)) e.preventDefault();
    },
    onDrop: (e) => {
      if (!accepts(kind, e.dataTransfer.getData("text"))) e.preventDefault();
    },
    onBeforeInput: (e) => {
      const text = (e as unknown as { data?: string }).data;
      if (text && !insert(e.currentTarget, text)) e.preventDefault();
    },
    onPaste: (e) => {
      if (!insert(e.currentTarget, e.clipboardData.getData("text")))
        e.preventDefault();
    },
    onInput: (e) => {
      const el = e.currentTarget;
      el.setCustomValidity(valid(el));
    },
    onBlur: (e) => {
      const el = e.currentTarget;
      el.setCustomValidity(valid(el));
      if (el.value && !el.validity.valid) el.reportValidity();
    },
  };
}
