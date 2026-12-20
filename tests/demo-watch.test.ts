import test from "node:test";
import assert from "node:assert/strict";
test("admin demo explains watch restrictions without allowing a booking", async () => {
  const previous = process.env.FIRSTGEAR_DEMO;
  const env = process.env as Record<string,string | undefined>;
  const mode = env.NODE_ENV;
  try {
    env.NODE_ENV = "development";
    env.FIRSTGEAR_DEMO = "1";
    const {route} = await import("../src/features/bookings/http");
    const post = (body:string) => route(new Request("http://localhost/api/waitlist",{method:"POST",body}));
    const denied = await post("{}");
    assert.equal(denied.status,403);
    assert.match((await denied.json()).error.message,/admin demo mode/);
    assert.equal((await post("{")).status,422);
  } finally {
    if (mode === undefined) delete env.NODE_ENV; else env.NODE_ENV = mode;
    if (previous === undefined) delete env.FIRSTGEAR_DEMO; else env.FIRSTGEAR_DEMO = previous;
  }
});
