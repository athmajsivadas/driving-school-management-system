"use client";
import { bookingIntent } from "./retry";
import { useInstructorFilter } from "./InstructorFilter";
import { useState, useEffect } from "react";

import { CalendarDays, ArrowRight, Clock3, CarFront } from "lucide-react";
// Shift to Indian time before extracting the date. One day contains 86,400,000 milliseconds.
const day = (n: number) =>
  new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);
const pretty = (s: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...opts });
const time = (s: string) =>
  pretty(s, { hour: "2-digit", minute: "2-digit", hour12: false });
// A slot is one possible pairing of an instructor and vehicle for a start and end time.
type Slot = {
  womanInstructor?: boolean;
  startsAt: string;
  endsAt: string;
  instructorId: string;
  vehicleId: string;
  vehicle: string;
  instructor: string;
};
// A saved lesson has a booking ID, which is needed to move or cancel it.
type Lesson = {
  instructor_preference: "specific" | "woman" | "any";
  instructor_id: string;
  id: string;
  enrollment_id: string | null;
  name: string;
  instructor: string;
  registration: string;
  starts_at: string;
  ends_at: string;
};
type Schedule = {
  watches?: { enrollmentId: string; startsAt: string; preference: string }[];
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
// The planner combines saved lessons with a temporary selection. Only a successful API call reserves it.
export default function Planner({ token }: { token: string }) {
  // useState gives us the current schedule and a setter that tells React to redraw after a change.
  const [data, setData] = useState<Schedule>();
  const [date, setDate] = useState(day(1));
  const [id, select] = useState("");
  const [available, setSlots] = useState<Slot[]>();
  const [choice, choose] = useState<Slot>();
  const [moving, move] = useState<Lesson>();
  const [message, tell] = useState("");
  const [busy, setBusy] = useState(false);
  // Changing this counter tells the effects below to reload after a booking action.
  const [rev, bump] = useState(0);
  const [wanted, want] = useState("07:00");
  const [missed, miss] = useState("");
  const [start, pick] = useState("");
  // The dropdown stores an ID. Find the matching record to display the course and remaining credits.
  const enrollment = data?.enrollments.find((e) => e.id === id);
  const [intent] = useState(bookingIntent);
  // All planner requests go through the app API so the server can check the learner and the selected resources.
  async function call(path: string, body?: object) {
    // Only writes need a retry key. A read can be repeated without spending a credit.
    const key=body?intent.start(path,body):"";
    const r = await fetch("/api/" + path, {
      headers: {
        Authorization: "Bearer " + token,
        ...(body
          ? {
              "Idempotency-Key": key,
              "Content-Type": "application/json",
            }
          : {}),
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    const json = await r.json();
    if (!r.ok) throw Error(json.error.message);
    // Clear the retry key only after the server confirms success.
    if(body) intent.finish(key);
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
    // Clear old results when a date or learner changes so the previous choices cannot be submitted.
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
  // Use the same confirmation flow for booking, moving and cancelling so late changes show their credit cost.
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
        cancel
          ? cancel.enrollment_id
            ? {}
            : { kind: "trial" }
          : { ...choice, preference, enrollmentId: id },
      );
      tell(
        cancel
          ? "Lesson cancelled."
          : moving
            ? "Lesson moved."
            : "Lesson confirmed.",
      );
      move(undefined);
      miss("");
    } catch (e) {
      if (!cancel && choice) {
        miss(choice.startsAt);
        want(time(choice.startsAt));
      }
      tell((e as Error).message);
    } finally {
      bump((n) => n + 1);
      setBusy(false);
    }
  }
  const { slots, filter, preference, preferred, setPreferred } =
    useInstructorFilter(available, () => choose(undefined));
  // Multiple vehicles can share a start time. Set removes duplicate times from the list of buttons.
  const times = [...new Set(slots?.map((s) => s.startsAt))];
  const requested =
    date && wanted ? Date.parse(date + "T" + wanted + ":00+05:30") : NaN;
  // Find the first opening at or after the requested Pune time among slots matching the current preference.
  const suggested = times.find((t) => Date.parse(t) >= requested);
  const watches = data?.watches?.filter((w) => w.enrollmentId === id) ?? [];
  // A waitlist entry requests an opening alert. The learner spends a credit only when booking.
  async function watch(startsAt: string, remove = false) {
    setBusy(true);
    try {
      await call("waitlist", {
        enrollmentId: id,
        startsAt,
        preference,
        instructorId: preference === "specific" ? preferred : undefined,
        remove,
      });
      tell(
        remove
          ? "Removed from waitlist."
          : "Watching this time. Check your dashboard for an opening. No credit reserved.",
      );
      bump((n) => n + 1);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <main>
        <small>FIRSTGEAR / PUNE</small>
        <h1>Lesson planner</h1>
        {token === "demo" && <p>Waitlist is unavailable in admin demo mode. Only learners can watch a slot.</p>}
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
                      onChange={(e) => {
                        select(e.target.value);
                        setPreferred("");
                        miss("");
                      }}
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
                  {filter}
                  <label>
                    Preferred time · IST
                    <input
                      type="time"
                      step="900"
                      min="06:00"
                      max="19:30"
                      value={wanted}
                      onChange={(e) => want(e.target.value)}
                    />
                  </label>
                  {slots && Number.isFinite(requested) && (
                    <>
                      {missed && (
                        <p role="status">
                          Availability refreshed. Choose a new slot before
                          confirming.
                        </p>
                      )}
                      {suggested && (
                        <button
                          type="button"
                          onClick={() => {
                            pick(suggested);
                            choose(slots.find((s) => s.startsAt === suggested));
                          }}
                        >
                          First available at or after {wanted} ·{" "}
                          {time(suggested)}
                        </button>
                      )}
                      {!suggested && (
                        <p>
                          No later opening with this preference. Try another
                          date or change your preference.
                        </p>
                      )}
                      {data.profile.role === "learner" &&
                        !moving &&
                        requested > Date.now() &&
                        !times.some((t) => Date.parse(t) === requested) &&
                        !watches.some(
                          (w) => Date.parse(w.startsAt) === requested,
                        ) && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              watch(new Date(requested).toISOString())
                            }
                          >
                            Join waitlist for {wanted}
                          </button>
                        )}
                    </>
                  )}
                  {watches.map((w) => (
                    <p key={w.startsAt}>
                      Watching{" "}
                      {pretty(w.startsAt, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      · {w.preference}{" "}
                      <button
                        disabled={busy}
                        onClick={() => watch(w.startsAt, true)}
                      >
                        Remove
                      </button>
                    </p>
                  ))}
                  {enrollment?.credits === 0 && (
                    <p>
                      No remaining credits. Ask staff to quote an extra lesson.
                      One credit is added after full payment.
                    </p>
                  )}
                  <div className="row">
                    <h3>Available times</h3>
                    <span>{times.length} slots</span>
                  </div>
                  {!slots ? (
                    <p>{date ? "Checking shifts…" : "Choose a date."}</p>
                  ) : !times.length ? (
                    <p>No slots available. Try another date or instructor.</p>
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
                      {["admin", "staff"].includes(data.profile.role) && (
                        <button disabled={busy} onClick={() => submit(l)}>
                          Cancel trial
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="actions">
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (!l.enrollment_id) return;
                          setPreferred(
                            l.instructor_preference === "specific"
                              ? l.instructor_id
                              : l.instructor_preference === "woman"
                                ? "woman"
                                : "",
                          );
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
