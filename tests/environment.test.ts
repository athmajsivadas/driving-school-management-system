import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("deployment settings are documented and do not ship with values", () => {
  const example = readFileSync(".env.example","utf8").replaceAll("\r","");
  const docs = readFileSync("docs/DATABASE.md","utf8");
  for (const key of ["FIRSTGEAR_APP_URL","REMINDER_WEBHOOK","REMINDER_TOKEN","FIRSTGEAR_TRUSTED_IP_HEADER"]) {
    const blank = new RegExp("^# .+\\n"+key+"=$","m");
    assert.match(example,blank);
    assert.doesNotMatch(example.replace(key+"=",key+"=fiction"),blank);
  }
  for (const key of ["VERCEL","VERCEL_ENV","NODE_ENV","PGPORT","PGUSER","FIRSTGEAR_PUBLIC_CA"])
    assert.ok(docs.includes(key));
});
