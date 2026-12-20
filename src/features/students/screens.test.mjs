// Run with node --import tsx in isolated DOM test tooling, never in production.
import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
import React from "react";
const UploadForm = globalThis.FormData;
const win = new JSDOM("<html><body></body></html>", { url: "http://localhost" })
  .window;
for (const key of [
  "window",
  "document",
  "HTMLElement",
  "Node",
  "FormData",
  "navigator",
])
  Object.defineProperty(globalThis, key, {
    value: win[key],
    configurable: true,
  });
Object.assign(globalThis, {
  React,
  confirm: () => true,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
});
const { render, screen, fireEvent, waitFor, cleanup } =
  await import("@testing-library/react");
const { Intake } = await import("../enquiries/Intake.tsx");
const { Dashboard } = await import("../student-dashboard/Dashboard.tsx");
const { routes } = await import("./api.server.ts");
const { db, staff, call, run } =
  await import("../enrollment/proposal.test.mjs");
let actor = staff;
const objects = new Map();
const handle = routes({
  privateFiles: {
    upload: async (path, file) => {
      objects.set(path, file);
      return { error: null };
    },
    createSignedUrl: async (path, seconds) => ({
      data: { signedUrl: "https://example.invalid/" + seconds },
      error: null,
    }),
  },
  session: async () => actor,
  rpc: async (_, args) => {
    try {
      return {
        data: await call(args.op, args.body, args.actor, args.request_key_in),
        error: null,
      };
    } catch (e) {
      return { error: { message: e.message } };
    }
  },
});
globalThis.fetch = (path, init) =>
  handle(new Request("http://localhost" + path, init));
let receipt;
render(React.createElement(Intake, { onEnrolled: (r) => (receipt = r) }));
const click = async (text) => fireEvent.click(await screen.findByText(text));
await click("Register New Student");
const change = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
change("Name", "Fictional student");
change("Date of birth", "2000-01-01");
change("Guardian name", "Example Parent");
change("Guardian relationship", "Father");
change("Guardian phone", "0000000009");
change("Phone", "0000000001");
change(
  "Course and vehicle",
  (await call("directory")).courses.find((c) => c.name === "Car Learner").id,
);
await click("Save enquiry");
await screen.findByText("Review");
const pending = (await call("directory")).students.find(s => s.name === "Fictional student");
cleanup();
const { Admissions } = await import("./Admissions.tsx");
win.scrollTo = () => {};
render(React.createElement(Admissions, { enrolled: r => (receipt = r), book: () => {} }));
await click("Fictional student");
await click("Documents");
change("Document type", "Signature");
await screen.findByText(/Enrollment required before signing/);
assert.equal(screen.queryByLabelText("Sign enrollment here"), null);
assert.equal(screen.queryByText("Save signed enrollment"), null);
await click("Continue enrollment");
await click(/Review Car Learner/);
// The legacy proposal fixture can return an enquiry without a saved birth date.
if (screen.queryByText("Save enquiry")) {
  change("Date of birth", "2000-01-01");
  await click("Save enquiry");
}
await click("Review");
await click("Enroll student");
await waitFor(() => assert.equal(receipt?.availableCredits, 20));
assert.equal(receipt.studentId, pending.id);
cleanup();
const learner = crypto.randomUUID();
await run("insert into profiles(id,role) values($1,'learner')", [learner]);
await run("update students set profile_id=$1 where id=$2", [
  learner,
  receipt.studentId,
]);
actor = learner;
render(
  React.createElement(Dashboard, {
    studentId: receipt.studentId,
    staff: false,
    book: () => {},
  }),
);
await screen.findByText("Welcome, Fictional student");
await click(/Study road signs/);
await click("Reveal");
await screen.findByText("Stop");
change("Practice topic", "Road signs");
await click(/Start or resume/);
await waitFor(() => assert.equal(screen.getAllByRole("radio").length, 30));
fireEvent.click(screen.getAllByRole("radio")[0]);
await click("Submit answers");
await screen.findByText(/Score \d+ \/ 10/);
await click("Review answers");
await screen.findByText(/Road signs · \d+\/10/);
await click("Documents");
await screen.findByText("Private documents");
change("Document type", "Signature");
await screen.findByLabelText("Sign enrollment here");
assert.equal(screen.getByText("Save signed enrollment").disabled, false);
assert.equal(screen.queryByText("Continue enrollment"), null);
cleanup();
const upload = async (studentId, enrollmentId) => {
  const form = new UploadForm();
  form.set("studentId", studentId);
  form.set("enrollmentId", enrollmentId);
  form.set("kind", "Signature");
  form.set("consent", "yes");
  form.set(
    "file",
    new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
      type: "image/png",
    }),
  );
  return handle(new Request("https://example.invalid/api/documents", {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: form,
  }));
};
assert.equal(
  (await upload(crypto.randomUUID(), receipt.enrollmentId)).status,
  403,
);
assert.equal(
  (await upload(receipt.studentId, crypto.randomUUID())).status,
  422,
);
assert.equal(objects.size, 0);
const signed = await upload(receipt.studentId, receipt.enrollmentId);
assert.equal(signed.status, 200);
assert.equal(objects.size, 1);
const doc = (await signed.json()).data;
const postDoc = async (action) =>
  fetch("/api/documents/" + action, {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ id: doc.id, studentId: receipt.studentId }),
  });
assert.equal((await postDoc("verify")).status, 403);
assert.equal(
  (await (await postDoc("download")).json()).data.signedUrl,
  "https://example.invalid/60",
);
actor = staff;
assert.equal((await postDoc("verify")).status, 200);
actor = null;
assert.equal((await fetch("/api/enquiries")).status, 401);
const {Timeline}=await import("../licence/Timeline.tsx");
for(const [staffMode,result,show] of [[true,"fail",true],[true,null,false],[false,"fail",false]]) {
  cleanup();
  const profile={student:{id:receipt.studentId,name:"Test"},documents:[],lessons:[],enrollments:[],
    licence:{id:"old",issuedOn:"2025-01-01",stage:"Further training"},
    tests:[{licenceId:"old",id:"attempt",result,attemptNumber:1,startsAt:"2025-02-10T04:00Z"}]};
  render(React.createElement(Timeline,{profile,staff:staffMode}));
  assert.equal(Boolean(screen.queryByText("Record renewed licence")),show);
  if(show) assert.equal(screen.getByLabelText("LL issued on").value,"");
}
cleanup();
// The proposal fixture changes Car + Licence to 22 x 50. Render its revised terms too.
const {default:Sign}=await import("../../app/sign/page.tsx");
const {signing}=await import("../enrollment/signing.server.ts");
Object.assign(globalThis,{history:win.history,location:win.location});
for (const [course,minutes,count] of [["Two-Wheeler",30,10],["Car Learner",45,20],["Car + Licence",50,22],["Refresher",60,1]]) {
  cleanup();
  const {rows:[terms]}=await db.query("select to_jsonb(c) terms,price_paise,practical_count,duration_minutes from courses c where name=$1",[course]);
  const mockQuery=async()=>({rows:[{...terms,name:"Test learner"}]});
  const preview=await signing(mockQuery,"test");
  globalThis.fetch=async()=>Response.json({data:preview});
  render(React.createElement(Sign));
  await screen.findByText(count+" "+(count===1?"lesson":"lessons")+" of "+minutes+" minutes");
  assert.ok(screen.getByText(t=>t.startsWith(course+" ·")));
}
cleanup();
await db.close();
win.close();
console.log(
  "Intake, enrollment, student dashboard, practice, documents tab and signed-out checks passed",
);
