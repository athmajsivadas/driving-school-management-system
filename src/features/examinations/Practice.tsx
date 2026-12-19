"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { Timer } from "lucide-react";
import { api, local, type Attempt } from "../students/client";
import { primary, panel, useData } from "../students/ui";
type Item = { id: string; prompt: string; topic: string; choices: string[] };
type Quiz = { id: string; items: Item[]; deadline: string };
type Result = Attempt & {
  review: (Item & { choice: number | null; correctChoice: number })[];
};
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
                const q = await api<Quiz>("examinations/start", { studentId });
                start(q);
                set({});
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
                      onChange={() => set({ ...answers, [q.id]: j })}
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
          {result.review.map((q) => (
            <article className="border-b py-3" key={q.id}>
              <p>{q.prompt}</p>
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
            %)
          </p>
        ))
      )}
    </section>
  );
}
