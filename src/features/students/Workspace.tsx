"use client";
import "./workspace.css";
import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Access } from "./Access";
import { Admissions } from "./Admissions";
import { Dashboard } from "../student-dashboard/Dashboard";
import { LinkedProgress } from "../training/Training";
import { api, setBearer, local } from "./client";
import { useAction, useData, Field, primary, panel, button } from "./ui";
import { puneDate } from "../licence/dates";
type Slot = {
  startsAt: string;
  endsAt: string;
  instructorId: string;
  vehicleId: string;
  instructor: string;
  vehicle: string;
};
function Slots({ id, close }: { id: string; close: (saved: boolean) => void }) {
  const [date, set] = useState(puneDate(new Date()));
  const { data, state, reload } = useData<{ slots: Slot[] }>(
    "availability?enrollmentId=" + id + "&date=" + date,
  );
  const { run, busy, notice } = useAction();
  return (
    <section className={panel}>
      <h2>Book practical lesson</h2>
      <Field label="Lesson date (IST)">
        <input
          type="date"
          min={puneDate(new Date())}
          value={date}
          onChange={(e) => {
            if (e.target.value) set(e.target.value);
          }}
        />
      </Field>
      <button className={button} onClick={() => close(false)} disabled={busy}>
        Back
      </button>
      {notice}
      {!data ? (
        state
      ) : !data.slots.length ? (
        <p>No available slots. Try another date.</p>
      ) : (
        <div className="grid max-h-96 gap-2 overflow-auto sm:grid-cols-2">
          {data.slots.map((s) => (
            <button
              className={button}
              disabled={busy}
              key={s.startsAt + s.vehicleId + s.instructorId}
              onClick={() => {
                if (
                  confirm(
                    "Book " + local(s.startsAt) + " with " + s.instructor + "?",
                  )
                )
                  void run(async () => {
                    try {
                      await api("bookings", {
                        enrollmentId: id,
                        kind: "practical",
                        startsAt: s.startsAt,
                        instructorId: s.instructorId,
                        vehicleId: s.vehicleId,
                      });
                      close(true);
                    } finally {
                      reload();
                    }
                  });
              }}
            >
              {local(s.startsAt)} –{" "}
              {new Date(s.endsAt).toLocaleTimeString("en-IN", {
                timeZone: "Asia/Kolkata",
                timeStyle: "short",
              })}{" "}
              · {s.instructor} · {s.vehicle}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
export function Workspace({
  demo,
  studentId,
  linked,
}: {
  demo: boolean;
  studentId?: string;
  linked?: boolean;
}) {
  const [ready, show] = useState(demo),
    [booking, book] = useState(""),
    [version, refresh] = useState(0);
  useEffect(() => {
    if (demo) return;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return;
    const { data } = createClient(url, key).auth.onAuthStateChange(
      (_, session) => {
        setBearer(session?.access_token);
        show(!!session);
      },
    );
    return () => {
      data.subscription.unsubscribe();
      setBearer(undefined);
    };
  }, [demo]);
  return (
    <div className="fg-students mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex-wrap rounded-xl">
        <strong>
          <a href="/students">FirstGear</a>
        </strong>
        <a className="underline" href="/">
          Lesson planner
        </a>
        {demo && <span>Local demo · fictional data only</span>}
      </header>
      {!ready ? (
        <a className={primary} href="/">
          Sign in through the planner
        </a>
      ) : (
        <>
          {booking && (
            <Slots
              id={booking}
              close={(saved) => {
                book("");
                if (saved) refresh((n) => n + 1);
              }}
            />
          )}
          <div hidden={!!booking}>
            {studentId ? (
              linked ? (
                <LinkedProgress studentId={studentId} />
              ) : (
                <Dashboard
                  key={version}
                  studentId={studentId}
                  staff={false}
                  book={book}
                />
              )
            ) : (
              <Access book={book} version={version}>
                <Admissions
                  version={version}
                  book={book}
                  selectTrial={async () => {
                    throw Error(
                      "Trial request saved. The planner currently accepts practical lessons only.",
                    );
                  }}
                />
              </Access>
            )}
          </div>
        </>
      )}
    </div>
  );
}
