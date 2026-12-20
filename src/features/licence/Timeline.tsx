"use client";
import { api, local, type Profile } from "../students/client";
import {application} from "./application";
import { timeline } from "./dates";
import { Field, grid, primary, button, panel, useAction } from "../students/ui";
// Show the learner's current stage and the actions available after the latest test attempt.
export function Timeline({
  profile: p,
  staff,
  reload,
  book,
}: {
  profile: Profile;
  staff: boolean;
  reload: () => void;
  book: (id: string) => void;
}) {
  const { busy, notice, run } = useAction();
  const studentId = p.student.id,
    l = p.licence,
    t = l?.issuedOn ? timeline(l.issuedOn, l.expiresOn) : null;
  // Use completed lessons to build the practice vehicle list. Set removes repeated vehicle IDs.
  const cars = Array.from(
    new Set(
      p.lessons
        .filter(
          (x) =>
            x.status === "completed" &&
            ["practical", "extra"].includes(x.kind) &&
            x.vehicleId,
        )
        .map((x) => x.vehicleId!),
    ),
  );
  // The API returns attempts newest first. The latest result controls the follow-up options.
  const next = p.tests[0];
  const renewing = Boolean(next?.result && next.licenceId === l?.id);
  return (
    <section className={panel}>
      <h2 className="text-2xl font-semibold">
        Licence · {l?.stage ?? "Documents"}
      </h2>
      {notice}
      <details><summary>Application checklist</summary>
      <article id="application-sheet">
      <h3>Driving licence application helper - not an official government form</h3>
      {application(p).map((line,i)=><p key={i}>{line}</p>)}
      </article>
      <style>{`@media print {body:has(#application-sheet[data-print]) * {visibility:hidden} #application-sheet[data-print],#application-sheet[data-print] *{visibility:visible!important} #application-sheet[data-print]{position:absolute;inset:0;background:white}}`}</style>
      <button className={button} onClick={()=>{const el=document.getElementById("application-sheet")!;el.dataset.print="yes";try{window.print()}finally{delete el.dataset.print}}}>Print helper</button></details>
      <ol className="grid gap-2 sm:grid-cols-5">
        {["Documents", "Applied", "Issued", "Scheduled", "Passed"].map(
          (step, i) => {
            const position = [
              "Documents",
              "Applied",
              "Issued",
              "Scheduled",
              "Passed",
            ].indexOf(
              l?.stage === "Further training"
                ? "Issued"
                : (l?.stage ?? "Documents"),
            );
            return (
              <li
                key={step}
                aria-current={i === position ? "step" : undefined}
                className={
                  "rounded-lg border p-3 text-sm font-semibold " +
                  (i === position
                    ? "border-orange-400 bg-orange-50"
                    : i < position
                      ? "bg-emerald-50 text-emerald-900"
                      : "text-slate-500")
                }
              >
                {i < position ? "✓" : i + 1} · {step}
              </li>
            );
          },
        )}
      </ol>
      {t && l?.stage !== "Passed" && (
        <div
          className={
            "rounded-xl p-4 " +
            (t.daysRemaining <= 30 ? "bg-amber-100" : "bg-slate-100")
          }
        >
          <h3>
            {t.alert === "Expired"
              ? "Learner licence expired"
              : t.daysRemaining === 0 ? "Expires today" : t.daysRemaining + " days until expiry"}
          </h3>
          <p>
            Test window · {t.eligibleOn} through {t.until}
          </p>
        </div>
      )}
      {t && (
        <>
          <p>
            Issued {l?.issuedOn} · Eligible from {t.eligibleOn} · Six-month
            expiry {t.expiry}
          </p>
          <p>
            {t.eligible ? "Within test window" : "Outside test window"} ·{" "}
            {t.alert}
          </p>
          {t.discrepancy && (
            <p role="alert">
              Check recorded expiry {l?.expiresOn} against the brief.
            </p>
          )}
        </>
      )}
      {staff && (!next || next.result) && (
        <form
          key={l?.id}
          className={grid}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await api("licences", {
                studentId,
                stage: renewing ? "Issued" : f.get("stage"),
                issuedOn: f.get("issue") || null,
                expiresOn: f.get("expiry") || null,
              });
              reload();
            });
          }}
        >
          {renewing ? (
            <p>Enter a later issue date. Earlier attempts stay on the previous licence.</p>
          ) : <Field label="Application stage">
            <select name="stage" defaultValue={l?.stage}>
              {["Documents", "Applied", "Issued"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>}
          <Field label="LL issued on">
            <input name="issue" type="date" required={renewing}
              defaultValue={renewing ? "" : l?.issuedOn ?? ""} />
          </Field>
          <Field label="Recorded expiry">
            <input
              type="date"
              name="expiry"
              defaultValue={renewing ? "" : l?.expiresOn ?? ""}
            />
          </Field>
          <button className={primary} disabled={busy}>
            {renewing ? "Record renewed licence" : "Update licence"}
          </button>
        </form>
      )}
      {p.review && (
        <article>
          <h3>Course review · {p.review.rating}/5</h3>
          <p>{p.review.feedback}</p>
        </article>
      )}
      {next?.result === "pass" && !staff && !p.review && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await api("students/reviews", {
                studentId,
                rating: Number(f.get("rating")),
                feedback: f.get("feedback"),
              });
              reload();
            }, "Review received");
          }}
        >
          <Field label="How was your training?">
            <select name="rating" required defaultValue="">
              <option disabled value="">
                Rate your experience
              </option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}/5
                </option>
              ))}
            </select>
          </Field>
          <Field label="Feedback">
            <textarea name="feedback" maxLength={1500} />
          </Field>
          <button className={primary} disabled={busy}>
            Submit review
          </button>
        </form>
      )}
      {next?.result === "pass" && (
        <p>
          Please review your experience with FirstGear. Consider a Refresher
          lesson next.
        </p>
      )}
      {next?.result === "fail" && (
        <div className="space-y-2">
          <p>Complete a practical lesson after the failed test, then choose the retest date with the office.</p>
          {p.enrollments.filter(e => e.status === "active" && e.availableCredits > 0).map(e =>
            <button key={e.id} className={button} onClick={() => book(e.id)}>
              Book follow-up training - {e.terms.name}
            </button>
          )}
          {p.payments?.extraTraining?.map((message, i) => (
            <p key={i}>{message}</p>
          ))}
          {!p.payments?.extraTraining?.length &&
            !p.enrollments.some(e => e.status === "active" && e.availableCredits > 0) &&
            <p>Contact reception to check training eligibility and billing.</p>}
        </div>
      )}
      {staff && l && t && (!next || next.result === "fail") && (
        <form
          className={grid}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              if(await api<boolean>("desk",{action:"balance",student:studentId})&&!window.confirm("Outstanding balance. Continue with the RTO booking?"))return;
              await api("rto-tests", {
                licenceId: l.id,
                vehicleId: f.get("vehicle"),
                startsAt: f.get("start") + ":00+05:30",
                endsAt: f.get("end") + ":00+05:30",
              });
              reload();
            });
          }}
        >
          <Field label="Practice vehicle">
            <select required name="vehicle">
              {cars.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          {["start", "end"].map((x) => (
            <Field key={x} label={"RTO " + x + " (IST)"}>
              <input
                required
                name={x}
                min={t.eligibleOn + "T00:00"}
                max={t.until + "T23:59"}
                type="datetime-local"
              />
            </Field>
          ))}
          <button className={primary} disabled={busy || !cars.length}>
            {cars.length ? "Reserve test slot" : "No practice vehicle yet"}
          </button>
        </form>
      )}
      {p.tests.map((x) => (
        <article key={x.id}>
          Attempt {x.attemptNumber} · {local(x.startsAt)} ·{" "}
          {x.result ?? "Scheduled"}{" "}
          {staff &&
            !x.result &&
            ["pass", "fail"].map((result) => (
              <button
                key={result}
                className={button}
                disabled={busy}
                onClick={() => {
                  if (confirm("Record " + result + "?"))
                    void run(async () => {
                      await api("rto-tests/result", {
                        studentId,
                        id: x.id,
                        result,
                      });
                      reload();
                    });
                }}
              >
                {result}
              </button>
            ))}
        </article>
      ))}
    </section>
  );
}
