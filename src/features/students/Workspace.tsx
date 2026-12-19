"use client";
import "./workspace.css";
import { useInstructorFilter } from "../bookings/InstructorFilter";
import { useEffect, useState } from "react";
import { auth } from "../../lib/browser-auth";
import { Access } from "./Access";
import { Admissions } from "./Admissions";
import { Dashboard } from "../student-dashboard/Dashboard";
import { LinkedProgress } from "../training/Training";
import { api, setBearer, local } from "./client";
import { useAction, useData, Field, primary, panel, button } from "./ui";
import { puneDate } from "../licence/dates";
type Slot = {
  preference?:string; womanInstructor?:boolean;
  startsAt: string;
  endsAt: string;
  instructorId: string;
  vehicleId: string;
  instructor: string;
  vehicle: string;
};
type Trial = {
  studentId: string;
  courseId: string;
  resolve: (s: Slot | null) => void;
};
// Show available choices for a trial or enrolled learner and pass the selected resources to the booking flow.
function Slots({
  id,
  close,
  trial,
}: {
  trial?: Trial;
  id: string;
  close: (saved: boolean) => void;
}) {
  const [date, set] = useState(puneDate(new Date()));
  const { data, state, reload } = useData<{ slots: Slot[]; reason?: "vehicle_checks" | "no_vehicle"; vehicleType?: string }>(
    "availability?" +
      (trial
        ? "kind=trial&studentId=" +
          trial.studentId +
          "&courseId=" +
          trial.courseId
        : "enrollmentId=" + id) +
      "&date=" +
      date,
  );
  const { run, busy, notice } = useAction();
  const { slots, filter,preference } = useInstructorFilter(data?.slots);
  return (
    <section className={panel}>
      <h2>{trial ? "Book trial" : "Book practical lesson"}</h2>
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
      {filter}
      {!slots ? (
        state
      ) : !slots.length ? (
        <div role="status" className="grid gap-3">
          {trial && data?.reason ? (
            <>
              <p>{data.reason === "vehicle_checks"
                ? `No available ${data.vehicleType} passes the vehicle checks for this date. Check insurance, document expiry, service dates, mileage and car dual controls.`
                : `No ${data.vehicleType} is marked available for this date.`}</p>
              <p>In Operations, open Directory and select Vehicles, or use Vehicles and paperwork at reception.</p>
              <a href="/operations" target="_blank" rel="noopener noreferrer" className={button}>Open Operations in a new tab</a>
            </>
          ) : (
            <p>{data?.slots.length ? "No times match this instructor. Choose another preference." : "No free times. Try another date or check instructor shifts."}</p>
          )}
          <button type="button" className={button} onClick={reload}>Refresh available times</button>
        </div>
      ) : (
        <div className="grid max-h-96 gap-2 overflow-auto sm:grid-cols-2">
          {slots.map((s) => (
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
                    if (trial) {
                      trial.resolve({...s,preference});
                      close(true);
                      return;
                    }
                    try {
                      await api("bookings", {
                        enrollmentId: id,
                        kind: "practical",
                        preference,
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
// Coordinate the learner screens and open the slot picker when someone requests a trial or lesson.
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
    [trial, setTrial] = useState<Trial>(),
    [booking, book] = useState(""),
    [version, refresh] = useState(0);
  useEffect(() => {
    if (demo || !auth) return;
    const { data } = auth.onAuthStateChange((_, session) => {
      setBearer(session?.access_token);
      show(!!session);
    });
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
          School dashboard
        </a>
        {demo && <span>Local demo · fictional data only</span>}
      </header>
      {!ready ? (
        <a className={primary} href="/">
          Sign in to FirstGear
        </a>
      ) : (
        <>
          {(booking || trial) && (
            <Slots
              trial={trial}
              id={booking}
              close={(saved) => {
                if (!saved) trial?.resolve(null);
                setTrial(undefined);
                book("");
                if (saved) refresh((n) => n + 1);
              }}
            />
          )}
          <div hidden={!!booking || !!trial}>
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
                  selectTrial={(studentId, courseId) =>
                    new Promise((resolve) =>
                      setTrial({ studentId, courseId, resolve }),
                    )
                  }
                />
              </Access>
            )}
          </div>
        </>
      )}
    </div>
  );
}
