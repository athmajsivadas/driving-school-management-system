import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId, type Query } from "../src/lib/db";
import { execute } from "../src/features/finance/database";
import { overview } from "../src/features/finance/overview";
import { schemas } from "../src/features/finance/api.server";

test("reception registers a car, owner updates insurance and learner is denied", async () => {
  const db = await fixture();
  const run = <T>(fn: (q: Query) => Promise<T>) =>
    db.transaction((tx) => fn((s, p) => tx.query(s, p)));
  try {
    const staff = { id: crypto.randomUUID(), role: "staff" };
    const learner = { id: crypto.randomUUID(), role: "learner" };
    const admin = { id: demoId, role: "admin" };
    await db.query(
      "insert into profiles values ($1,'QA desk','staff'),($2,'QA student','learner')",
      [staff.id, learner.id],
    );
    const car = {
      registration: "QA-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
      model: "QA car",
      vehicleType: "car",
      dualControl: true,
      status: "available",
      insurance: "QA policy",
      insuranceExpiresOn: "2099-01-01",
      documentExpiresOn: "2099-01-01",
      serviceDueOn: "2099-01-01",
      odometer: 30,
      serviceDueKm: 1000,
    };
    const save = (actor: typeof staff, body: unknown) =>
      run((q) =>
        execute(
          q,
          actor,
          "vehicles",
          null,
          schemas.vehicles.parse(body),
          crypto.randomUUID(),
        ),
      );
    await assert.rejects(save(learner, car), /FORBIDDEN/);
    await save(staff, car);
    const get = async () => {
      const data = await run((q) => overview((sql,params) => {
        assert.doesNotMatch(sql,/\b(?:instructors|shifts|leaves)\b/i);
        return q(sql,params);
      }, staff));
      assert.ok(data.role === "staff");
      const vehicle = data.vehicles.find(
        (v) => v.registration === car.registration,
      );
      assert.ok(vehicle);
      return vehicle;
    };
    const { id } = await get();
    const impact=(actor:typeof staff)=>run(q=>execute(q,actor,"vehicleImpact",null,{id},crypto.randomUUID()));
    await assert.rejects(impact(learner),/FORBIDDEN/);
    assert.deepEqual(await impact(staff),[]);
    await save(admin, { ...car, id, insurance: "QA renewed" });
    assert.equal((await get()).insurance, "QA renewed");
    const before = await get();
    await assert.rejects(save(staff, { ...car, id, odometer: 1 }), {message:"ODOMETER_DECREASE"});
    assert.deepEqual(await get(),before);
    await save(staff, { ...car, id, odometer: 31 });
    assert.equal((await get()).odometer,31);
  } finally {
    await db.close();
  }
});
