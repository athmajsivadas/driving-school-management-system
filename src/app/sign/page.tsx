"use client";
import { useRef, useState, useEffect } from "react";
import {
  SignaturePad,
  signatureFile,
} from "@/features/enrollment/SignaturePad";
import { panel, primary, useAction } from "@/features/students/ui";
import { rupees } from "@/features/courses/catalogue";

type Agreement = {
  name: string;
  course: string;
  pricePaise: number;
  lessons: number;
  minutes: number;
  benefits: string;
};
// Send the signing link token with the request so the server can identify the enrollment.
async function request(token: string, blob?: Blob) {
  const form = new FormData();
  form.set("token", token);
  if (blob) {
    form.set("consent", "yes");
    form.set("signature", blob, "signature.png");
  }
  const res = await fetch("/api/documents/sign", {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  const response = await res.json();
  if (!res.ok) throw Error(response.error.message);
  return response.data;
}
// This page lets a learner open a signing link, draw a signature and submit it from the same device.
export default function Sign() {
  const token = useRef("");
  const pad = useRef<HTMLCanvasElement | null>(null);
  const [terms, setTerms] = useState<Agreement>();
  const [error, fail] = useState("");
  const [done, finish] = useState(false);
  const { run, busy, notice } = useAction();
  useEffect(() => {
    token.current ||= window.location.hash.slice(1);
    history.replaceState(null, "", location.pathname);
    request(token.current)
      .then(setTerms)
      .catch((e) => fail(e.message));
  }, []);
  return (
    <div className="mx-auto max-w-lg space-y-5 p-5 text-slate-900">
      <p className="font-semibold">FirstGear · Pune</p>
      <h1 className="text-2xl font-semibold">Enrollment agreement</h1>
      {done ? (
        <p role="status">Signature saved. You can close this page.</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !terms ? (
        <p>Checking link…</p>
      ) : (
        <form
          className={panel}
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await request(token.current, await signatureFile(pad.current));
              finish(true);
            }, "");
          }}
        >
          <h2 className="text-xl font-semibold">{terms.name}</h2>
          <p>
            {terms.course} · {rupees(terms.pricePaise)}
          </p>
          <p>
            {terms.lessons} {terms.lessons === 1 ? "lesson" : "lessons"} of {terms.minutes} minutes
          </p>
          <p>{terms.benefits}</p>
          <label>
            <input type="checkbox" required /> I confirm my enrollment details
            and agree to the course fee.
          </label>
          <SignaturePad
            onChange={(v) => {
              pad.current = v;
            }}
          />
          {notice}
          <button className={primary} disabled={busy}>
            Save signed enrollment
          </button>
        </form>
      )}
    </div>
  );
}
