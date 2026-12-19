import test from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { poolOptions, postgresUrl } from "../src/lib/postgres.mjs";

const project = "https://example.supabase.co";
const pooler =
  "postgresql://postgres.example@region.pooler.supabase.com:5432/postgres?sslmode=verify-full";
const direct =
  "postgresql://postgres@db.example.supabase.co/postgres?sslmode=verify-full";

test("Supabase connections keep hostname verification and use the bundled CA", () => {
  for (const raw of [pooler, direct]) {
    const url = new URL(postgresUrl(raw, project));
    const cert = new X509Certificate(
      readFileSync(url.searchParams.get("sslrootcert")!),
    );
    assert.equal(cert.ca, true);
    assert.match(cert.subject, /Supabase Root/);
    url.searchParams.delete("sslrootcert");
    assert.equal(url.href, raw);
  }
});

test("local PostgreSQL and explicit certificate paths are preserved", () => {
  const local = "postgresql://localhost/firstgear";
  assert.equal(postgresUrl(local, project), local);
  assert.throws(() => postgresUrl(local, project, true));
  const custom = pooler + "&sslrootcert=%2Fetc%2Froot.crt";
  assert.equal(postgresUrl(custom, project), custom);
});

test("reject mismatched projects and unsafe Supabase settings", () => {
  for (const raw of [
    direct.replace("example", "other"),
    pooler.replace("example", "other"),
    pooler.replace("verify-full", "disable"),
    pooler + "&sslmode=disable",
    pooler + "&host=localhost",
  ])
    assert.throws(() => postgresUrl(raw, project), /verify-full/);
});

import { runTransaction } from "../src/lib/db";
test("transactions release healthy clients and discard failed rollbacks without masking errors",async()=>{
 const releases:(Error|boolean|undefined)[]=[];
 const client={
  query:async(sql:string)=>{if(sql==="ROLLBACK")throw Error("connection closed");return {rows:[]}},
  release:(reason?:Error|boolean)=>releases.push(reason),
 } as unknown as import("pg").PoolClient;
 assert.equal(await runTransaction(client,async()=>42),42);
 const original=Error("business error");
 await assert.rejects(runTransaction(client,async()=>{throw original}),e=>e===original);
 assert.equal(releases[0],undefined);
 assert.ok(releases[1] instanceof Error);
});

test("serverless proxy verifies TLS without a runtime certificate file", () => {
  const ca = readFileSync("supabase/prod-ca-2021.crt", "utf8");
  const options = poolOptions(pooler, project, ca);
  assert.deepEqual(options.ssl, { ca, rejectUnauthorized: true });
  assert.equal(options.connectionString.includes("ssl"), false);
  assert.throws(() => poolOptions(pooler.replace("verify-full", "disable"), project, ca));
  assert.throws(() => poolOptions(pooler + "&ssl=no-verify", project, ca));
});
