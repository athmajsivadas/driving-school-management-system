import test from "node:test";
import assert from "node:assert/strict";
import { demoId, fixture } from "../src/lib/db";
import { desk } from "../src/features/finance/desk";
async function setup() {
  const db = await fixture();
  const other = crypto.randomUUID();
  await db.query("insert into profiles values($1,'Other','learner')", [other]);
  const run = (body: Record<string, unknown>, actor = demoId) =>
    db.transaction((tx) => desk((s, p) => tx.query(s, p), actor, body));
  return { db, run, other };
}
test("office allocates a room once, unrelated learners cannot access the desk", async () => {
  const { db, run, other } = await setup();
  try {
    await assert.rejects(run({ action: "read" }, other), /FORBIDDEN/);
    const room = await run({
      action: "room",
      name: "Demo room",
      kind: "theory",
    });
    const view = (await run({ action: "read" })) as any;
    const shift = (
      await db.query<{ id: string; start: string }>(
        "select instructor_id id,to_char(starts_at at time zone 'Asia/Kolkata','YYYY-MM-DD\"T\"HH24:MI') start from shifts where starts_at>now() order by starts_at limit 1",
      )
    ).rows[0];
    const req = {
      action: "allocate",
      course: view.courses[0].id,
      teacher: shift.id,
      room: room.id,
      start: shift.start,
    };
    const race = await Promise.allSettled([run(req), run(req)]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
    await run({
      action: "cancelClass",
      session: ((await run({ action: "read" })) as any).sessions[0].id,
    });
    const { id } = await run(req);
    await db.query(
      "update bookings set starts_at=now()-interval '2 hours',ends_at=now()-interval '90 minutes' where id=$1",
      [id],
    );
    await db.exec("update instructors set hourly_rate_paise=30000");
    await run({ action: "attend", session: id, minutes: 25 });
    await assert.rejects(run({ action: "attend", session: id, minutes: 25 }));
    assert.equal(
      (await db.query("select actual_minutes from payroll")).rows.length,
      1,
    );
    const line = ((await run({ action: "read" })) as any).payroll[0];
    assert.equal(Number(line.pay), 12500);
    const settle = {
      action: "settle",
      teacher: line.teacher,
      month: line.month,
    };
    await db.query("update profiles set role='instructor' where id=$1", [
      other,
    ]);
    assert.equal(
      ((await run({ action: "read" }, other)) as any).payroll.length,
      0,
    );
    await assert.rejects(run(settle, other));
    await run(settle);
    await assert.rejects(run(settle));
  } finally {
    await db.close();
  }
});

test("private vehicle papers require verification and restrict vehicle eligibility", async () => {
  const { db, other, run } = await setup();
  try {
    const vehicle = ((await run({ action: "read" })) as any).vehicles[0].id;
    const input = {
      action: "paper",
      vehicle,
      kind: "RC",
      expires: "2020-01-01",
      file: new File(["%PDF-fiction"], "demo.pdf", { type: "application/pdf" }),
    };
    await assert.rejects(run({ ...input, file: new File(["bad"], "bad") }));
    const { id } = await run(input);
    await assert.rejects(run({ action: "download", paper: id }, other));
    await run({ action: "verify", paper: id });
    assert.equal(
      (
        await db.query<any>(
          "select vehicle_eligible(vehicle_type,ops,now()) ok from vehicles where id=$1",
          [vehicle],
        )
      ).rows[0].ok,
      false,
    );
    assert.equal(
      (
        await db.query<{ d: string }>(
          "select ops->>'paperLimit' d from vehicles where id=$1",
          [vehicle],
        )
      ).rows[0].d,
      input.expires,
    );
  } finally {
    await db.close();
  }
});

test("movement attribution uses non-overlapping intervals and rejects learners", async () => {
  const { run, db, other } = await setup();
  try {
    const vehicle = ((await run({ action: "read" })) as any).vehicles[0].id;
    const payload = {
      action: "movement",
      vehicle,
      driver: demoId,
      start: "2025-01-01T08:00",
      end: "2025-01-01T09:00",
      purpose: "pickup",
    };
    await assert.rejects(run(payload, other));
    const interval = (await run(payload)).id;
    await assert.rejects(run(payload));
    await db.query(
      "insert into fleet_events(vehicle_id,category,incurred_on,amount_paise,details) values($1,'fine','2025-01-01',100,$2)",
      [vehicle, JSON.stringify({ occurredAt: "2025-01-01T08:15:00+05:30" })],
    );
    const fine = ((await run({ action: "read" })) as any).fines[0].id;
    await run({ action: "assignFine", interval, fine, bearer: "school" });
    assert.equal(((await run({ action: "read" })) as any).fines.length, 0);
  } finally {
    await db.close();
  }
});

import { application } from "../src/features/licence/application";
test("application distinguishes absent evidence from verified records", () => {
  const lines = application({
    student: { name: "Demo" },
    documents: [{ kind: "ID proof", verifiedAt: "2026-01-01" }],
  } as any);
  assert.ok(lines.includes("ID proof - verified"));
  assert.ok(lines.includes("Photograph - missing"));
});

const identity = {
  action: "identity",
  name: "Demo",
  address: "Demo road",
  gstin: "000000000000000",
  state: "MH",
  sac: "123456",
  warn: "yes",
};
test("identity is owner only and validated", async () => {
  const { db, run, other } = await setup();
  try {
    await db.query("update profiles set role='staff' where id=$1", [other]);
    await assert.rejects(run(identity, other));
    await assert.rejects(run({ ...identity, state: "" }));
    await run(identity);
    assert.match(
      ((await run({ action: "read" })) as any).business[0].label,
      /Demo road/,
    );
  } finally {
    await db.close();
  }
});

const bill = {
  action: "issue",
  destination: "MH",
  courseBps: 0,
  service: "0.05",
  serviceBps: 1000,
  government: "100",
};
test("invoice sequence survives rollback, retry and split GST rounding", async () => {
  const { db, run } = await setup();
  try {
    await run(identity);
    const courses = ((await run({ action: "read" })) as any).courses;
    await db.exec(
      "begin; insert into invoices(enrollment_id,items) select id,'[]' from enrollments limit 1; rollback",
    );
    const attempts = await Promise.allSettled([
      run({ ...bill, course: courses[0].id }),
      run({ ...bill, course: courses[0].id }),
    ]);
    assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
    await run({ ...bill, course: courses[1].id, destination: "KA" });
    const rows = (
      await db.query<any>(
        "select series_number,items from invoices order by series_number",
      )
    ).rows;
    assert.match(rows[0].series_number, /\/1$/);
    assert.match(rows[1].series_number, /\/2$/);
    assert.equal(rows[0].items[1].cgst, 1);
    assert.equal(rows[1].items[1].igst, 1);
    assert.equal(rows[1].items[2].taxPaise, 0);
  } finally {
    await db.close();
  }
});

import { queries } from "../src/features/finance/database";
import { totals } from "../src/features/finance/ledger";
test("refunds serialize, paid bills cannot be voided, full credit preserves original", async () => {
  const { db, run, other } = await setup();
  try {
    await run(identity);
    const invoice = (
      await run({
        ...bill,
        course: ((await run({ action: "read" })) as any).courses[0].id,
      })
    ).id;
    await db.query(
      "insert into payments(invoice_id,received_by,amount_paise,method) values($1,$2,100,'cash')",
      [invoice, demoId],
    );
    const req = {
      action: "correct",
      invoice,
      kind: "refund",
      amount: "1",
      method: "cash",
      reason: "Demo",
    };
    await assert.rejects(run(req, other));
    await assert.rejects(run({ ...req, kind: "void" }));
    assert.equal(
      (await Promise.allSettled([run(req), run(req)])).filter(
        (r) => r.status === "fulfilled",
      ).length,
      1,
    );
    await run({ ...req, kind: "credit" });
    const invoices = await db.transaction((tx) =>
      queries((s, p) => tx.query(s, p)).invoices(invoice),
    );
    assert.equal(totals(invoices[0]).outstandingPaise, 0);
    assert.equal(
      (await db.query("select * from invoices where items<>'[]'")).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});

test("instalments allocate odd paise once and warn only authorized staff", async () => {
  const { db, run, other } = await setup();
  try {
    await run(identity);
    const invoice = (
      await run({
        ...bill,
        course: ((await run({ action: "read" })) as any).courses[0].id,
      })
    ).id;
    const req = {
      action: "plan",
      invoice,
      first: "2026-01-01",
      final: "2026-01-10",
    };
    await assert.rejects(run({ ...req, final: req.first }));
    await run(req);
    const dues = (
      await db.query<any>("select * from firstgear_private.dues where id=$1", [
        invoice,
      ])
    ).rows;
    assert.equal(dues.length, 2);
    assert.equal(
      Number(dues[0].amount) + Number(dues[1].amount),
      Number(dues[0].total),
    );
    const check = { action: "balance", student: dues[0].student_id };
    assert.equal((await run(check)).data, true);
    await assert.rejects(run(check, other));
  } finally {
    await db.close();
  }
});

test("dues reminder deduplicates by learner and invoice", async () => {
  const { run, db, other } = await setup();
  try {
    await run(identity);
    const course = ((await run({ action: "read" })) as any).courses[0].id;
    await db.query(
      "update students set profile_id=$1 where id=(select student_id from enrollments where id=$2)",
      [other, course],
    );
    const invoice = (await run({ ...bill, course })).id;
    const payload = { action: "remind", invoice };
    await assert.rejects(run(payload, other));
    await run(payload);
    await assert.rejects(run(payload));
  } finally {
    await db.close();
  }
});

import { report, period } from "../src/features/analytics/report";
test("IST month aggregates exclude government fees and handle empty denominators", () => {
  const date = "2027-01-01",
    issuedAt = "2026-12-31T18:30:00Z";
  const m = {
    invoices: [
      {
        issuedAt,
        course: "Car",
        payments: [{ receivedAt: issuedAt, method: "upi", amountPaise: 100 }],
        items: [
          { kind: "course", amountPaise: 500, taxPaise: 50 },
          { kind: "government", amountPaise: 200, taxPaise: 0 },
        ],
      },
    ],
    payrollLines: [{ date, amount: 10000 }],
    expenses: [
      {
        sourceId: "1",
        category: "fine",
        vehicleId: "Car",
        incurredOn: date,
        amountPaise: 200,
      },
    ],
    drives: [{ date, vehicle: "Car" }],
    usage: [],
    enquiries: [],
    enrollments: [],
    attempts: [],
    teaching: [],
    breakdowns: [],
  };
  const result = report(m as any, period(date, "Month"), date);
  assert.equal(result.summary["Payroll (INR)"], 100);
  assert.equal(result.charts["Cost per completed drive (INR)"][0].value, 2);
  assert.equal(result.charts["School charges by category (INR)"].length, 1);
  assert.equal(result.summary["First-attempt passes (%)"], null);
  assert.throws(() => report(m as any, "2027-02-01", date));
});

import { readShare } from "../src/features/analytics/sharing";
test("aggregate snapshot hides identities, rejects unrelated creation, revoked, limited and expired links", async () => {
  const { run, db, other } = await setup();
  try {
    const payload = {
      action: "share",
      from: "2026-01-01",
      to: "2026-12-31",
      hours: 1,
    };
    await assert.rejects(run(payload, other));
    const { id, link } = await run(payload);
    const read = () =>
      db.transaction((tx) =>
        readShare((s, p) => tx.query(s, p), link.split("#")[1]),
      );
    assert.deepEqual(Object.keys(await read()).sort(), [
      "from",
      "summary",
      "to",
    ]);
    await db.exec(
      "update firstgear_private.shares set hits=30,minute=date_trunc('minute',now())",
    );
    assert.equal(await read(), null);
    await db.exec("update firstgear_private.shares set hits=0,expires=now()");
    assert.equal(await read(), null);
    await db.exec(
      "update firstgear_private.shares set expires=now()+interval '1 hour'",
    );
    await assert.rejects(run({ action: "revoke", link: id }, other));
    await run({ action: "revoke", link: id });
    assert.equal(await read(), null);
  } finally {
    await db.close();
  }
});

import { billingSummary } from "../src/features/students/billing";
test("a guardian can read only linked bills and staff cannot execute owner commands", async () => {
  const { db, other, run } = await setup();
  try {
    await run(identity);
    const course = ((await run({ action: "read" })) as any).courses[0].id;
    await run({ ...bill, course });
    const id = (
      await db.query<{ student_id: string }>(
        "select student_id from enrollments where id=$1",
        [course],
      )
    ).rows[0].student_id;
    await db.query("update profiles set role='guardian' where id=$1", [other]);
    const read = () =>
      db.transaction((tx) =>
        billingSummary((s, p) => tx.query(s, p), other, id),
      );
    assert.equal((await read()).invoiceCount, 0);
    await db.query(
      "insert into guardian_links(guardian_id,student_id) values($1,$2)",
      [other, id],
    );
    assert.equal((await read()).invoiceCount, 1);
    await db.query("update profiles set role='staff' where id=$1", [other]);
    for (const action of [
      "identity",
      "correct",
      "share",
      "revoke",
      "settle",
      "attend",
    ])
      await assert.rejects(run({ action }, other));
    assert.equal("payroll" in (await run({ action: "read" }, other)), false);
  } finally {
    await db.close();
  }
});

import { overview } from "../src/features/finance/overview";
test("owner report reconciles raw bills, receipts, fleet, teaching, enquiries and decisions", async () => {
  const { db, run } = await setup();
  try {
    await run(identity);
    const course = ((await run({ action: "read" })) as any).courses[0].id;
    const invoice = (await run({ ...bill, course })).id;
    await db.query(
      "insert into payments(invoice_id,received_by,method,amount_paise) values($1,$2,'upi',1050)",
      [invoice, demoId],
    );
    await db.exec(`insert into fleet_events(vehicle_id,category,incurred_on,amount_paise,details)
 select v.id,k,now()::date,100,d::jsonb from (select id from vehicles limit 1)v cross join (values('fuel','{}'),('fine','{"bearer":"school"}'),('fine','{"bearer":"driver"}'))t(k,d);
 with lesson as (insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at,status,actual_minutes)
 select e.id,e.student_id,i.id,f.vehicle_id,now()-interval '1 hour',now(),'completed',30 from enrollments e cross join instructors i cross join fleet_events f limit 1 returning *)
 insert into payroll(booking_id,instructor_id,actual_minutes,rate_paise) select id,instructor_id,actual_minutes,30000 from lesson;
 with l as (insert into licences(student_id,stage) select student_id,'Issued' from enrollments limit 1 returning *),
 b as (insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind,status) select l.student_id,v.id,now()-interval '3 hours',now()-interval '2 hours','rto','completed' from l cross join vehicles v limit 1 returning id)
 insert into rto_tests(licence_id,booking_id,attempt_number,result,decided_at) select l.id,b.id,1,'pass',now() from l,b;`);
    await db.query(
      "insert into breakdowns(vehicle_id,reported_by,details,outcome) select vehicle_id,$1,'{}','{}' from fleet_events limit 1",
      [demoId],
    );
    const data = await db.transaction((tx) =>
      overview((s, p) => tx.query(s, p), { id: demoId, role: "admin" }, true),
    );
    if (data.role !== "admin") throw Error("Owner unavailable");
    const { summary, charts } = report(
      data.metrics,
      "2000-01-01",
      "2099-12-31",
    );
    const raw = (
      await db.query<any>(`select
 (select sum((l->>'amountPaise')::int) from invoices,jsonb_array_elements(items) l where l->>'kind'<>'government') school,
 (select sum(amount_paise) from payments) receipts,
 (select sum(amount_paise) from fleet_events where category<>'fine' or details->>'bearer'='school') fleet,
 (select sum(actual_minutes*rate_paise/60) from payroll) payroll,
 (select count(*) from enrollments) joined,
 (select round(100.0*count(converted_at)/count(*),1) from enquiries) conversion`)
    ).rows[0];
    const figure = (prefix: string) =>
      Object.entries(summary).find(([k]) => k.startsWith(prefix))?.[1];
    assert.equal(figure("Payroll"), raw.payroll / 100);
    assert.equal(figure("Collections"), raw.receipts / 100);
    assert.equal(figure("School charges"), raw.school / 100);
    assert.equal(
      figure("Outstanding"),
      (Number(raw.school) + 10001 - raw.receipts) / 100,
    );
    assert.equal(figure("Fleet expenses"), raw.fleet / 100);
    assert.equal(figure("New enrollments"), Number(raw.joined));
    assert.equal(figure("Enquiry conversion"), Number(raw.conversion));
    assert.equal(figure("First-attempt"), 100);
    assert.equal(figure("Fleet utilization"), null);
    assert.equal(charts.Breakdowns[0].value, 1);
    assert.equal(charts["Cost per completed drive (INR)"][0].value, 2);
    assert.equal(charts["Teaching hours"][0].value, 0.5);
    for (const prefix of [
      "Billed by date",
      "School charges by course",
      "School charges by category",
      "Collections by method",
      "Monthly expenses",
      "Vehicle cost",
      "Running costs",
    ]) {
      const values = Object.entries(charts).find(([k]) =>
        k.startsWith(prefix),
      )![1];
      const expected = prefix.startsWith("Collections")
        ? raw.receipts
        : /^(Monthly|Vehicle|Running)/.test(prefix)
          ? raw.fleet
          : raw.school;
      assert.equal(
        Math.round(100 * values.reduce((sum, v) => sum + v.value, 0)),
        Number(expected),
      );
    }
  } finally {
    await db.close();
  }
});

import { deskRequest, sharedRequest } from "../src/features/finance/desk-http";
test("HTTP desk rejects forged role and unrelated account, public snapshot requires exact capability", async () => {
  const { db, other } = await setup();
  try {
    const tx: typeof import("../src/lib/db").transaction = (work) =>
      db.transaction((t) => work((s, p) => t.query(s, p)));
    const req = (body: string) =>
      new Request("https://example.invalid/api/desk", { method: "POST", body });
    const payload = JSON.stringify({
      action: "read",
      role: "admin",
      actor: demoId,
    });
    assert.equal(
      (await deskRequest(req(payload), async () => other, tx)).status,
      403,
    );
    assert.equal(
      (await deskRequest(req(payload), async () => demoId, tx)).status,
      200,
    );
    assert.equal(
      (
        await deskRequest(
          req(payload),
          async () => {
            throw Error();
          },
          tx,
        )
      ).status,
      401,
    );
    for (const body of ["{}", '{"action":"unknown"}', "null"]) {
      const invalid = await deskRequest(req(body), async () => other, tx);
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).error.code, "INVALID_ACTION");
    }
    const share = await deskRequest(
      req(
        JSON.stringify({
          action: "share",
          from: "2026-01-01",
          to: "2026-01-01",
          hours: 1,
        }),
      ),
      async () => demoId,
      tx,
    );
    const token = (await share.json()).link.split("#")[1];
    assert.equal((await sharedRequest(req(other), tx)).status, 404);
    assert.equal((await sharedRequest(req("0".repeat(64)), tx)).status, 404);
    assert.equal((await sharedRequest(req(token), tx)).status, 200);
    const forged = await (await sharedRequest(req(other), tx)).json();
    assert.equal(forged.error.code, "NOT_FOUND");
    await db.exec("update firstgear_private.shares set revoked=now()");
    assert.deepEqual(await (await sharedRequest(req(token), tx)).json(), forged);
  } finally {
    await db.close();
  }
});
