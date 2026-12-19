"use client";
import { allowedSize } from "./documents";
import { SignaturePad, signatureFile } from "./SignaturePad";
import { useRef, useState } from "react";
import { kinds } from "./documents";
import { rupees } from "../courses/catalogue";
import { local, api, type Profile } from "../students/client";
import { Field, primary, panel, button, useAction } from "../students/ui";
// Collect proof documents and signatures for the selected learner and enrollment.
export function Files({
  profile,
  resumeEnrollment,
  staff,
  reload,
}: {
  profile: Profile;
  resumeEnrollment?: () => void;
  staff: boolean;
  reload: () => void;
}) {
  const signature = useRef<HTMLCanvasElement | null>(null);
  const [inviteUrl, setInvite] = useState("");
  function clear() {
    signature.current = null;
    setInvite("");
  }
  const [kind, choose] = useState<string>(kinds[0]);
  const [selected, select] = useState("");
  const agreement =
    profile.enrollments.find((n) => n.id === selected) ??
    profile.enrollments[0];
  const { run, busy, notice } = useAction(),
    studentId = profile.student.id;
  const collected = profile.documents.some(
    (d) =>
      d.kind === kind &&
      (kind !== "Signature" || d.enrollmentId === agreement?.id),
  );
  return (
    <section className={panel}>
      <h2 className="text-2xl font-semibold">Private documents</h2>
      <p>
        Proofs and photos are shared across this learner’s courses. Sign each
        enrollment separately.
      </p>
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
                    : k === "Signature" && !agreement
                      ? "Awaiting enrollment"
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
              const blob = await signatureFile(signature.current);
              body.set("consent", "yes");
              body.set("file", blob, "signature.png");
            }
            const upload = body.get("file");
            if (!upload || typeof upload === "string" || !allowedSize(upload.size))
              throw Error("Select a non-empty file up to 4 MiB.");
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
        {collected ? (
          <p role="status">
            Already on file. Select the document below to download it.
          </p>
        ) : kind === "Signature" && !agreement ? (
          <div className="space-y-3 rounded-lg bg-amber-50 p-4 text-slate-900">
            <p role="status">Enrollment required before signing. A trial or enquiry has no course agreement to sign.</p>
            {staff && resumeEnrollment ? (
              <>
                <p>Choose the existing enquiry, review the course and fee, then enroll the learner. Return to Documents to sign.</p>
                <button type="button" className={button} onClick={resumeEnrollment}>Continue enrollment</button>
              </>
            ) : <p>Ask reception to complete enrollment, then refresh this page.</p>}
          </div>
        ) : kind === "Signature" ? (
          <>
            <p>
              Sign to confirm enrollment for {profile.student.name} ·{" "}
              {agreement.terms.name}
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
            <SignaturePad
              key={agreement?.id}
              onChange={(value) => {
                signature.current = value;
              }}
            />
            {staff && agreement && (
              <div className="space-y-2">
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const { token } = await api<{ token: string }>(
                        "documents/sign",
                        { enrollmentId: agreement.id },
                      );
                      setInvite(location.origin + "/sign#" + token);
                    }, "")
                  }
                >
                  Create phone signing link
                </button>
                {inviteUrl && (
                  <>
                    <p>
                      Only share with the learner. Valid for 15 minutes and one
                      signature. A new link replaces the previous one.
                    </p>
                    {location.protocol !== "https:" && (
                      <p className="text-amber-900">
                        For another device, open FirstGear over a reachable
                        HTTPS address first. Localhost links work only here.
                      </p>
                    )}
                    <input
                      aria-label="Private signing link"
                      readOnly
                      value={inviteUrl}
                      onFocus={(e) => e.target.select()}
                      className="w-full rounded border p-2"
                    />
                    <button
                      type="button"
                      className={button}
                      onClick={() =>
                        void run(
                          async () => navigator.clipboard.writeText(inviteUrl),
                          "Link copied",
                        )
                      }
                    >
                      Copy link
                    </button>
                    <button type="button" className={button} onClick={reload}>
                      Check signature status
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          <Field label="PDF, JPEG or PNG · up to 4 MiB">
            <input
              type="file"
              required
              name="file"
              accept=".pdf,.jpg,.jpeg,.png"
            />
          </Field>
        )}
        {!collected && (kind !== "Signature" || agreement) && (
          <button
            className={primary}
            disabled={busy}
          >
            {kind === "Signature"
              ? "Save signed enrollment"
              : "Upload privately"}
          </button>
        )}
      </form>
      {profile.documents.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center gap-3">
          <button
            className={button}
            onClick={() =>
              void run(async () => {
                const link = await api<Blob | { signedUrl: string }>(
                  "documents/download",
                  { studentId, id: d.id },
                );
                if (link instanceof Blob) {
                  const url = URL.createObjectURL(link);
                  const anchor = document.createElement("a");
                  anchor.href = url;
                  anchor.download =
                    "FirstGear-" +
                    d.kind +
                    "." +
                    (link.type === "application/pdf"
                      ? "pdf"
                      : link.type === "image/png"
                        ? "png"
                        : "jpg");
                  anchor.click();
                  setTimeout(() => URL.revokeObjectURL(url), 60000);
                } else window.location.assign(link.signedUrl);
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
