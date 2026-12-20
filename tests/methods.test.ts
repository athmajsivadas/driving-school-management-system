import test from "node:test";
import assert from "node:assert/strict";
import { methodGuard } from "../src/proxy";
import { readFileSync, readdirSync } from "node:fs";

test("API method policy agrees with every route export", async () => {
  for (const file of readdirSync("src/app/api",{recursive:true,encoding:"utf8"})) {
    if (!file.endsWith("route.ts")) continue;
    const source = readFileSync("src/app/api/"+file,"utf8");
    const url = "http://localhost/api/"+file.replaceAll("\\","/").slice(0,-9);
    const blocked = methodGuard(new Request(url,{method:"DELETE"}))!;
    assert.equal(blocked.status,405);
    assert.equal((await blocked.json()).error.code,"METHOD_NOT_ALLOWED");
    for (const method of ["GET","POST"]) {
      const allowed = source.includes(method);
      assert.equal(blocked.headers.get("Allow")?.includes(method),allowed,file);
      assert.equal(!methodGuard(new Request(url,{method})),allowed,file);
    }
  }
});
test("page guard permits navigation and both forms of server action", () => {
  const check = (method:string,headers:Record<string,string>={}) =>
    methodGuard(new Request("http://localhost/students",{method,headers}));
  assert.equal(check("DELETE")?.status,405);
  assert.equal(check("POST")?.status,405);
  assert.equal(check("GET",{RSC:"1"}),undefined);
  assert.equal(check("POST",{"Next-Action":"fictional"}),undefined);
  assert.equal(check("POST",{"Content-Type":"multipart/form-data; boundary=test"}),undefined);
});
