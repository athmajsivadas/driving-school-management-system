import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId } from "../src/lib/db";
import { execute } from "../src/features/finance/database";
import { overview } from "../src/features/finance/overview";

test("only the owner may supply missing course tax once at invoice issue", async () => {
  const db = await fixture();
  try {
    const admin = { id: demoId, role: "admin" as const };
    const staff = { id: crypto.randomUUID(), role: "staff" as const };
    await db.query("insert into profiles values($1,'Test reception','staff')", [
      staff.id,
    ]);
    const enrollmentId = (
      await db.query<{ id: string }>(
        "select id from enrollments where not exists(select from invoices where enrollment_id=enrollments.id) limit 1",
      )
    ).rows[0].id;
    await db.query(
      "update enrollments set terms=terms-'taxBasisPoints' where id=$1",
      [enrollmentId],
    );
    const issue = (
      actor: typeof admin | typeof staff,
      taxBasisPoints?: number,
      key = crypto.randomUUID(),
    ) =>
      db.transaction((tx) =>
        execute(
          (s, p) => tx.query(s, p),
          actor,
          "invoices",
          null,
          { enrollmentId, taxBasisPoints },
          key,
        ),
      );
    const view = await overview((s, p) => db.query(s, p), staff);
    assert.ok("enrollments" in view);
    assert.ok(
      view.enrollments.some(
        (e: { id: string; needsTax?: boolean }) =>
          e.id === enrollmentId && e.needsTax,
      ),
    );
    await assert.rejects(issue(staff, 0), /FORBIDDEN/);
    await assert.rejects(issue(admin), /TAX_REQUIRED/);
    await assert.rejects(issue(admin, -1), /INVALID_INPUT/);
    const key = crypto.randomUUID();
    const bill = await issue(admin, 500, key);
    assert.deepEqual(await issue(admin, 500, key), bill);
    await assert.rejects(issue(admin, 0), /TAX_LOCKED/);
    const rows = await db.query(
      "select (terms->>'taxBasisPoints')::int rate,(items->0->>'taxBasisPoints')::int applied from enrollments e join invoices i on i.enrollment_id=e.id where e.id=$1",
      [enrollmentId],
    );
    assert.deepEqual(rows.rows, [{ rate: 500, applied: 500 }]);
  } finally {
    await db.close();
  }
});
