import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId, type transaction } from "../src/lib/db";
import { inviteLearner } from "../src/features/enrollment/accounts";

test("only staff can provision a new learner, retry delivery and preserve existing accounts", async () => {
  const db = await fixture();
  try {
    const run: typeof transaction = (work) =>
      db.transaction((tx) => work((s, p) => tx.query(s, p)));
    await db.exec(
      "create table auth.users(id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb, email_confirmed_at timestamptz, deleted_at timestamptz, encrypted_password text)",
    );
    const { id, student_id } = (
      await db.query<{ id: string; student_id: string }>(
        "select id,student_id from enrollments limit 1",
      )
    ).rows[0];
    await db.query(
      "update students set profile_id=null,email=null where id=$1",
      [student_id],
    );
    const invite = (retry = false) =>
      inviteLearner(
        run,
        demoId,
        id,
        async (email, nonce) => {
          assert.equal(email, "fictional@example.invalid");
          if (nonce)
            await db.query(
              "insert into auth.users(email,raw_user_meta_data) values($1,$2)",
              [email, JSON.stringify({ firstgear_signup: nonce })],
            );
        },
        retry,
      );
    await assert.rejects(invite(), /EMAIL_REQUIRED/);
    await db.query(
      "update students set email='Fictional@example.invalid' where id=$1",
      [student_id],
    );
    await assert.rejects(
      inviteLearner(run, demoId, id, async () => {
        throw Error("DELIVERY");
      }),
      /DELIVERY/,
    );
    assert.equal(await invite(true), "sent");
    const user = (
      await db.query<{ id: string }>(
        "select u.id from auth.users u join profiles p on p.id=u.id join students s on s.profile_id=u.id where p.role='learner'",
      )
    ).rows[0];
    await assert.rejects(
      inviteLearner(run, user.id, id, async () => assert.fail(), true),
      /DENIED/,
    );
    assert.equal(await invite(), "linked");
    assert.equal(await invite(true), "sent");
    await db.exec(
      "update auth.users set email_confirmed_at=now(),encrypted_password='fictional'",
    );
    assert.equal(await invite(true), "linked");
    await db.query("update students set profile_id=null where id=$1", [
      student_id,
    ]);
    assert.equal(await invite(true), "conflict");
    await db.exec("delete from auth.users");
    assert.equal(
      await inviteLearner(run, demoId, id, async (email) => {
        await db.query("insert into auth.users(email) values($1)", [email]);
      }),
      "conflict",
    );
  } finally {
    await db.close();
  }
});
