"use client";
import { useState } from "react";
import { field, panel, Submit, str, type Send } from "../finance/Controls";
import type { overview } from "../finance/overview";
type Admin = Extract<Awaited<ReturnType<typeof overview>>, { role: "admin" }>;
const local = (instant: string) =>
  new Date(Date.parse(instant) + 19800000).toISOString().slice(0, 16);
// Record who actually drove during a time interval so traffic fines can be investigated later.
export function DrivingLog({
  sessions,
  vehicleId,
  today,
  send,
  capacity,
}: {
  sessions: Admin["drivingSessions"];
  vehicleId: string;
  today: string;
  send: Send;
  capacity: Admin["metrics"]["usage"];
}) {
  const [id, setId] = useState("");
  const session = sessions.find((s) => s.id === id);
  return (
    <section className={panel}>
      <h2 className="text-xl font-semibold">Driving log</h2>
      <p>
        Record only a verified period behind the wheel. Each driver needs a
        linked profile. Times are in IST.
      </p>
      <label>
        Completed lesson
        <select
          className={field}
          value={id}
          onChange={(e) => setId(e.target.value)}
        >
          <option value="">Select a lesson</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {local(s.startsAt).replace("T", " ")} · {s.student} with{" "}
              {s.instructor}
            </option>
          ))}
        </select>
      </label>
      {session && (
        <Submit
          key={session.id}
          label="Record driving time"
          run={(f, k) =>
            send(
              "usage",
              {
                bookingId: session.id,
                driver: str(f, "driver"),
                startsAt: str(f, "start") + ":00+05:30",
                endsAt: str(f, "end") + ":00+05:30",
              },
              k,
            )
          }
        >
          <label>
            Actual driver
            <select required name="driver" className={field} defaultValue="">
              <option value="">Choose driver</option>
              <option disabled={!session.learnerLinked} value="learner">
                {session.student}
                {!session.learnerLinked && " (unlinked)"}
              </option>
              <option disabled={!session.instructorLinked} value="instructor">
                {session.instructor}
                {!session.instructorLinked && " (unlinked)"}
              </option>
            </select>
          </label>
          <p>
            Lesson window {local(session.startsAt).slice(11)} –{" "}
            {local(session.endsAt).slice(11)}
          </p>
          {["start", "end"].map((name) => (
            <label key={name}>
              Driving {name}
              <input
                type="datetime-local"
                className={field}
                name={name}
                required
                min={local(session.startsAt)}
                max={local(session.endsAt)}
              />
            </label>
          ))}
        </Submit>
      )}
      <details>
        <summary className="cursor-pointer py-3">
          Daily vehicle capacity
        </summary>
        <p>
          Enter available minutes for the day, excluding downtime. Saving the
          same date updates the existing value.
        </p>
        <Submit
          label="Save capacity"
          run={(f, k) =>
            send(
              "capacity",
              {
                vehicleId,
                date: str(f, "date"),
                availableMinutes: Number(f.get("minutes")),
              },
              k,
            )
          }
        >
          <label>
            Day
            <input
              className={field}
              name="date"
              type="date"
              defaultValue={today}
              required
            />
          </label>
          <label>
            Available minutes
            <input
              className={field}
              name="minutes"
              type="number"
              min={0}
              max={840}
              required
            />
          </label>
        </Submit>
        {capacity.map((c) => (
          <p key={c.date}>
            {c.date} · {c.usedMinutes} of {c.availableMinutes} minutes used
          </p>
        ))}
      </details>
    </section>
  );
}
