"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { Flashcards } from "./Flashcards";
import { Timer } from "lucide-react";
import { api, local, type Attempt } from "../students/client";
import { primary, panel, useData } from "../students/ui";
type Item = { id: string; prompt: string; topic: string; choices: string[] };
type Quiz = { id: string; items: Item[]; deadline: string };
type Result = Attempt & {
  review: (Item & { choice: number | null; correctChoice: number })[];
};
// Track the current attempt, selected answers and remaining time. The server grades the submitted answers.
export function Practice({
  studentId,
  staff,
}: {
  studentId: string;
  staff: boolean;
}) {
  const { data, state, reload } = useData<Attempt[]>(
    "students/" + studentId + "/attempts",
  );
  const [quiz, start] = useState<Quiz>(),
    [result, show] = useState<Result>(),
    [answers, set] = useState<Record<string, number>>({}),
    [left, tick] = useState(600),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [topic, choose] = useState("");
  const lock = useRef(false);
  const submit = useCallback(async () => {
    if (!quiz || lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    try {
      show(
        await api<Result>(
          "examinations/submit",
          { studentId, id: quiz.id, answers },
          quiz.id,
        ),
      );
      try {
        sessionStorage.removeItem("practice:" + quiz.id);
      } catch {}
      start(undefined);
      reload();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Retry submission");
    } finally {
      wait(false);
      lock.current = false;
    }
  }, [quiz, answers, studentId, reload]);
  useEffect(() => {
    if (!quiz || error) return;
    const timer = setInterval(() => {
      const seconds = Math.max(
        0,
        Math.ceil((Date.parse(quiz.deadline) - Date.now()) / 1000),
      );
      tick(seconds);
      if (seconds <= 2) void submit();
    }, 250);
    return () => clearInterval(timer);
  }, [quiz, submit, error]);
  return (
    <section className={panel}>
      <h2 className="text-2xl font-semibold">Theory practice</h2>
      <p>
        School readiness guidance only. These are original practice questions.
      </p>
      {!quiz && !staff && (
        <>
          <Flashcards />
          <label>
            Practice topic
            <select value={topic} onChange={(e) => choose(e.target.value)}>
              <option value="">Mixed practice</option>
              <option>Road signs</option>
              <option>Traffic awareness</option>
            </select>
          </label>
          <p>
            10 minutes. Resuming opens your current attempt, even if you change
            topics.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {!staff &&
        (!quiz ? (
          <button
            className={primary}
            disabled={busy}
            onClick={async () => {
              wait(true);
              fail("");
              try {
                const q = await api<Quiz>("examinations/start", {
                  studentId,
                  topic: topic || undefined,
                });
                start(q);
                try {
                  set(
                    JSON.parse(
                      sessionStorage.getItem("practice:" + q.id) ?? "{}",
                    ),
                  );
                } catch {
                  set({});
                }
                show(undefined);
                tick(
                  Math.max(
                    0,
                    Math.ceil((Date.parse(q.deadline) - Date.now()) / 1000),
                  ),
                );
              } catch (e) {
                fail(e instanceof Error ? e.message : "Try again");
              } finally {
                wait(false);
              }
            }}
          >
            Start or resume · 10 questions
          </button>
        ) : (
          <>
            <div className="sticky top-0 flex gap-2 rounded-xl bg-slate-900 p-4 text-white">
              <Timer />
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} ·{" "}
              {Object.keys(answers).length} answered
            </div>
            {quiz.items.map((q, i) => (
              <fieldset disabled={busy || !!error} key={q.id}>
                <legend className="font-semibold">
                  {i + 1}. {q.prompt}
                </legend>
                {q.choices.map((x, j) => (
                  <label key={x} className="flex min-h-11 items-center gap-3">
                    <input
                      type="radio"
                      name={q.id}
                      checked={answers[q.id] === j}
                      onChange={() => {
                        const next = { ...answers, [q.id]: j };
                        set(next);
                        try {
                          sessionStorage.setItem(
                            "practice:" + quiz.id,
                            JSON.stringify(next),
                          );
                        } catch {}
                      }}
                    />
                    {x}
                  </label>
                ))}
              </fieldset>
            ))}
            <button
              className={primary}
              disabled={busy}
              onClick={() => void submit()}
            >
              Submit answers
            </button>
          </>
        ))}
      {result && (
        <div>
          <h3 className="text-xl font-semibold">
            Score {result.score} / {result.total}
          </h3>
          <p>
            {result.ready
              ? "Ready for theory practice review"
              : "More practice recommended"}{" "}
            · School target {result.threshold}%
          </p>
          {["Road signs", "Traffic awareness"].map((t) => {
            const items = result.review.filter((x) => x.topic === t);
            const count = items.filter(
              (x) => x.choice === x.correctChoice,
            ).length;
            return items.length ? (
              <p key={t}>
                {t} · {count}/{items.length}{" "}
                {count < items.length && " · Review missed questions below"}
              </p>
            ) : null;
          })}
          {result.review.map((q) => (
            <article className="border-b py-3" key={q.id}>
              <h3>
                {q.choice === q.correctChoice
                  ? "Correct"
                  : q.choice === null
                    ? "Skipped"
                    : "Review"}{" "}
                · {q.prompt}
              </h3>
              <p>
                Your answer ·{" "}
                {q.choice === null ? "Skipped" : q.choices[q.choice]}
              </p>
              <p className="text-emerald-800">
                Correct · {q.choices[q.correctChoice]}
              </p>
            </article>
          ))}
        </div>
      )}
      {!data ? (
        state
      ) : !data.length ? (
        <p>No completed attempts yet.</p>
      ) : (
        data.map((a) => (
          <p key={a.id}>
            {local(a.submittedAt)} · {a.score}/{a.total} ·{" "}
            {a.ready ? "Ready" : "Keep practising"} (school target {a.threshold}
            %){" "}
            {!quiz && (
              <button
                disabled={busy}
                onClick={async () => {
                  wait(true);
                  fail("");
                  try {
                    show(
                      await api<Result>("examinations/review", {
                        studentId,
                        id: a.id,
                      }),
                    );
                  } catch {
                    fail("Could not retrieve this attempt.");
                  } finally {
                    wait(false);
                  }
                }}
              >
                Review answers
              </button>
            )}
          </p>
        ))
      )}
    </section>
  );
}
