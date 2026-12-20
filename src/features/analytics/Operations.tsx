"use client";
import { useEffect, useState } from "react";
import { Gauge, CalendarDays } from "lucide-react";
import type { overview } from "../finance/overview";
import { sender } from "../finance/client";
import { Desk } from "../finance/RecordsPanel";
import { Billing } from "../finance/Billing";
import { Directory, VehicleDesk } from "../instructors/Directory";
import { Fleet } from "../maintenance/FleetPanel";
import { Salary } from "../payroll/Salary";
import { Today } from "../instructor-dashboard/Today";
import { earnings } from "../payroll/earnings";
import { Owner } from "./Owner";
import { field } from "../finance/Controls";
import "./operations.css";
type View = Awaited<ReturnType<typeof overview>>;
// The signed-in role determines which operations panels are shown. Saving a form triggers a refresh.
export default function Operations({
  token,
  demo,
  logout,
}: {
  token: string;
  demo: boolean;
  logout: () => void;
}) {
  const [data, set] = useState<View>(),
    [revision, refresh] = useState(0),
    [error, fail] = useState("");
  const [tab, show] = useState("Overview"),
    [choice, select] = useState("");
  const summary=tab==="Overview";
  const send = sender(token, () => refresh((n) => n + 1));
  useEffect(() => {
    const controller = new AbortController();
    fail("");
    fetch(summary?"/api/operations?view=summary":"/api/operations", {
      headers: { Authorization: "Bearer " + token },
      signal: controller.signal,
    })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw Error(json.error.message);
        if (!controller.signal.aborted) set(json.data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          set(undefined);
          fail(e.message);
        }
      });
    return () => controller.abort();
  }, [revision, token, summary]);
  const id =
    data?.role === "admin"
      ? choice || data.data.instructors[0]?.id
      : data?.role === "instructor"
        ? data.instructor
        : null;
  const pay =
    data && data.role !== "staff" && id
      ? earnings(data.records, id, data.today, data.today)
      : null;
  return (
    <div className="operations">
      <header className="print:hidden">
        <strong>
          <Gauge color="#fb923c" />
          FirstGear
        </strong>
        <a href="/" className="flex items-center gap-2">
          <CalendarDays size={18} /> Dashboard
        </a>
        <a href="/students">Students</a>
        {!demo && <button onClick={logout}>Sign out</button>}
      </header>
      <main>
        {data&&<Desk token={token} role={data.role} changed={()=>refresh(n=>n+1)}/>}
        {demo && (
          <p className="print:hidden">
            Local demo · Fictional records · Resets on restart · Zero tax for
            sample invoices
          </p>
        )}
        {error ? (
          <aside role="alert">
            {error} <button onClick={() => refresh((n) => n + 1)}>Retry</button>
          </aside>
        ) : !data ? (
          <p role="status">Loading operations…</p>
        ) : (
          <>
            {data.role === "admin" && (
              <nav
                aria-label="Operations"
                className="my-5 flex flex-wrap gap-2 print:hidden"
              >
                {[
                  "Overview",
                  "Directory",
                  "Fleet",
                  "Billing",
                  "Payroll",
                  "Instructor day",
                ].map((t) => (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => {if(summary!==(t==="Overview"))set(undefined);show(t)}}
                  >
                    {t}
                  </button>
                ))}
              </nav>
            )}
            {data.role === "admin" && tab === "Overview" && (
              <Owner
                data={data.metrics}
                today={data.today}
                snapshot={data.snapshot}
              />
            )}
            {data.role === "admin" && tab === "Directory" && (
              <Directory {...data} send={send} />
            )}
            {data.role === "admin" && tab === "Fleet" && (
              <Fleet
                {...data}
                vehicles={data.data.vehicles}
                expenses={data.metrics.expenses}
                send={send}
              />
            )}
            {data.role === "staff" && <VehicleDesk vehicles={data.vehicles} send={send} />}
            {(data.role === "staff" ||
              (data.role === "admin" && tab === "Billing")) && (
              <Billing {...data} send={send} />
            )}
            {data.role === "admin" &&
              ["Payroll", "Instructor day"].includes(tab) && (
                <label>
                  Instructor
                  <select
                    className={field}
                    value={id ?? ""}
                    onChange={(e) => select(e.target.value)}
                  >
                    {data.data.instructors.map((i) => (
                      <option value={i.id} key={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            {data.role !== "staff" && id && pay && (
              <>
                {(data.role === "instructor" || tab === "Instructor day") && (
                  <Today
                    key={id}
                    id={id}
                    stops={data.lessons}
                    now={data.now}
                    send={send}
                    minutes={pay.minutes}
                    earned={pay.earned}
                    actions={(s) => (
                      s.status==="confirmed" ?
                      <a className="inline-flex min-h-11 items-center font-semibold underline" href={"/students?lesson="+s.id}>
                        {Date.parse(s.endsAt)<=Date.parse(data.now)?"Record attendance":"Prepare assessment"}
                      </a> : <p>Lesson completed</p>
                    )}
                  />
                )}
                {(data.role === "instructor" || tab === "Payroll") && (
                  <>
                    <p>
                      Pay uses recorded teaching minutes and the hourly rate at completion.
                    </p>
                    <Salary send={data.role==="admin"?send:undefined} id={id} records={data.records} today={data.today} />
                  </>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
