"use client";
import { ageOn } from "../students/model";
import { puneDate } from "../licence/dates";
import { GuardianLinks } from "../students/Access";
import { useState } from "react";
import { CalendarDays, MapPin } from "lucide-react";
import {
  useData,
  useAction,
  button,
  primary,
  panel,
  grid,
} from "../students/ui";
import { local, api, type Profile } from "../students/client";
import { progress } from "../training/progress";
import { Report } from "../training/Training";
import { Timeline } from "../licence/Timeline";
import { Files } from "../enrollment/Files";
import { Practice } from "../examinations/Practice";
import { rupees } from "../courses/catalogue";
import type { InviteResult } from "../enrollment/accounts";
const messages = {
  sent: "Setup email requested. Ask the learner to check their inbox and spam folder.",
  pending: "Enrollment saved. Login setup is pending. Check email settings and retry below.",
  conflict: "This email needs staff review. No existing login was reassigned.",
  linked: "This learner already has a linked login.",
  demo: "Demo mode. No email was sent.",
};
type Props = {
  initialInvitation?: InviteResult;
  studentId: string;
  resumeEnrollment?: () => void;
  staff: boolean;
  book: (enrollmentId: string) => void;
};
// Load one learner's profile and share it across the training, licence and document panels.
export function Dashboard(props: Props) {
  return <Details key={props.studentId} {...props} />;
}
// Display the selected learner's stored details.
function Details({ initialInvitation, studentId, staff, book, resumeEnrollment }: Props) {
  const {
    data: p,
    state,
    reload,
  } = useData<Profile>("students/" + studentId + "/profile");
  const { run, notice, busy } = useAction();
  const [invitation, setInvitation] = useState(initialInvitation);
  const [selection, pick] = useState("");
  const [tab, select] = useState("Overview");
  if (!p) return state;
  const s = p.student,
    active = p.enrollments.find((n) => n.status === "active"),
    course =
      (tab === "Progress"
        ? p.enrollments.find((n) => n.id === selection)
        : undefined) ??
      active ??
      p.enrollments[0];
  const next = p.lessons
    .filter(
      (x) =>
        Date.parse(x.startsAt) > Date.now() &&
        ["confirmed", "reserved", "scheduled", "booked"].includes(x.status),
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const summary = progress(
    p.lessons.filter((x) => x.enrollmentId === course?.id),
    course?.practicalCount ?? 0,
  );
  const payments = (
    <article className={panel}>
      <h2 className="text-xl font-semibold">Payments</h2>
      {p.payments?.invoiceCount === 0 ? (
        <p>No invoices issued yet.</p>
      ) : p.payments ? (
        <p>
          {rupees(p.payments.outstandingPaise)} outstanding ·{" "}
          {rupees(p.payments.paidPaise)} paid
        </p>
      ) : (
        <p>Finance summary unavailable.</p>
      )}
    </article>
  );
  const time = (x: Profile["lessons"][number]) =>
    local(x.startsAt) +
    " – " +
    new Date(x.endsAt).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      timeStyle: "short",
    });
  return (
    <main className="space-y-5 bg-slate-50 p-4 text-slate-900">
      <h1 className="text-2xl font-semibold">
        {staff ? "Student · " : "Welcome, "}
        {s.name}
      </h1>
      {notice}
      {staff && p.enrollments.length > 0 && (
        <section className={panel}>
          <h2 className="font-bold">Learner login</h2>
          {invitation && <p role="status">{messages[invitation]}</p>}
          <button className={button} disabled={busy} onClick={() => void run(async () => {
            setInvitation(undefined);
            const result = await api<{invitation: InviteResult}>("enrollments/invite", { enrollmentId: p.enrollments[0].id });
            setInvitation(result.invitation);
          }, "")}>Send setup email</button>
        </section>
      )}
      <nav className="flex flex-wrap gap-2">
        {[
          "Overview",
          "Course",
          "Lessons",
          "Progress",
          "Documents",
          "Payments",
          "Licence",
        ].map((x) => (
          <button
            key={x}
            aria-pressed={tab === x}
            className={tab === x ? primary : button}
            onClick={() => select(x)}
          >
            {x}
          </button>
        ))}
      </nav>
      {tab === "Overview" && (
        <>
          <article className="fg-hero space-y-4 rounded-2xl bg-slate-900 p-6 text-white">
            <div className="flex gap-2 text-orange-400">
              <CalendarDays />
              Next lesson
            </div>
            <h2 className="text-2xl font-semibold">
              {next ? time(next) : "Nothing scheduled"}
            </h2>
            <p className="flex gap-2">
              <MapPin />
              {s.pickupLocation || "Pickup not specified"}
            </p>
            {active ? (
              <>
                <p>
                  {active.terms.name} · {active.availableCredits} credits
                  available · {summary.completedLessons}/{active.practicalCount}{" "}
                  completed
                </p>
                <button className={primary} onClick={() => book(active.id)}>
                  Book lesson
                </button>
              </>
            ) : (
              <p>No active course</p>
            )}
          </article>
          {active && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ["Credits available", active.availableCredits],
                ["Course progress", summary.percentage + "%"],
                ["Theory sessions", summary.theory],
                [
                  "Simulator",
                  summary.simulator + " / " + active.terms.simulatorCount,
                ],
              ].map(([title, value]) => (
                <div className={panel} key={title}>
                  <span className="text-sm text-slate-600">{title}</span>
                  <div className="text-2xl font-bold">{value}</div>
                </div>
              ))}
            </div>
          )}
          {p.notifications.map((n, i) => (
            <p key={i} className="rounded-xl bg-amber-50 p-3">
              {n}
            </p>
          ))}
          <div className={grid}>
            <article className={panel}>
              <h2 className="text-xl font-semibold">Contact · {s.status}</h2>
              <p>
                {s.phone} · {s.email}
              </p>
              <p>{s.address}</p>
              {s.dateOfBirth && (
                <p>
                  Born {s.dateOfBirth} · Age{" "}
                  {ageOn(s.dateOfBirth, puneDate(new Date()))}
                </p>
              )}
              {staff && s.guardianName && (
                <p>
                  Guardian · {s.guardianName} ({s.guardianRelationship}) ·{" "}
                  {s.guardianPhone}
                </p>
              )}
              <p>Emergency · {s.emergencyContact || "Not provided"}</p>
            </article>
            {payments}
          </div>
          {staff && p.history?.length ? (
            <details className={panel}>
              <summary className="cursor-pointer font-semibold">
                Enquiry history · {p.history.length}
              </summary>
              {p.history.map((h) => (
                <article key={h.id}>
                  <h3>
                    {h.course} · {h.source} · {h.status}
                  </h3>
                  <p>
                    {local(h.createdAt)} {h.trial && " · Trial requested"}{" "}
                    {h.timing}
                  </p>
                  <p>{h.notes}</p>
                  {h.convertedAt ? (
                    <p>Enrolled {local(h.convertedAt)}</p>
                  ) : (
                    h.followUpAt && <p>Follow up {local(h.followUpAt)}</p>
                  )}
                </article>
              ))}
            </details>
          ) : null}
          {staff && <GuardianLinks profile={p} reload={reload} />}
          {staff && (
            <a className={button} href={"/students/" + studentId}>
              Open learner view
            </a>
          )}
        </>
      )}
      {tab === "Course" &&
        (!course ? (
          <p>No enrollments yet.</p>
        ) : (
          p.enrollments.map((n) => (
            <article key={n.id} className={panel}>
              <h2 className="text-xl font-semibold">
                {n.terms.name} · {n.status}
              </h2>
              <p>
                {rupees(n.pricePaise)} · {n.practicalCount} ×{" "}
                {n.terms.durationMinutes} min · {n.terms.simulatorCount}{" "}
                simulator sessions
              </p>
              <p>{n.terms.benefits}</p>
              <p>{n.availableCredits} available credits</p>
              {n.status === "active" && (
                <>
                  <button className={primary} onClick={() => book(n.id)}>
                    Book lesson
                  </button>
                  {staff && (
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => {
                        if (confirm("Mark this enrollment completed?"))
                          void run(async () => {
                            await api("enrollments/finish", {
                              studentId,
                              id: n.id,
                            });
                            reload();
                          });
                      }}
                    >
                      Complete course
                    </button>
                  )}
                </>
              )}
            </article>
          ))
        ))}
      {tab === "Lessons" &&
        (!p.lessons.length ? (
          <p>No lessons yet.</p>
        ) : (
          p.lessons.map((x) => (
            <article key={x.id} className={panel}>
              <h3>
                {time(x)} · {x.kind} · {x.status}
              </h3>
              {x.assessments.map((a) => (
                <p key={a.skill}>
                  {a.skill} · {a.rating}/5 · {a.notes}
                </p>
              ))}
            </article>
          ))
        ))}
      {(tab === "Overview" || tab === "Progress") && (
        <>
          {tab === "Progress" && p.enrollments.length > 1 && (
            <label>
              Progress by enrollment
              <select value={course.id} onChange={(e) => pick(e.target.value)}>
                {p.enrollments.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.terms.name} · {n.status} · {n.id.slice(-5)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Report value={summary} name={s.name} />
          <Practice studentId={studentId} staff={staff} />
        </>
      )}
      {tab === "Documents" && (
        <Files profile={p} staff={staff} reload={reload} resumeEnrollment={resumeEnrollment} />
      )}
      {tab === "Payments" && payments}
      {(tab === "Licence" || tab === "Overview") && (
        <Timeline
          book={book}
          profile={p}
          staff={staff && tab === "Licence"}
          reload={reload}
        />
      )}
    </main>
  );
}
