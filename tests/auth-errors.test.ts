import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../src/app/api/documents/sign/route";
import { GET } from "../src/app/api/dashboard/route";

test("missing sessions produce coded dashboard and signing errors", async () => {
  const req = new Request("http://localhost/api/documents/sign", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({enrollmentId:crypto.randomUUID()}),
  });
  for (const response of [await GET(req), await POST(req)]) {
    assert.equal(response.status,401);
    const {error} = await response.json();
    assert.equal(error.code,"AUTH");
    assert.ok(error.message);
  }
});
