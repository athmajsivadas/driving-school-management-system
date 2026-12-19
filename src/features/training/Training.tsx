"use client";
import { numeric } from "../../lib/numeric";
import { Printer } from "lucide-react";
import { useState } from "react";
import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
} from "recharts";
import { skills, completion, type Mark, progress } from "./progress";
import { api } from "../students/client";
import {
  Field,
  primary,
  panel,
  useAction,
  useData,
  grid,
} from "../students/ui";
export type Progress = ReturnType<typeof progress>;
// Display practical progress and skill ratings from the learner's assessment history.
export function Report({ value: p, name }: { value: Progress; name: string }) {
  return (
    <section className={panel + " fg-report"}>
      <h3 className="hidden print:block">FirstGear · {name}</h3>
      <button
        className="float-right flex items-center gap-2 print:hidden"
        onClick={() => window.print()}
      >
        <Printer size={16} />
        Print / save PDF
      </button>
      <h2 className="text-2xl font-semibold">
        Driving progress · {p.percentage}%
      </h2>
      <progress
        className="w-full accent-orange-500"
        max={100}
        value={p.percentage}
      />
      <p>
        {p.completedLessons} practical · {p.theory} theory · {p.simulator}{" "}
        simulator
      </p>
      <p className="rounded-xl bg-slate-50 p-4">
        {p.latestFeedback || "No instructor feedback yet."}
      </p>
      {p.skills.length > 0 && (
        <>
          <ResponsiveContainer width="100%" height={280}>
            <RadarChart
              outerRadius="68%"
              data={skills.map((skill, i) => ({
                axis: i + 1,
                rating: p.skills.find((m) => m.skill === skill)?.rating ?? 0,
              }))}
            >
              <PolarGrid />
              <PolarAngleAxis dataKey="axis" />
              <PolarRadiusAxis domain={[0, 5]} tick={false} />
              <Radar
                dataKey="rating"
                stroke="#F97316"
                fill="#F97316"
                fillOpacity={0.3}
              />
            </RadarChart>
          </ResponsiveContainer>
          <ol className={grid}>
            {skills.map((skill, i) => (
              <li key={skill}>
                {i + 1}. {skill} ·{" "}
                {p.skills.find((m) => m.skill === skill)?.rating ?? "—"} / 5
              </li>
            ))}
          </ol>
        </>
      )}
      {p.trends.some((t) => t.ratings.length > 1) && (
        <div>
          <h3>Skill history · latest eight ratings</h3>
          {p.trends
            .filter((t) => t.ratings.length > 1)
            .map(({ skill, ratings }) => (
              <div
                key={skill}
                className="flex flex-wrap items-end justify-between gap-3 border-b py-3"
              >
                <span>
                  {skill} · {ratings[0]} → {ratings.at(-1)} / 5
                </span>
                <div className="flex h-14 items-end gap-1">
                  {ratings.slice(-8).map((n, i) => (
                    <span
                      key={i}
                      className="w-6 rounded-t bg-orange-300 text-center text-xs text-slate-950"
                      style={{ height: Math.max(16, n * 11) }}
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
      {p.recommendations.map((x) => (
        <p key={x} className="text-amber-800">
          {x}
        </p>
      ))}
    </section>
  );
}
// Request progress for a linked learner using the signed-in account's permissions.
export function LinkedProgress({ studentId }: { studentId: string }) {
  const { data, state } = useData<Progress & { name: string }>(
    "students/" + studentId + "/progress",
  );
  return data ? (
    <article>
      <h1 className="mb-4 text-2xl font-semibold">{data.name}</h1>
      <Report value={data} name={data.name} />
    </article>
  ) : (
    state
  );
}
// Collect attendance, teaching time and skill ratings for one lesson. A draft can be finished later.
export function Attendance({
  bookingId,
  minutes,
  onComplete,
  reportAbsence,
  completed = false,
  draft,
}: {
  bookingId: string;
  minutes: number;
  onComplete: () => void;
  completed?: boolean;
  reportAbsence?: (bookingId: string) => Promise<void>;
  draft?: { present: boolean; assessments?: Mark[] } | null;
}) {
  const [marks, set] = useState<Mark[]>(draft?.assessments ?? []),
    [present, attend] = useState(draft?.present ?? true);
  const { notice, busy, run } = useAction();
  const [requestKey] = useState(() => crypto.randomUUID());
  return (
    <form
      className={panel}
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        void run(async () => {
          if (completed) {
            if (!marks.length)
              throw Error("Rate at least one practised skill.");
            await api(
              "students/assessments",
              { bookingId, assessments: marks },
              requestKey,
            );
          } else if (present) {
            const payload = completion.parse({
              actualMinutes: Number(fields.get("minutes")),
              assessments: marks,
            });
            if (!reportAbsence)
              await api("students/assessment-drafts", {
                bookingId,
                present,
                ...payload,
              });
            else
              await api(
                "bookings/" + bookingId + "/complete",
                payload,
                requestKey,
              );
          } else if (reportAbsence) await reportAbsence(bookingId);
          else
            await api("students/assessment-drafts", {
              bookingId,
              present: false,
            });
          onComplete();
        });
      }}
    >
      <h2 className="text-2xl font-semibold">Lesson assessment</h2>
      {notice}
      {!completed && !reportAbsence && (
        <p>
          Private draft only. Final attendance, credits and teaching time are
          handled by the booking service.
        </p>
      )}
      {!completed && (
        <Field label={reportAbsence ? "Final attendance (absence uses a reserved lesson credit)" : "Attendance"}>
          <select
            value={present ? "Present" : "Absent"}
            onChange={(e) => attend(e.target.value === "Present")}
          >
            <option>Present</option>
            <option>Absent</option>
          </select>
        </Field>
      )}
      {(completed || present) && (
        <>
          {!completed && (
            <Field label="Actual teaching minutes">
              <input
                name="minutes"
                required
                {...numeric("integer",1,840)}
                defaultValue={minutes}
              />
            </Field>
          )}
          {skills.map((skill) => {
            const mark = marks.find((m) => m.skill === skill);
            return (
              <div key={skill} className={grid}>
                <Field label={skill}>
                  <select
                    value={mark?.rating ?? 0}
                    onChange={(e) => {
                      const rating = Number(e.target.value);
                      const rest = marks.filter((m) => m.skill !== skill);
                      set(
                        rating
                          ? [
                              ...rest,
                              { skill, rating, notes: mark?.notes ?? "" },
                            ]
                          : rest,
                      );
                    }}
                  >
                    <option value={0}>Not practised</option>
                    {[1, 2, 3, 4, 5].map((x) => (
                      <option key={x} value={x}>
                        {x} / 5
                      </option>
                    ))}
                  </select>
                </Field>
                {mark && (
                  <Field label="Feedback">
                    <input
                      maxLength={1500}
                      value={mark.notes}
                      onChange={(e) =>
                        set(
                          marks.map((m) =>
                            m === mark ? { ...m, notes: e.target.value } : m,
                          ),
                        )
                      }
                    />
                  </Field>
                )}
              </div>
            );
          })}
        </>
      )}
      <button className={primary} disabled={busy}>
        {completed
          ? "Publish assessment"
          : reportAbsence
            ? "Record attendance"
            : "Save assessment draft"}
      </button>
    </form>
  );
}
