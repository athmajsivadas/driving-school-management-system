import { test } from "node:test";
import assert from "node:assert/strict";
import { accepts, phone } from "../src/lib/numeric";
import { student, blank } from "../src/features/students/model";
import { schemas } from "../src/features/finance/api.server";
import { paise } from "../src/features/finance/ledger";
test("reject invalid input as a whole, including pasted scientific notation", () => {
  for (const kind of ["phone", "money", "litres", "integer"] as const) {
    for (const value of ["e", "1e3", "abc", "1a2", "₹20", "Infinity", "1..1"])
      assert.equal(accepts(kind, value), false);
  }
  assert.ok(accepts("money", "100.05"));
  assert.ok(!accepts("money", "100.005"));
  assert.ok(accepts("litres", "1.005"));
  assert.ok(!accepts("integer", "3.2"));
  assert.equal(paise("19.99"), 1999);
  assert.throws(() => paise("1e3"));
});
test("phone normalization and emergency contact validation", () => {
  assert.equal(phone.parse("+91 98765-43210"), "+919876543210");
  for (const value of [
    "123456789",
    "1234567890123456",
    "abcdefghijk",
    "1+1234567890",
    "1234567890-",
  ])
    assert.ok(!phone.safeParse(value).success);
  const record = { ...blank, name: "Test", phone: "0123456789" };
  assert.ok(student.safeParse(record).success);
  assert.ok(
    !student.safeParse({ ...record, emergencyContact: "abcdef" }).success,
  );
});
test("numeric API values must have correct type, precision, range and units", () => {
  const fuel = {
    vehicleId: crypto.randomUUID(),
    filledAt: new Date().toISOString(),
    litres: 2.125,
    odometer: 1000,
    amountPaise: 20000,
  };
  assert.ok(schemas.fuel.safeParse(fuel).success);
  for (const bad of [
    { litres: "1e2" },
    { litres: 0 },
    { litres: 1.1111 },
    { odometer: -1 },
    { odometer: 1.5 },
    { amountPaise: "300" },
    { amountPaise: 0.1 },
  ])
    assert.ok(!schemas.fuel.safeParse({ ...fuel, ...bad }).success);
});
