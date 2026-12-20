"use client";
import { csv } from "../analytics/report";
import { useState } from "react";
type Option = {
  id: string;
  label: string;
  bucket?: string;
  amount?: number;
  due?: string;
  month?: string;
  teacher?: string;
  pay?: number;
};
function download(name: string, rows: string[][]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Desk({
  token,
  role,
  changed,
}: {
  token: string;
  role: string;
  changed: () => void;
}) {
  const [data, set] = useState<Record<string, Option[]>>({});
  const [message, say] = useState(""),
    [busy, wait] = useState(false);
  async function run(body: Record<string, unknown> | FormData) {
    wait(true);
    try {
      const post = async (payload: unknown) => {
        const multipart = payload instanceof FormData;
        const res = await fetch("/api/desk", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            ...(!multipart ? { "Content-Type": "application/json" } : {}),
          },
          body: multipart ? payload : JSON.stringify(payload),
        });
        const result = await res.json();
        if (!res.ok) throw Error(result.error.message);
        return result;
      };
      const result = await post(body);
      if (result.content) {
        const a = document.createElement("a");
        a.href = "data:" + result.media + ";base64," + result.content;
        a.download = "vehicle-document." + result.media.split("/")[1];
        a.click();
      }
      set(
        !(body instanceof FormData) && body.action === "read"
          ? result
          : await post({ action: "read" }),
      );
      if (
        body instanceof FormData ||
        !["read", "download"].includes(String(body.action))
      )
        changed();
      say(
        result.link
          ? result.id.slice(0, 8) + " / " + location.origin + result.link
          : "Updated",
      );
    } catch (e) {
      say(e instanceof Error ? e.message : "Unable to save");
    } finally {
      wait(false);
    }
  }
  function form(title: string, action: string, fields: Record<string, string>) {
    return (
      <form
        className="my-4 flex flex-wrap gap-3 items-end print:hidden"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            [
              "correct",
              "settle",
              "verify",
              "issue",
              "assignFine",
              "attend",
              "revoke",
            ].includes(action) &&
            !confirm(title + "?")
          )
            return;
          const payload = new FormData(e.currentTarget);
          payload.set("action", action);
          void run(payload.has("file") ? payload : Object.fromEntries(payload));
        }}
      >
        {Object.entries(fields).map(([name, type]) => (
          <label key={name} className="grid">
            {name}
            {type.startsWith("@") || type.includes("|") ? (
              <select name={name} required className="border p-2">
                <option value="">Choose</option>
                {(type.startsWith("@")
                  ? (data[type.slice(1)] ?? [])
                  : type.split("|").map((id) => ({ id, label: id }))
                ).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="border p-2"
                name={name}
                type={type}
                required={!["phone", "email"].includes(name)}
              />
            )}
          </label>
        ))}
        <button disabled={busy} className="rounded bg-slate-900 p-2 text-white">
          {title}
        </button>
      </form>
    );
  }
  const [bucket, filter] = useState("All"),
    [search, find] = useState("");
  const dues = (data.dues ?? []).filter(
    (d) =>
      (bucket === "All" || bucket === d.bucket) &&
      d.label.toLowerCase().includes(search.toLowerCase()),
  );
  const [month, pickMonth] = useState(
      new Date(Date.now() + 19800000).toISOString().slice(0, 7),
    ),
    [teacher, pickTeacher] = useState("");
  const teachers = data.teachers ?? [];
  const chosen = teacher || teachers[0]?.id;
  const lines = (data.payroll ?? []).filter(
    (p) => p.month === month && p.teacher === chosen,
  );
  const total = lines.reduce((sum, p) => sum + Number(p.pay), 0);
  const office = role !== "instructor",
    owner = role === "admin";
  return (
    <details
      id="records"
      className="rounded-xl bg-white text-slate-900 p-4 my-3"
      onToggle={(e) => {
        if (e.currentTarget.open) void run({ action: "read" });
      }}
    >
      <style>{`@media print {body:not([data-statement]) #records {display:none!important}}`}</style>
      <summary className="cursor-pointer font-bold">
        Classes, vehicle records and finance
      </summary>
      <p role="status" className="break-all print:hidden">
        {message}
      </p>
      {office && (
        <>
          <h2>Classes (30 minutes, IST)</h2>
          <p>
            Use a theory room for scooter road signs. Sessions use the selected
            instructor's shift.
          </p>
          {form("Register resource", "room", {
            name: "text",
            kind: "theory|simulator",
          })}
          {form("Allocate session", "allocate", {
            course: "@courses",
            teacher: "@teachers",
            room: "@rooms",
            start: "datetime-local",
          })}
          {form("Cancel session", "cancelClass", { session: "@sessions" })}
        </>
      )}
      {data.sessions?.map((s) => (
        <p key={s.id}>{s.label}</p>
      ))}
      {(owner || !office) &&
        form("Record attendance (0 = absent)", "attend", {
          session: "@sessions",
          minutes: "number",
        })}
      {office && (
        <>
          <h2>Vehicle papers</h2>
          {form("Upload private file (PDF, JPEG or PNG, 4 MiB)", "paper", {
            vehicle: "@vehicles",
            kind: "RC|Insurance|Fitness|Pollution",
            expires: "date",
            file: "file",
          })}
          {form("Download for review", "download", { paper: "@papers" })}
          {form("Verify pending document", "verify", { paper: "@papers" })}
        </>
      )}
      {office && (
        <>
          <h2>Fleet history and fines (IST)</h2>
          {data.history?.map((f) => (
            <p key={f.id}>{f.label}</p>
          ))}
          {form("Log movement", "movement", {
            vehicle: "@vehicles",
            driver: "@drivers",
            purpose: "maintenance|pickup|staff",
            start: "datetime-local",
            end: "datetime-local",
          })}
          {form("Resolve outstanding fine", "assignFine", {
            fine: "@fines",
            interval: "@intervals",
            bearer: "school|driver",
          })}
        </>
      )}
      {owner && (
        <>
          <h2>Business identity (two-letter state, GSTIN and service code)</h2>
          <p>{data.business?.[0]?.label}</p>
          {form("Save identity and RTO balance warning", "identity", {
            name: "text",
            address: "text",
            state: "text",
            gstin: "text",
            sac: "text",
            phone: "tel",
            email: "email",
            warn: "yes|no",
          })}
        </>
      )}
      {office && (
        <>
          <h2>Itemised invoice</h2>
          <p>
            Set business details first. Enter destination state code, tax rates
            in basis points and additional amounts in rupees. Use zero for
            unused lines.
          </p>
          {form("Issue course invoice", "issue", {
            course: "@courses",
            destination: "text",
            courseBps: "number",
            service: "text",
            serviceBps: "number",
            government: "text",
          })}
        </>
      )}
      {owner && (
        <>
          <h2>Corrections</h2>
          <p>
            Refund in rupees and select payout method. For full unpaid credit or
            void, enter 0. A void requires no previous payments.
          </p>
          {form("Post correction", "correct", {
            invoice: "@invoices",
            kind: "refund|credit|void",
            amount: "text",
            method: "cash|upi|card",
            reason: "text",
          })}
          {data.notes?.map((n) => (
            <p key={n.id}>{n.label}</p>
          ))}
        </>
      )}
      {office &&
        form("Schedule two equal instalments (course invoices)", "plan", {
          invoice: "@invoices",
          first: "date",
          final: "date",
        })}
      {office && (
        <>
          <h2>Outstanding instalments</h2>
          <label>
            Age in days{" "}
            <select value={bucket} onChange={(e) => filter(e.target.value)}>
              {["All", "Future", "0-7", "8-30", "31+"].map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <label>
            {" "}
            Search{" "}
            <input value={search} onChange={(e) => find(e.target.value)} />
          </label>
          <button
            onClick={() =>
              download("dues", [
                ["Invoice and learner", "Due", "Paise", "Age"],
                ...dues.map((d) => [
                  d.label,
                  d.due!,
                  String(d.amount),
                  d.bucket!,
                ]),
              ])
            }
          >
            Export dues CSV
          </button>
          {dues.map((d) => (
            <p key={d.id + d.due}>
              {d.label} ({d.bucket}){" "}
              {d.bucket !== "Future" && (
                <button
                  disabled={busy}
                  onClick={() => void run({ action: "remind", invoice: d.id })}
                >
                  Queue reminder
                </button>
              )}
            </p>
          ))}
        </>
      )}
      {(owner || !office) && (
        <section id="statement">
          <h2>
            Instructor pay / {month} /{" "}
            {teachers.find((t) => t.id === chosen)?.label}
          </h2>
          <div className="print:hidden">
            <label>
              Month{" "}
              <input
                type="month"
                value={month}
                onChange={(e) => pickMonth(e.target.value)}
              />
            </label>
            <label>
              Instructor{" "}
              <select
                value={chosen ?? ""}
                onChange={(e) => pickTeacher(e.target.value)}
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() =>
                download("pay-" + month, [
                  ["Instructor", "Lesson", "Paise"],
                  ...lines.map((l) => [
                    teachers.find((t) => t.id === chosen)!.label,
                    l.label,
                    String(l.pay),
                  ]),
                ])
              }
            >
              CSV
            </button>
            <button
              onClick={() => {
                document.body.dataset.statement = "yes";
                try {
                  window.print();
                } finally {
                  delete document.body.dataset.statement;
                }
              }}
            >
              Print / PDF
            </button>
            {owner && (
              <button
                disabled={!lines.length || busy}
                onClick={() => {
                  if (
                    confirm(
                      "Mark all unpaid lessons in this statement settled?",
                    )
                  )
                    void run({ action: "settle", month, teacher: chosen });
                }}
              >
                Settle month
              </button>
            )}
          </div>
          <style>{`@media print {body[data-statement] *{visibility:hidden} #statement,#statement *{visibility:visible!important} #statement{position:absolute;inset:0;background:white}}`}</style>
          {lines.map((l) => (
            <p key={l.id}>
              {l.label} / INR {(Number(l.pay) / 100).toFixed(2)}
            </p>
          ))}
          <strong>INR {(total / 100).toFixed(2)}</strong>
        </section>
      )}
      {owner && (
        <>
          <h2>Share an aggregate snapshot (1 to 168 hours)</h2>
          {form("Create read-only link", "share", {
            from: "date",
            to: "date",
            hours: "number",
          })}
          {form("Revoke", "revoke", { link: "@links" })}
        </>
      )}
      {/* forms */}
    </details>
  );
}
