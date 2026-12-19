"use client";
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
export function Report({ value: p }: { value: Progress }) {
  return (
    <section className={panel}>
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
      {p.recommendations.map((x) => (
        <p key={x} className="text-amber-800">
          {x}
        </p>
      ))}
    </section>
  );
}
export function LinkedProgress({ studentId }: { studentId: string }) {
  const { data, state } = useData<Progress & { name: string }>(
    "students/" + studentId + "/progress",
  );
  return data ? (
    <article>
      <h1 className="mb-4 text-2xl font-semibold">{data.name}</h1>
      <Report value={data} />
    </article>
  ) : (
    state
  );
}
export function Attendance({
  bookingId,
  minutes,
  onComplete,
  reportAbsence,
}: {
  bookingId: string;
  minutes: number;
  onComplete: () => void;
  reportAbsence: (bookingId: string) => Promise<void>;
}) {
  const [marks, set] = useState<Mark[]>([]),
    [present, attend] = useState(true);
  const { notice, busy, run } = useAction();
  const [requestKey] = useState(() => crypto.randomUUID());
  return (
    <form
      className={panel}
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        void run(async () => {
          if (present) {
            const payload = completion.parse({
              actualMinutes: Number(fields.get("minutes")),
              assessments: marks,
            });
            await api(
              "bookings/" + bookingId + "/complete",
              payload,
              requestKey,
            );
          } else await reportAbsence(bookingId);
          onComplete();
        });
      }}
    >
      <h2 className="text-2xl font-semibold">Lesson assessment</h2>
      {notice}
      <Field label="Attendance">
        <select onChange={(e) => attend(e.target.value === "Present")}>
          <option>Present</option>
          <option>Absent</option>
        </select>
      </Field>
      {present && (
        <>
          <Field label="Actual teaching minutes">
            <input
              name="minutes"
              required
              type="number"
              min={1}
              defaultValue={minutes}
            />
          </Field>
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
        Record attendance
      </button>
    </form>
  );
}
