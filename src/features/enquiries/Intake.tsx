"use client";
import { numeric } from "../../lib/numeric";
import { Configure } from "../courses/Configure";
import { useState } from "react";
import { Search, Plus, ArrowRight } from "lucide-react";
import {
  Field,
  button,
  primary,
  panel,
  grid,
  useAction,
  useData,
} from "../students/ui";
import { api, local, type Directory } from "../students/client";
import { ageOn, filterRows, blank, type Student } from "../students/model";
import { quote, rupees } from "../courses/catalogue";
import { stages, type Enquiry, type Receipt } from "./model";
import { puneDate, timeline } from "../licence/dates";

type Props = {
  resumeStudentId?: string;
  openStudent: (id: string) => void;
  openTrial: (studentId: string, courseId: string) => void;
  onEnrolled: (receipt: Receipt) => void;
};
// Keep the enquiry being edited separate from the saved directory until the user submits the form.
export function Intake(props: Props) {
  const { data, state, reload } = useData<Directory>("enquiries");
  const [resumeId, resume] = useState(props.resumeStudentId);
  const [query, search] = useState(""),
    [status, filter] = useState(""),
    [listing, list] = useState(false);
  const [dueOnly, due] = useState(false);
  const [openOnly, open] = useState(false);
  const [draft, edit] = useState<Enquiry>(),
    [step, go] = useState(0),
    [units, quantity] = useState(1);
  const { run, busy, notice } = useAction();
  if (!data) return state;
  const { students, courses, licences } = data;
  const enquiries = data.enquiries.map((e) =>
    e.status.toLowerCase() === "converted"
      ? { ...e, status: "Converted" as const }
      : e,
  );
  const rows = listing
    ? students.map((s) => ({ ...s, lead: undefined }))
    : enquiries.flatMap((lead) => {
        const s = students.find((v) => v.id === lead.studentId);
        return s ? [{ ...s, status: lead.status, lead }] : [];
      });
  function start(s?: Student, lead?: Directory["enquiries"][number]) {
    if (!courses.length) return;
    edit({
      source: "Walk-in",
      courseId: courses[0].id,
      vehicle: courses[0].vehicleType,
      trial: false,
      notes: "",
      timing: "",
      followUpAt: null,
      ...lead,
      studentId: s?.id,
      contact: s
        ? {
            ...s,
            dateOfBirth: s.dateOfBirth ?? "",
            guardianName: s.guardianName ?? "",
            guardianRelationship: s.guardianRelationship ?? "",
            guardianPhone: s.guardianPhone ?? "",
            email: s.email ?? "",
            address: s.address ?? "",
            pickupMinutes: String(s.pickupMinutes ?? ""),
            pickupLocation: s.pickupLocation ?? "",
            emergencyContact: s.emergencyContact ?? "",
          }
        : blank,
      status: lead && lead.status !== "Converted" ? lead.status : "New",
    });
    go(0);
    quantity(1);
  }
  const pendingStudent = students.find(s => s.id === resumeId);
  const pendingLeads = enquiries.filter(e => e.studentId === resumeId && e.status !== "Converted");
  if (pendingStudent && !draft) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-semibold">Continue enrollment for {pendingStudent.name}</h2>
        <p>Check the course and fee before confirming. This does not book another trial.</p>
        {pendingLeads.map(lead => (
          <button key={lead.id} type="button" className={primary} onClick={() => {
            start(pendingStudent, lead);
            if ((ageOn(pendingStudent.dateOfBirth ?? "", puneDate(new Date())) ?? 0) >= 18) go(1);
            resume(undefined);
          }}>
            Review {courses.find(c => c.id === lead.courseId)?.name ?? "course"} · {lead.status} · {lead.id.slice(-5)}
          </button>
        ))}
        {!pendingLeads.length && <button type="button" className={primary} onClick={() => {
          start(pendingStudent);
          resume(undefined);
        }}>Create enquiry for this learner</button>}
        <button type="button" className={button} onClick={() => resume(undefined)}>Back to admissions</button>
      </section>
    );
  }
  const chosen = courses.find((c) => c.id === draft?.courseId);
  const pending = enquiries.filter(
    (x) => !["Converted", "Not Interested"].includes(x.status),
  );
  const overdue = new Set(
    pending
      .filter((x) => x.followUpAt && Date.parse(x.followUpAt) <= Date.now())
      .map((x) => x.id),
  );
  const results = filterRows<(typeof rows)[number]>(rows, query, status).filter(
    (x) =>
      (!openOnly || !["Converted", "Not Interested"].includes(x.status)) &&
      (!dueOnly || (x.lead && overdue.has(x.lead.id))),
  );
  const terms =
    chosen &&
    draft &&
    (!chosen.perLesson || draft.contact.hasDL) &&
    units >= 1 &&
    units <= 100 &&
    Number.isInteger(units)
      ? quote(chosen, units, draft.contact.hasDL)
      : null;
  const today = puneDate(new Date());
  const age = ageOn(draft?.contact.dateOfBirth ?? "", today);
  const eligible = age !== null && age >= 18;
  const typedPhone = draft?.contact.phone.replace(/\D/g, "") ?? "";
  const matches =
    !draft?.studentId && typedPhone.length >= 10
      ? students.filter(
          (s) =>
            s.phone.replace(/\D/g, "").slice(-10) === typedPhone.slice(-10),
        )
      : [];
  const guardianStarted = !!(
    draft?.contact.guardianName ||
    draft?.contact.guardianPhone ||
    draft?.contact.guardianRelationship
  );
  const alerts = licences.flatMap((l) => {
    if (!l.issuedOn || l.stage === "Passed") return [];
    const t = timeline(l.issuedOn, l.expiresOn);
    return t.alert || t.discrepancy ? [{ ...l, ...t }] : [];
  });
  return (
    <section className="space-y-6 bg-slate-50 p-4 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Learner admissions</h1>
        <button
          disabled={busy || !courses.length}
          className={primary}
          onClick={() => start()}
        >
          <Plus size={18} />
          Register New Student
        </button>
      </header>
      {notice}
      {!draft && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Open enquiries", pending.length],
            ["Follow-ups due", overdue.size],
            [
              "Active learners",
              students.filter((s) => s.status === "active").length,
            ],
            [
              "Converted",
              enquiries.filter((x) => x.status === "Converted").length,
            ],
          ].map(([label, value], i) => (
            <button
              key={label}
              className="rounded-xl border bg-white p-4 text-left hover:border-orange-500"
              onClick={() => {
                open(i === 0);
                due(i === 1);
                list(i === 2);
                filter(i === 2 ? "active" : i === 3 ? "Converted" : "");
                search("");
              }}
            >
              <span className="text-sm text-slate-600">{label}</span>
              <span
                className={
                  "block text-3xl font-bold " +
                  (i === 1 && value ? "text-orange-700" : "")
                }
              >
                {value}
              </span>
            </button>
          ))}
        </div>
      )}
      {!draft && (
        <details className={panel}>
          <summary className="cursor-pointer font-semibold">
            Licence register · {licences.length} applications
          </summary>
          {students
            .filter(
              (s) =>
                s.status === "active" ||
                licences.some((l) => l.studentId === s.id),
            )
            .map((s) => {
              const ll = licences.find((l) => l.studentId === s.id),
                dates = ll?.issuedOn
                  ? timeline(ll.issuedOn, ll.expiresOn)
                  : null;
              return (
                <button
                  key={s.id}
                  className="flex w-full flex-wrap justify-between gap-2 text-left"
                  onClick={() => props.openStudent(s.id)}
                >
                  <span>
                    {s.name} ·{" "}
                    {ll?.stage ??
                      (s.hasDL
                        ? "Licence holder"
                        : s.hasLL
                          ? "Record issue date"
                          : "Documents pending")}
                  </span>
                  {dates && ll?.stage !== "Passed" && (
                    <span>
                      {dates.alert ||
                        (dates.eligible
                          ? "Eligible now"
                          : "Eligible " + dates.eligibleOn)}{" "}
                      · Expires {dates.until}
                    </span>
                  )}
                </button>
              );
            })}
        </details>
      )}
      {!draft && data.admin && <Configure courses={courses} reload={reload} />}
      {openOnly && (
        <button className={button} onClick={() => open(false)}>
          Showing open enquiries · Clear
        </button>
      )}
      {dueOnly && (
        <button className={button} onClick={() => due(false)}>
          Showing due follow-ups · Clear
        </button>
      )}
      {!draft && (
        <details className={panel}>
          <summary className="cursor-pointer font-semibold">
            Theory readiness · {data.readiness.filter((x) => x.ready).length}{" "}
            ready
          </summary>
          <p>
            Latest practice score against the school target. Learners without an
            attempt are unassessed.
          </p>
          {students
            .filter((s) => s.status === "active")
            .map((s) => {
              const test = data.readiness.find((x) => x.studentId === s.id);
              return (
                <button
                  key={s.id}
                  className="flex w-full justify-between gap-2 text-left"
                  onClick={() => props.openStudent(s.id)}
                >
                  {s.name}
                  <span>
                    {test
                      ? test.score +
                        "/" +
                        test.total +
                        " · " +
                        (test.ready ? "Ready" : "Keep practising")
                      : "Unassessed"}
                  </span>
                </button>
              );
            })}
        </details>
      )}
      {!courses.length && <p>Configure courses before registering students.</p>}
      {draft && (
        <form
          className={panel}
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              async () => {
                if (!step) {
                  const saved = await api<{
                    studentId: string;
                    enquiryId: string;
                  }>("enquiries", draft);
                  edit({
                    ...draft,
                    studentId: saved.studentId,
                    id: saved.enquiryId,
                  });
                  reload();
                  go(1);
                } else if (step === 1) go(2);
                else if (
                  terms &&
                  confirm(
                    "Confirm enrollment at " + rupees(terms.pricePaise) + "?",
                  )
                ) {
                  const receipt = await api<Receipt>("enrollments", {
                    enquiryId: draft.id,
                    courseId: draft.courseId,
                    quantity: chosen?.perLesson ? units : 1,
                    expectedPaise: terms.pricePaise,
                  });
                  edit(undefined);
                  reload();
                  props.onEnrolled(receipt);
                }
              },
              step === 0 ? "Enquiry saved" : "",
            );
          }}
        >
          <h2 className="text-xl font-semibold">
            {step + 1} / 3 ·{" "}
            {["Contact & enquiry", "Choose course", "Confirm enrollment"][step]}
          </h2>
          <p
            className={eligible ? "text-emerald-800" : "text-amber-900"}
            aria-live="polite"
          >
            {age !== null && <strong>Age {age} · </strong>}
            {eligible
              ? "Eligible for a trial or enrollment."
              : "You can save this enquiry. A date of birth confirming age 18 or older is required for a trial or enrollment."}
          </p>
          {step === 0 && (
            <p>
              Guardian details are optional. If someone is registering the
              learner, fill all three guardian fields. Contact details do not
              grant account access.
            </p>
          )}
          {step === 0 && matches.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-4">
              <p>
                This phone number is already on file. Choose the existing
                learner to reuse their details, or continue for a different
                person.
              </p>
              {matches.map((s) => (
                <button
                  className={button}
                  key={s.id}
                  type="button"
                  onClick={() =>
                    start(
                      s,
                      enquiries.find(
                        (e) => e.studentId === s.id && e.status !== "Converted",
                      ),
                    )
                  }
                >
                  Use {s.name}
                </button>
              ))}
            </div>
          )}
          <progress
            aria-label="Enrollment steps"
            className="w-full accent-orange-500"
            max={3}
            value={step + 1}
          />
          {step === 2 && (
            <div className="rounded-xl bg-slate-50 p-4">
              <h3>
                {draft.contact.name} · {draft.contact.phone}
              </h3>
              <p>
                {draft.contact.email} · Pickup{" "}
                {draft.contact.pickupLocation || "not requested"} ·{" "}
                {draft.timing || "Flexible"}
              </p>
              <p>
                An account setup link will be requested for the learner’s email. Confirm the address before enrolling. After enrollment, open Documents to collect proof and the signed
                agreement.
              </p>
            </div>
          )}
          {!step && (
            <>
              <div className={grid}>
                {(Object.keys(blank) as (keyof typeof blank)[]).map((k) =>
                  typeof blank[k] === "boolean" ? (
                    <label key={k} className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.contact[k])}
                        onChange={(e) =>
                          edit({
                            ...draft,
                            contact: {
                              ...draft.contact,
                              [k]: e.target.checked,
                            },
                          })
                        }
                      />
                      {k === "hasLL"
                        ? "Has learner’s licence"
                        : "Has driving licence"}
                    </label>
                  ) : (
                    <Field
                      key={k}
                      label={k
                        .replace(/[A-Z]/g, (c) => " " + c.toLowerCase())
                        .replace(/^./, (c) => c.toUpperCase())}
                    >
                      <input
                        required={
                          k === "name" ||
                          k === "phone" ||
                          (k.startsWith("guardian") && guardianStarted)
                        }
                        {...(k === "dateOfBirth"
                          ? { type: "date", min: "1900-01-01", max: today }
                          : k === "phone" ||
                              k === "emergencyContact" ||
                              k === "guardianPhone"
                            ? numeric("phone")
                            : { type: k === "email" ? "email" : "text" })}
                        value={String(draft.contact[k])}
                        onChange={(e) =>
                          edit({
                            ...draft,
                            contact: { ...draft.contact, [k]: e.target.value },
                          })
                        }
                      />
                    </Field>
                  ),
                )}
                <Field label="Source">
                  <select
                    value={draft.source}
                    onChange={(e) =>
                      edit({
                        ...draft,
                        source: e.target.value as Enquiry["source"],
                      })
                    }
                  >
                    {["Phone", "WhatsApp", "Walk-in"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Stage">
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      edit({
                        ...draft,
                        status: e.target.value as Enquiry["status"],
                      })
                    }
                  >
                    {stages.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Preferred lesson / pickup time (IST)">
                  <input
                    value={draft.timing}
                    onChange={(e) => edit({ ...draft, timing: e.target.value })}
                  />
                </Field>
                <Field label="Follow up (IST)">
                  <input
                    type="datetime-local"
                    value={
                      draft.followUpAt
                        ? new Date(Date.parse(draft.followUpAt) + 19800000)
                            .toISOString()
                            .slice(0, 16)
                        : ""
                    }
                    onChange={(e) =>
                      edit({
                        ...draft,
                        followUpAt: e.target.value
                          ? e.target.value + ":00+05:30"
                          : null,
                      })
                    }
                  />
                </Field>
                <Field label="Notes">
                  <textarea
                    value={draft.notes}
                    onChange={(e) => edit({ ...draft, notes: e.target.value })}
                  />
                </Field>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.trial}
                    onChange={(e) =>
                      edit({ ...draft, trial: e.target.checked })
                    }
                  />{" "}
                  Trial requested
                </label>
              </div>
            </>
          )}
          {step < 2 && (
            <Field label="Course and vehicle">
              <select
                disabled={step === 1 && draft.trial}
                value={draft.courseId}
                onChange={(e) =>
                  edit({
                    ...draft,
                    courseId: e.target.value,
                    vehicle: courses.find((c) => c.id === e.target.value)!
                      .vehicleType,
                  })
                }
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.vehicleType} · {rupees(c.pricePaise)}
                    {c.perLesson ? " per lesson" : ""}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {step === 1 && chosen?.perLesson && (
            <Field label="Lessons">
              <input
                {...numeric("integer", 1, 100)}
                required
                value={units || ""}
                onChange={(e) =>
                  quantity(
                    /^\d*$/.test(e.target.value) ? Number(e.target.value) : 0,
                  )
                }
              />
            </Field>
          )}
          {step > 0 &&
            (terms ? (
              <article className="rounded-xl bg-slate-900 p-5 text-white">
                <h3>
                  {draft.contact.name} · {terms.name}
                </h3>
                <p className="my-2 text-2xl font-bold text-orange-400">
                  {rupees(terms.pricePaise)}
                </p>
                {terms.practicalCount} × {terms.durationMinutes} min ·{" "}
                {terms.simulatorCount} simulator sessions<p>{terms.benefits}</p>
              </article>
            ) : (
              <p>Check lesson quantity and driving licence eligibility.</p>
            ))}
          <div className="flex flex-wrap gap-2">
            {step>0 && !draft.contact.email && <p role="status">For a new learner login, go back and add an email before enrollment. Trials can still be booked.</p>}
            <button
              className={primary}
              disabled={busy || (step > 0 && (!terms || !eligible))}
            >
              {["Save enquiry", "Review", "Enroll student"][step]}
              <ArrowRight size={16} />
            </button>
            {step > 0 && (
              <button
                className={button}
                type="button"
                onClick={() => go(step - 1)}
              >
                Back
              </button>
            )}
            {step === 1 && draft.trial && (
              <button
                type="button"
                className={button}
                disabled={!eligible || busy}
                onClick={() =>
                  props.openTrial(draft.studentId!, draft.courseId)
                }
              >
                Schedule trial
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => edit(undefined)}
            >
              Close
            </button>
          </div>
        </form>
      )}
      {alerts.map((a) => (
        <button
          className="block rounded-xl bg-amber-100 p-3"
          key={a.id}
          onClick={() => props.openStudent(a.studentId)}
        >
          {students.find((s) => s.id === a.studentId)?.name} · {a.alert}{" "}
          {a.discrepancy && "Check licence dates"}
        </button>
      ))}
      <div className={panel}>
        <div className="flex flex-wrap items-center gap-2">
          {["Enquiries", "Students"].map((name, i) => (
            <button
              key={name}
              className={listing === !!i ? primary : button}
              onClick={() => {
                open(false);
                due(false);
                list(!!i);
                filter("");
              }}
            >
              {name}
            </button>
          ))}
          <Search size={18} />
          <input
            className="min-h-11 min-w-0 rounded-lg border px-3"
            aria-label="Search by name or phone"
            placeholder="Name or phone"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Filter by status"
            className={button}
            value={status}
            onChange={(e) => {
              open(false);
              due(false);
              filter(e.target.value);
            }}
          >
            <option value="">All statuses</option>
            {(listing
              ? ["prospect", "active", "completed"]
              : [...stages, "Converted"]
            ).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        {!results.length && <p>No matching records.</p>}
        {results.map((r) => (
          <article
            key={r.lead?.id ?? r.id}
            className="flex flex-wrap items-center justify-between gap-3 border-t py-3"
          >
            <div>
              <button
                className="min-h-11 font-semibold underline"
                onClick={() => props.openStudent(r.id)}
              >
                {r.name}
              </button>{" "}
              · {r.phone}
              <p className="text-sm text-slate-600">
                {r.lead && overdue.has(r.lead.id) && (
                  <span className="rounded-full bg-amber-100 px-2 py-1 text-amber-900">
                    Follow up due
                  </span>
                )}{" "}
                {r.status} {r.lead?.trial && " · Trial requested · "}
                {r.lead &&
                  courses.find((c) => c.id === r.lead?.courseId)?.name}{" "}
                {r.lead?.followUpAt &&
                  " · Follow up " + local(r.lead.followUpAt)}
              </p>
            </div>
            <button
              className={button}
              onClick={() => {
                start(
                  students.find((s) => s.id === r.id),
                  r.status === "Converted" ? undefined : r.lead,
                );
                window.scrollTo(0, 0);
              }}
            >
              {r.lead && r.status !== "Converted"
                ? "Edit / enroll"
                : "New course"}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
