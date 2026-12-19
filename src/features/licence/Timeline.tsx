"use client";
import { api, local, type Profile } from "../students/client";
import { timeline } from "./dates";
import { Field, grid, primary, button, panel, useAction } from "../students/ui";
export function Timeline({
  profile: p,
  staff,
  reload,
}: {
  profile: Profile;
  staff: boolean;
  reload: () => void;
}) {
  const { busy, notice, run } = useAction();
  const studentId = p.student.id,
    l = p.licence,
    t = l?.issuedOn ? timeline(l.issuedOn, l.expiresOn) : null;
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
  const next = p.tests[0];
  return (
    <section className={panel}>
      <h2 className="text-2xl font-semibold">
        Licence · {l?.stage ?? "Documents"}
      </h2>
      {notice}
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
      {staff && !next && (
        <form
          className={grid}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              await api("licences", {
                studentId,
                stage: f.get("stage"),
                issuedOn: f.get("issue") || null,
                expiresOn: f.get("expiry") || null,
              });
              reload();
            });
          }}
        >
          <Field label="Application stage">
            <select name="stage" defaultValue={l?.stage}>
              {["Documents", "Applied", "Issued"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="LL issued on">
            <input name="issue" type="date" defaultValue={l?.issuedOn ?? ""} />
          </Field>
          <Field label="Recorded expiry">
            <input
              type="date"
              name="expiry"
              defaultValue={l?.expiresOn ?? ""}
            />
          </Field>
          <button className={primary} disabled={busy}>
            Update licence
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
        <p>Complete additional training before booking your retest.</p>
      )}
      {staff && l && t && (!next || next.result === "fail") && (
        <form
          className={grid}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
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
