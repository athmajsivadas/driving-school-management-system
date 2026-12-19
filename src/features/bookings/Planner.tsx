"use client";
import { useState, useEffect } from "react";

import { CalendarDays, ArrowRight, Clock3, CarFront } from "lucide-react";
const day = (n: number) =>
  new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);
const pretty = (s: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...opts });
const time = (s: string) =>
  pretty(s, { hour: "2-digit", minute: "2-digit", hour12: false });
type Slot = {
  startsAt: string;
  endsAt: string;
  instructorId: string;
  vehicleId: string;
  vehicle: string;
  instructor: string;
};
type Lesson = {
  id: string;
  enrollment_id: string;
  name: string;
  instructor: string;
  registration: string;
  starts_at: string;
  ends_at: string;
};
type Schedule = {
  profile: { display_name: string; role: string };
  enrollments: {
    id: string;
    name: string;
    course: string;
    credits: number;
    duration_minutes: number;
  }[];
  lessons: Lesson[];
};
export default function Planner({ token }: { token: string }) {
  const [data, setData] = useState<Schedule>();
  const [date, setDate] = useState(day(1));
  const [id, select] = useState("");
  const [allSlots, setSlots] = useState<Slot[]>();
  const [preferred, prefer] = useState("");
  const slots = allSlots?.filter(s => !preferred || s.instructorId === preferred);
  const [choice, choose] = useState<Slot>();
  const [moving, move] = useState<Lesson>();
  const [message, tell] = useState("");
  const [busy, setBusy] = useState(false);
  const [rev, bump] = useState(0);
  const [start, pick] = useState("");
  const enrollment = data?.enrollments.find((e) => e.id === id);
  async function call(path: string, body?: object) {
    const r = await fetch("/api/" + path, {
      headers: {
        Authorization: "Bearer " + token,
        ...(body
          ? {
              "Idempotency-Key": crypto.randomUUID(),
              "Content-Type": "application/json",
            }
          : {}),
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    const json = await r.json();
    if (!r.ok) throw Error(json.error.message);
    return json.data;
  }
  useEffect(() => {
    let live = true;
    if (token)
      call("schedule")
        .then((d: Schedule) => {
          if (live) {
            setData(d);
            select((old) => old || d.enrollments[0]?.id || "");
          }
        })
        .catch((e) => tell(e.message));
    return () => {
      live = false;
    };
  }, [token, rev]);
  useEffect(() => {
    let live = true;
    choose(undefined);
    pick("");
    setSlots(undefined);
    if (id && date && token)
      call("availability?date=" + date + "&enrollmentId=" + id)
        .then((d) => {
          if (live) setSlots(d.slots);
        })
        .catch((e) => {
          if (live) tell(e.message);
        });
    return () => {
      live = false;
    };
  }, [date, id, token, rev, moving]);
  async function submit(cancel?: Lesson) {
    if (!cancel && !choice) return;
    const old = cancel ?? moving;
    if (
      old &&
      !confirm(
        (old.enrollment_id && Date.parse(old.starts_at) - Date.now() < 10800000
          ? "Late change. This consumes the original credit. "
          : "") + (cancel ? "Cancel lesson?" : "Move lesson?"),
      )
    )
      return;
    setBusy(true);
    try {
      await call(
        cancel
          ? "bookings/" + cancel.id + "/cancel"
          : moving
            ? "bookings/" + moving.id + "/move"
            : "bookings",
        cancel ? (cancel.enrollment_id ? {} : {kind:"trial"}) : { ...choice, enrollmentId: id },
      );
      tell(
        cancel
          ? "Lesson cancelled."
          : moving
            ? "Lesson moved."
            : "Lesson confirmed.",
      );
      move(undefined);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      bump((n) => n + 1);
      setBusy(false);
    }
  }
  const times = [...new Set(slots?.map((s) => s.startsAt))];
  return (
    <>
      <main>
        <small>FIRSTGEAR / PUNE</small>
        <h1>Lesson planner</h1>
        {message && (
          <aside role="status">
            {message} <button onClick={() => tell("")}>Dismiss</button>
          </aside>
        )}
        {!data ? (
          <p>Loading schedule…</p>
        ) : (
          <div className="columns">
            <section>
              <h2>
                <CalendarDays />
                {moving ? "Move lesson" : "Book a lesson"}
              </h2>
              {moving && (
                <button onClick={() => move(undefined)}>Stop moving</button>
              )}
              {!data.enrollments.length ? (
                <p>No active enrollments linked to this account.</p>
              ) : (
                <>
                  <label>
                    Learner and course
                    <select
                      disabled={!!moving}
                      value={id}
                      onChange={(e) => select(e.target.value)}
                    >
                      {data.enrollments.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name} · {e.course}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    {enrollment?.duration_minutes} minutes ·{" "}
                    {enrollment?.credits} credits available
                  </p>
                  <label>
                    Lesson date · IST
                    <input
                      type="date"
                      min={day(0)}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                  <div className="row">
                    <h3>Available times</h3>
                    <span>{times.length} slots</span>
                  </div>
                  <label>Preferred instructor
                    <select value={preferred} onChange={e=>{prefer(e.target.value); choose(undefined);}}>
                      <option value="">Any available instructor</option>
                      {preferred && !allSlots?.some(s=>s.instructorId===preferred) && <option value={preferred}>Preferred instructor unavailable</option>}
                      {[...new Map(allSlots?.map(s=>[s.instructorId,s.instructor])).entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}
                    </select>
                  </label>
                  {!slots ? (
                    <p>{date ? "Checking shifts…" : "Choose a date."}</p>
                  ) : !times.length ? (
                    <p>No slots available. Try a different date.</p>
                  ) : (
                    <div className="slots">
                      {times.map((t) => (
                        <button
                          aria-pressed={start === t}
                          key={t}
                          onClick={() => {
                            pick(t);
                            choose(slots.find((s) => s.startsAt === t));
                          }}
                        >
                          {time(t)}
                        </button>
                      ))}
                    </div>
                  )}
                  {choice && (
                    <label>
                      Instructor and vehicle
                      <select
                        value={slots?.indexOf(choice)}
                        onChange={(e) => choose(slots?.[+e.target.value])}
                      >
                        {slots?.map(
                          (s, i) =>
                            s.startsAt === start && (
                              <option key={i} value={i}>
                                {s.instructor} · {s.vehicle}
                              </option>
                            ),
                        )}
                      </select>
                    </label>
                  )}
                  <button
                    className="primary"
                    disabled={!choice || busy}
                    onClick={() => submit()}
                  >
                    {moving ? "Confirm move" : "Book lesson"}{" "}
                    {choice && time(choice.startsAt)} <ArrowRight size={18} />
                  </button>
                </>
              )}
            </section>
            <section>
              <div className="row">
                <h2>
                  <Clock3 />
                  Upcoming
                </h2>
                <b>{data.lessons.length}</b>
              </div>
              {!data.lessons.length && (
                <div className="empty">
                  <CarFront size={42} />
                  <h3>No lessons scheduled</h3>
                  <p>Confirmed lessons will appear here.</p>
                </div>
              )}
              {data.lessons.map((l) => (
                <article key={l.id}>
                  <small>
                    {pretty(l.starts_at, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · {time(l.starts_at)} – {time(l.ends_at)}
                  </small>
                  <h3>{l.name}</h3>
                  <p>
                    {l.instructor} · {l.registration}
                  </p>
                  {!l.enrollment_id ? (
                    <div className="actions">
                      <p>Trial lesson</p>
                      {["admin","staff"].includes(data.profile.role) &&
                        <button disabled={busy} onClick={() => submit(l)}>Cancel trial</button>}
                    </div>
                  ) : (
                    <div className="actions">
                      <button
                        disabled={busy}
                        onClick={() => {
                          move(l);
                          select(l.enrollment_id);
                          window.scrollTo(0, 0);
                        }}
                      >
                        Move
                      </button>
                      <button disabled={busy} onClick={() => submit(l)}>
                        Cancel
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </section>
          </div>
        )}
      </main>
    </>
  );
}
