"use client";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import { api } from "./client";
export const panel =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-slate-900";
export const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 font-semibold text-slate-900 hover:bg-orange-400 disabled:opacity-50";
export const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 font-medium hover:bg-slate-100";
export const grid = "grid gap-4 sm:grid-cols-2";
// Wrap a form control with its visible label.
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm font-medium text-slate-700 [&>*]:min-h-11 [&>*]:rounded-lg [&>*]:border [&>*]:border-slate-300 [&>*]:bg-white [&>*]:px-3 [&>*]:text-base">
      {label}
      {children}
    </label>
  );
}
// Share the saving state and feedback message across forms that perform asynchronous work.
export function useAction() {
  const [busy, set] = useState(false),
    [error, fail] = useState(""),
    [message, notify] = useState("");
  // A ref changes immediately, preventing a fast second click before React redraws the disabled button.
  const lock = useRef(false);
  async function run(fn: () => Promise<void>, success = "Saved") {
    if (lock.current) return;
    lock.current = true;
    set(true);
    fail("");
    notify("");
    try {
      await fn();
      notify(success);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Please retry.");
    } finally {
      set(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => notify(""), 3500);
    return () => clearTimeout(timer);
  }, [message]);
  return {
    busy,
    run,
    notice: error ? (
      <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
        {error}
      </p>
    ) : message ? (
      <p
        role="status"
        className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-5 py-3 text-white"
      >
        {message}
      </p>
    ) : null,
  };
}
// Fetch data for the current screen and expose a reload function for use after edits.
export function useData<T>(path: string) {
  const [entry, save] = useState<{ path: string; data?: T; error?: string }>(),
    [version, refresh] = useState(0);
  const reload = useCallback(() => refresh((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    api<T>(path)
      .then((data) => {
        if (live) save({ path, data });
      })
      .catch((e) => {
        if (live) save({ path, error: e.message });
      });
    return () => {
      live = false;
    };
  }, [path, version]);
  // While the next profile loads, hide records belonging to the previous URL.
  const current = entry?.path === path ? entry : undefined;
  return {
    data: current?.data,
    reload,
    state: current?.error ? (
      <div role="alert" className={panel}>
        {current.error}{" "}
        <button className={button} onClick={reload}>
          Retry
        </button>
      </div>
    ) : (
      <div
        role="status"
        className="h-40 animate-pulse rounded-xl bg-slate-100 p-6"
      >
        Loading…
      </div>
    ),
  };
}
