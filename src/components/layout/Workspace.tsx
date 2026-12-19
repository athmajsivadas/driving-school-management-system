"use client";
import { useEffect, useState } from "react";
import { auth } from "../../lib/browser-auth";
import {
  Gauge,
  CalendarDays,
  LayoutDashboard,
  LogOut,
  ArrowRight,
  Clock3,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";
import dynamic from "next/dynamic";
import Planner from "@/features/bookings/Planner";
const Operations = dynamic(() => import("@/features/analytics/Operations"));
const roles = {
  admin: ["admin", "School overview"],
  staff: ["staff", "Reception desk"],
  instructor: ["instructor", "My teaching schedule"],
  learner: ["student", "My driving course"],
  guardian: ["parent", "Learner progress"],
};
type Dashboard = {
  profile: { display_name: string; role: keyof typeof roles };
  notices?: { id: string; message: string; due_at: string }[] | null;
  metrics: Record<string, number>;
  learners: {
    name: string;
    course: string;
    total: number;
    completed: number;
    credits: number | null;
  }[];
  lessons: {
    name: string;
    instructor: string;
    starts_at: string;
    ends_at: string;
    registration: string;
  }[];
};
const format = (s: string, options: Intl.DateTimeFormatOptions) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...options });
// React keeps the current screen and session in state so users can switch tasks after signing in.
export default function Workspace({
  demo,
  operations = false,
}: {
  demo: boolean;
  operations?: boolean;
}) {
  const [token, setToken] = useState(demo ? "demo" : "");
  const [data, show] = useState<Dashboard>();
  const [msg, tell] = useState("");
  const [plan, open] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    if (demo || !auth) return;
    // Keep React in sync when Supabase signs someone in, refreshes a session or signs them out.
    const { data } = auth.onAuthStateChange((event, s) => {
      setToken(s?.access_token ?? "");
      if (!s) {
        show(undefined);
        open(false);
        window.history.replaceState(null, "", "/");
      }
    });
    return () => data.subscription.unsubscribe();
  }, [demo]);
  useEffect(() => {
    if (!token || operations) return;
    let live = true;
    // The API uses this access token to load the dashboard for the signed-in account.
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    fetch("/api/dashboard", { signal: controller.signal, headers: { Authorization: "Bearer " + token } })
      .then(async (r) => {
        const j = await r.json();
        if (!live) return;
        if (!r.ok) throw Error(j.error.message);
        const d: Dashboard = j.data;
        const route = "/" + roles[d.profile.role][0];
        if (location.pathname !== route)
          window.history.replaceState(null, "", route);
        tell("");
        show(d);
      })
      .catch((e) => {
        if (live) {
          tell(controller.signal.aborted ? "Dashboard timed out. Check your connection and retry." : e.message);
          show(undefined);
        }
      }).finally(() => window.clearTimeout(timeout));
    return () => {
      live = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [token, refresh, plan, operations]);
  useEffect(()=>{
    if(!token || operations || plan)return;
    // Refresh when the dashboard is visible so background tabs do not keep requesting data.
    const refreshNotices=()=>{if(document.visibilityState==="visible")reload(n=>n+1)};
    const timer=setInterval(refreshNotices,60000);
    document.addEventListener("visibilitychange",refreshNotices);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refreshNotices)};
  },[token,operations,plan]);
  // End the current session so the dashboard stops showing the previous user's data.
  async function logout() {
    await auth?.signOut({ scope: "local" });
    tell("");
  }
  if (!token)
    return (
      <div className="signin">
        <div className="intro">
          <strong>
            <Gauge />
            FirstGear
          </strong>
          <small>PUNE · DRIVING SCHOOL</small>
          <h1>
            Every lesson
            <br />
            starts here<span>.</span>
          </h1>
          <p>One place for your timetable, bookings and progress.</p>
        </div>
        <section>
          <h2>School sign-in</h2>
          <p>Use the account your school provided.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!auth) return;
              setBusy(true);
              tell("");
              const f = new FormData(e.currentTarget);
              try {
                // Supabase checks the credentials and triggers the session listener on success.
                const { error } = await auth.signInWithPassword({
                  email: String(f.get("email")).trim(),
                  password: String(f.get("password")),
                });
                if (error) tell(error.message);
              } catch {
                tell("Connection failed. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <button className="primary" disabled={!auth || busy}>
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRight size={18} />
            </button>
            <p role="alert">
              {auth ? msg : "Supabase configuration missing. See README."}
            </p>
          </form>
        </section>
      </div>
    );
  if (operations)
    return (
      <Operations
        key={token}
        token={token}
        demo={demo}
        logout={() => void logout()}
      />
    );
  if (!data)
    return (
      <main>
        <p role="status">{msg || "Loading your schedule…"}</p>
        {msg && (
          <>
            <button onClick={() => reload((n) => n + 1)}>Retry</button>
            <button onClick={logout}>Sign out</button>
          </>
        )}
      </main>
    );
  const role = data.profile.role,
    canBook = ["admin", "staff", "learner"].includes(role),
    guardian = role === "guardian";
  const [slug, title] = roles[role];
  const next = data.lessons[0];
  return (
    <div className="shell">
      <nav>
        <strong>
          <Gauge />
          FirstGear
        </strong>
        <button
          aria-pressed={!plan}
          onClick={() => {
            open(false);
            reload((n) => n + 1);
          }}
        >
          <LayoutDashboard size={18} />
          Overview
        </button>
        {canBook && (
          <button aria-pressed={plan} onClick={() => open(true)}>
            <CalendarDays size={18} />
            Lesson planner
          </button>
        )}
        <button onClick={() => location.assign("/students")}>
          {role === "instructor"
            ? "Attendance & progress"
            : guardian || role === "learner"
              ? "Learning progress"
              : "Students & admissions"}
        </button>
        {!guardian && role !== "learner" && (
          <button onClick={() => location.assign("/operations")}>
            Operations
          </button>
        )}
        <div className="account">
          {data.profile.display_name}
          <p>{demo ? "Local demo" : slug}</p>
        </div>
        {!demo && (
          <button onClick={logout}>
            <LogOut size={18} />
            Sign out
          </button>
        )}
      </nav>
      {plan && canBook ? (
        <Planner token={token} />
      ) : (
        <main>
          <small>FIRSTGEAR / {slug.toUpperCase()}</small>
          <h1>{title}</h1>
          <div className="highlight">
            <div>
              <small>{guardian ? "FAMILY VIEW" : "NEXT LESSON · IST"}</small>
              <h2>
                {guardian
                  ? data.learners.length + " linked courses"
                  : next
                    ? format(next.starts_at, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "No upcoming lessons"}
              </h2>
              <p>
                {guardian
                  ? "Only progress shared with your account is visible."
                  : next
                    ? [next.name, next.instructor, next.registration].join(
                        " · ",
                      )
                    : "New bookings will appear here."}
              </p>
            </div>
            {canBook && (
              <button onClick={() => open(true)}>
                Book a lesson <ArrowUpRight size={18} />
              </button>
            )}
            {guardian && <ShieldCheck size={36} />}
          </div>
          {data.notices === null && <p>Reminders are unavailable.</p>}
          {!!data.notices?.length && (
            <section>
              <h2>Recent reminders · IST</h2>
              {data.notices.map((n) => (
                <p key={n.id}>
                  {format(n.due_at, {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {n.message}
                </p>
              ))}
            </section>
          )}
          <div className="stats">
            {Object.entries(data.metrics).map(([key, value]) => (
              <section key={key}>
                <p>{key}</p>
                <h2>{value}</h2>
              </section>
            ))}
          </div>
          {data.learners.map((l, i) => (
            <section key={i}>
              <h2>
                {l.name} · {l.course}
              </h2>
              <progress max={l.total} value={l.completed} />
              <p>
                {l.completed} of {l.total} lessons completed{" "}
                {l.credits !== null && " · " + l.credits + " available to book"}
              </p>
            </section>
          ))}
          {guardian && !data.learners.length && (
            <p>Ask reception to link your learner’s enrollment.</p>
          )}
          {!guardian && (
            <section>
              <h2>
                <Clock3 />
                Scheduled lessons
              </h2>
              {!next && (
                <p>
                  {role === "instructor"
                    ? "No lessons assigned to you."
                    : "Your schedule is clear."}
                </p>
              )}
              {data.lessons.map((l, i) => (
                <article key={i}>
                  <small>
                    {format(l.starts_at, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    – {format(l.ends_at, { timeStyle: "short" })}
                  </small>
                  <h3>{l.name}</h3>
                  <p>
                    {l.instructor} · {l.registration}
                  </p>
                </article>
              ))}
            </section>
          )}
        </main>
      )}
    </div>
  );
}
