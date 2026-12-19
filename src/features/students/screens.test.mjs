// Run with node --import tsx in isolated DOM test tooling, never in production.
import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
import React from "react";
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
const handle = routes({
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
await click("New enquiry");
const change = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
change("Name", "Fictional student");
change("Phone", "0000000001");
change(
  "Course and vehicle",
  (await call("directory")).courses.find((c) => c.name === "Car Learner").id,
);
await click("Save enquiry");
await click("Review");
await click("Enroll student");
await waitFor(() => assert.equal(receipt?.availableCredits, 20));
cleanup();
const learner = crypto.randomUUID();
await run("insert into profiles values($1,'learner')", [learner]);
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
await click(/Start or resume/);
await waitFor(() => assert.equal(screen.getAllByRole("radio").length, 30));
fireEvent.click(screen.getAllByRole("radio")[0]);
await click("Submit answers");
await screen.findByText(/Score \d+ \/ 10/);
await click("Documents");
await screen.findByText("Private documents");
cleanup();
actor = null;
assert.equal((await fetch("/api/enquiries")).status, 401);
await db.close();
win.close();
console.log(
  "Intake, enrollment, student dashboard, practice, documents tab and signed-out checks passed",
);
