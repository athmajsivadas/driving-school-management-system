import test from "node:test";
import assert from "node:assert/strict";
import config from "../next.config.mjs";
test("page and API responses reject framing without blocking form submission to self",async()=>{
 const [rule]=await config.headers();
 assert.equal(rule.source,"/:path*");
 const headers=Object.fromEntries(rule.headers.map(h=>[h.key,h.value]));
 assert.match(headers["Content-Security-Policy"],/frame-ancestors 'none'/);
 assert.match(headers["Content-Security-Policy"],/form-action 'self'/);
 assert.doesNotMatch(headers["Content-Security-Policy"],/unsafe-inline/);
 assert.equal(headers["Strict-Transport-Security"],"max-age=31536000");
});
