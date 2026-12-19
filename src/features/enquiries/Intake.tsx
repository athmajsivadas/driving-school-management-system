"use client";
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
import { filterRows, blank, type Student } from "../students/model";
import { quote, rupees } from "../courses/catalogue";
import { stages, type Enquiry, type Receipt } from "./model";
import { timeline } from "../licence/dates";

type Props = {
  openStudent: (id: string) => void;
  openTrial: (studentId: string, courseId: string) => void;
  onEnrolled: (receipt: Receipt) => void;
};
export function Intake(props: Props) {
  const { data, state, reload } = useData<Directory>("enquiries");
  const [query, search] = useState(""),
    [status, filter] = useState(""),
    [listing, list] = useState(false);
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
            email: s.email ?? "",
            address: s.address ?? "",
            pickupLocation: s.pickupLocation ?? "",
            emergencyContact: s.emergencyContact ?? "",
          }
        : blank,
      status: lead && lead.status !== "Converted" ? lead.status : "New",
    });
    go(0);
    quantity(1);
  }
  const chosen = courses.find((c) => c.id === draft?.courseId);
  const results = filterRows<(typeof rows)[number]>(rows, query, status);
  const terms =
    chosen &&
    draft &&
    (!chosen.perLesson || draft.contact.hasDL) &&
    units >= 1 &&
    units <= 100 &&
    Number.isInteger(units)
      ? quote(chosen, units, draft.contact.hasDL)
      : null;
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
          New enquiry
        </button>
      </header>
      {notice}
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
                        required={k === "name" || k === "phone"}
                        type={
                          k === "email"
                            ? "email"
                            : k === "phone"
                              ? "tel"
                              : "text"
                        }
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
                <Field label="Preferred lesson time">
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
                type="number"
                min={1}
                max={100}
                required
                value={units}
                onChange={(e) => quantity(Number(e.target.value))}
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
            <button className={primary} disabled={busy || (step > 0 && !terms)}>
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
            onChange={(e) => filter(e.target.value)}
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
                {r.status}{" "}
                {r.lead && courses.find((c) => c.id === r.lead?.courseId)?.name}{" "}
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
