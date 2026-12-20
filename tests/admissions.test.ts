import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId, type Query } from "../src/lib/db";
import {
  saveDocument,
  readDocument,
} from "../src/features/enrollment/private-files";
import { invite, signing } from "../src/features/enrollment/signing.server";
import { ageOn } from "../src/features/students/model";
import { schedule } from "../src/features/bookings/service";

test("age cutoff in Pune and guardian details, reusable proof, single-use phone signing and isolation", async () => {
  const db = await fixture();
  const run = <T>(fn: (q: Query) => Promise<T>) =>
    db.transaction((tx) => fn((s, p) => tx.query(s, p)));
  const action = (
    op: string,
    body: object,
    actor = demoId,
    key: string = crypto.randomUUID(),
  ) =>
    run(
      async (q) =>
        (
          await q("select school_action($1,$2,$3,$4) v", [
            actor,
            op,
            JSON.stringify(body),
            key,
          ])
        ).rows[0].v,
    );
  try {
    const staff = crypto.randomUUID(),
      owner = crypto.randomUUID(),
      other = crypto.randomUUID();
    await db.query(
      "insert into profiles values ($1,'Office','staff'),($2,'Learner','learner'),($3,'Other','learner')",
      [staff, owner, other],
    );
    const courseId = (await action("directory", {})).courses.find(
      (c: { name: string }) => c.name === "Car Learner",
    ).id;
    const contact = {
      name: "Fictional Learner",
      phone: "0000000008",
      hasLL: true,
      hasDL: false,
      pickupLocation: "Test gate",
    };
    const lead = {
      contact,
      courseId,
      source: "Walk-in",
      vehicle: "car",
      trial: true,
      status: "New",
      timing: "Morning",
    };
    const { studentId, enquiryId } = await action("enquiry", lead, staff);
    const edit = (fields: object) =>
      action(
        "enquiry",
        {
          ...lead,
          studentId,
          id: enquiryId,
          contact: { ...contact, ...fields },
        },
        staff,
      );
    const enroll = () => action("enroll", { courseId, enquiryId }, staff);
    await assert.rejects(enroll(), /AGE_REQUIRED/);
    await assert.rejects(
      edit({ guardianPhone: "0000000000" }),
      /GUARDIAN_INCOMPLETE/,
    );
    const {
      rows: [dates],
    } = await db.query<{ today: string; adult: string; young: string }>(
      "select d::text today,(d-interval '18 years')::date::text adult,((d-interval '18 years')::date+1)::text young from (select (now() at time zone 'Asia/Kolkata')::date d) t",
    );
    assert.equal(ageOn(dates.adult, dates.today), 18);
    assert.equal(ageOn(dates.young, dates.today), 17);
    await edit({ dateOfBirth: dates.young });
    await assert.rejects(enroll(), /AGE_REQUIRED/);
    await assert.rejects(
      run((q) =>
        schedule(q, staff, "availability", {
          kind: "trial",
          studentId,
          courseId,
          date: dates.today,
        }),
      ),
      /18 or older/,
    );
    await edit({
      dateOfBirth: dates.adult,
      guardianName: "Example Parent",
      guardianRelationship: "Father",
      guardianPhone: "0000000000",
    });
    const { enrollmentId } = await enroll();
    await db.query("update students set profile_id=$1 where id=$2", [
      owner,
      studentId,
    ]);
    const profile = await action("profile", { studentId }, staff);
    assert.equal(profile.student.guardian_name, "Example Parent");
    assert.equal(profile.history[0].status, "Converted");
    const meta = {
      studentId,
      kind: "ID proof",
      enrollmentId: null,
      path: crypto.randomUUID(),
    };
    const file = Buffer.from("%PDF-1.4 synthetic fixture");
    const key = crypto.randomUUID();
    const store = () =>
      run((q) => saveDocument(q, staff, key, meta, "application/pdf", file));
    const { id } = await store();
    assert.equal((await store()).id, id);
    await assert.rejects(
      run((q) =>
        saveDocument(
          q,
          staff,
          crypto.randomUUID(),
          meta,
          "application/pdf",
          file,
        ),
      ),
      /ALREADY_COLLECTED/,
    );
    await assert.rejects(
      run((q) => readDocument(q, other, { id, studentId })),
      /DENIED/,
    );
    const download = await run((q) =>
      readDocument(q, owner, { id, studentId }),
    );
    assert.deepEqual(Buffer.from(await download.response!.arrayBuffer()), file);
    await assert.rejects(
      run((q) => invite(q, other, enrollmentId)),
      /DENIED/,
    );
    const old = await run((q) => invite(q, staff, enrollmentId));
    const { token } = await run((q) => invite(q, staff, enrollmentId));
    await assert.rejects(
      run((q) => signing(q, old.token)),
      /EXPIRED/,
    );
    const preview = await run((q) => signing(q, token));
    assert.ok('course' in preview);
    assert.equal(preview.course, "Car Learner");
    assert.equal(preview.minutes, 45);
    await assert.rejects(
      run((q) => signing(q, token, new Uint8Array(3))),
      /INVALID/,
    );
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    const {rows:[saved]} = await db.query<{terms:Record<string,unknown>}>(
      "select terms from enrollments where id=$1", [enrollmentId]);
    for (const field of ["duration_minutes", "name", "benefits"]) {
      await db.query("update enrollments set terms=$1::jsonb - $2::text where id=$3",
        [JSON.stringify(saved.terms),field,enrollmentId]);
      await assert.rejects(run(q=>signing(q,token)), /INCOMPLETE_TERMS/);
      await assert.rejects(run(q=>signing(q,token,png)), /INCOMPLETE_TERMS/);
    }
    await db.query("update enrollments set terms=$1 where id=$2",[JSON.stringify(saved.terms),enrollmentId]);
    await run((q) => signing(q, token, png));
    await assert.rejects(
      run((q) => signing(q, token, png)),
      /EXPIRED/,
    );
    await assert.rejects(
      run((q) => invite(q, staff, enrollmentId)),
      /DENIED/,
    );
    const next = await action(
      "enquiry",
      { ...lead, studentId, trial: false },
      staff,
    );
    await action("enroll", { courseId, enquiryId: next.enquiryId }, staff);
    const updated = await action("profile", { studentId }, staff);
    assert.equal(updated.enrollments.length, 2);
    assert.equal(updated.documents.length, 2);
    assert.ok(
      updated.documents.some(
        (d: { enrollmentId: string }) => d.enrollmentId === enrollmentId,
      ),
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select * from firstgear_private.document_files"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

import { allowedSize } from "../src/features/enrollment/documents";
test("document and signature payloads reserve multipart headroom",()=>{
 assert.ok(allowedSize(4194304));
 assert.ok(!allowedSize(4194305));
 assert.ok(!allowedSize(0));
});

import { stepPen } from "../src/features/enrollment/SignaturePad";
test("keyboard drawing toggles ink, stays inside the pad and releases Tab",()=>{
 const p=stepPen({x:715,y:120,down:false}," ")!;
 assert.ok(p.down);
 assert.equal(stepPen(p,"ArrowRight")?.x,719);
 assert.equal(stepPen(p,"Tab"),null);
});
