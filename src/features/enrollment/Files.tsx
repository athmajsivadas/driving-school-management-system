"use client";
import { useRef, useState, type PointerEvent } from "react";
import { kinds } from "./documents";
import { rupees } from "../courses/catalogue";
import { local, api, type Profile } from "../students/client";
import { Field, primary, panel, button, useAction } from "../students/ui";
export function Files({
  profile,
  staff,
  reload,
}: {
  profile: Profile;
  staff: boolean;
  reload: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    drawn = useRef(false);
  const [kind, choose] = useState<string>(kinds[0]);
  const [selected, select] = useState("");
  const agreement =
    profile.enrollments.find((n) => n.id === selected) ??
    profile.enrollments[0];
  const { run, busy, notice } = useAction(),
    studentId = profile.student.id;
  function draw(e: PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      ctx = c.getContext("2d")!,
      r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) * c.width) / r.width,
      y = ((e.clientY - r.top) * c.height) / r.height;
    if (e.type === "pointerdown") {
      c.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (c.hasPointerCapture(e.pointerId)) {
      ctx.lineWidth = 3;
      ctx.lineTo(x, y);
      ctx.stroke();
      drawn.current = true;
    }
  }
  function clear() {
    canvas.current?.getContext("2d")?.clearRect(0, 0, 720, 240);
    drawn.current = false;
  }
  return (
    <section className={panel}>
      <h2 className="text-2xl font-semibold">Private documents</h2>
      {notice}
      {profile.enrollments.length > 1 && (
        <Field label="Enrollment agreement">
          <select
            value={agreement?.id}
            onChange={(e) => {
              clear();
              select(e.target.value);
            }}
          >
            {profile.enrollments.map((n) => (
              <option key={n.id} value={n.id}>
                {n.terms.name} · {n.id.slice(-5)}
              </option>
            ))}
          </select>
        </Field>
      )}
      <ul>
        {kinds.map((k) => {
          const item = profile.documents.find(
            (d) =>
              d.kind === k &&
              (k !== "Signature" || d.enrollmentId === agreement?.id),
          );
          return (
            <li
              className="flex flex-wrap justify-between gap-2 border-b py-2"
              key={k}
            >
              {k}
              <span
                className={
                  item?.verifiedAt ? "text-emerald-800" : "text-slate-600"
                }
              >
                {item?.verifiedAt
                  ? "Verified"
                  : item
                    ? "Pending review"
                    : k === "Learner licence" && !profile.student.hasLL
                      ? "When issued"
                      : "Missing"}
              </span>
            </li>
          );
        })}
      </ul>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            body = new FormData(form);
          body.set("studentId", studentId);
          void run(async () => {
            if (kind === "Signature") {
              if (!profile.enrollments.length)
                throw Error("Enroll before signing.");
              body.set("enrollmentId", agreement.id);
              if (!drawn.current) throw Error("Sign inside the box first.");
              const blob = await new Promise<Blob | null>((resolve) =>
                canvas.current!.toBlob(resolve),
              );
              if (!blob) throw Error("Please sign again.");
              body.set("file", blob, "signature.png");
            }
            await api("documents", body);
            clear();
            form.reset();
            choose(kinds[0]);
            reload();
          });
        }}
      >
        <Field label="Document type">
          <select
            name="kind"
            value={kind}
            onChange={(e) => {
              clear();
              choose(e.target.value);
            }}
          >
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        {kind === "Signature" ? (
          <>
            <p>
              Sign to confirm enrollment for {profile.student.name} ·{" "}
              {agreement?.terms.name ?? "pending course"}
              {agreement && (
                <span className="block">
                  {rupees(agreement.pricePaise)} · {agreement.practicalCount}{" "}
                  lessons of {agreement.terms.durationMinutes} minutes ·{" "}
                  {agreement.terms.benefits}
                </span>
              )}
            </p>
            <label>
              <input type="checkbox" required key={agreement?.id} />I confirm
              these enrollment details and agree to the course fee.
            </label>
            <canvas
              aria-label="Sign enrollment here"
              width={720}
              height={240}
              className="w-full touch-none rounded-xl border border-slate-400"
              ref={canvas}
              onPointerDown={draw}
              onPointerMove={draw}
            />
            <button className={button} type="button" onClick={clear}>
              Clear
            </button>
          </>
        ) : (
          <Field label="PDF, JPEG or PNG · up to 5 MB">
            <input
              type="file"
              required
              name="file"
              accept=".pdf,.jpg,.jpeg,.png"
            />
          </Field>
        )}
        <button className={primary} disabled={busy}>
          Upload privately
        </button>
      </form>
      {profile.documents.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center gap-3">
          <button
            className={button}
            onClick={() =>
              void run(async () => {
                const link = await api<{ signedUrl: string }>(
                  "documents/download",
                  { studentId, id: d.id },
                );
                window.location.assign(link.signedUrl);
              }, "")
            }
          >
            {d.kind} · {local(d.createdAt)}{" "}
            {d.enrollmentId && " · " + d.enrollmentId.slice(-5)}
          </button>
          {d.verifiedAt ? "Verified" : "Pending verification"}
          {staff && !d.verifiedAt && (
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api("documents/verify", { studentId, id: d.id });
                  reload();
                })
              }
            >
              Verify
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
