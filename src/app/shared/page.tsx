"use client";
import { useState } from "react";
export default function Shared() {
  const [data, set] = useState<{
    from: string;
    to: string;
    summary: Record<string, number | null>;
  } | null>();
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1>School report</h1>
      <button
        className="border rounded p-2 print:hidden"
        onClick={async () => {
          try {
            set(
              await (
                await fetch("/api/shared", {
                  method: "POST",
                  body: location.hash.slice(1),
                  cache: "no-store",
                })
              ).json(),
            );
          } catch {
            set(null);
          }
        }}
      >
        View report
      </button>
      {data === null ? (
        <p role="alert">Link unavailable or request limit reached.</p>
      ) : (
        data && (
          <>
            <h2>
              {data.from} to {data.to} IST
            </h2>
            {Object.entries(data.summary).map(([k, v]) => (
              <p key={k}>
                {k} / {v ?? "No data"}
              </p>
            ))}
          </>
        )
      )}
    </main>
  );
}
