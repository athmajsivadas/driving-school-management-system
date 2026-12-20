import test from "node:test";
import assert from "node:assert/strict";
import { routes } from "../src/features/students/api.server";

test("upload media errors are coded and complete multipart reaches field validation", async () => {
  const unexpected = async () => assert.fail("No hosted storage expected");
  let saved = 0;
  const post = routes({
    session: async () => crypto.randomUUID(),
    rpc: async () => ({ data:{enrollments:[]}, error:null }),
    privateFiles:{ upload:unexpected, createSignedUrl:unexpected },
    saveDocument: async () => { saved++; return true; },
  });
  for (const [type,status,code] of [
    ["application/json",415,"MULTIPART_REQUIRED"],
    ["multipart/form-data",400,"MALFORMED_UPLOAD"],
    ["",422,"INVALID"],
  ] as const) {
    const res = await post(new Request("http://localhost/api/documents", {
      method:"POST", body:type ? "{}" : new FormData(),
      headers:{"Idempotency-Key":"upload", ...(type ? {"Content-Type":type} : {})},
    }));
    assert.equal(res.status,status);
    assert.equal((await res.json()).error.code,code);
  }
  assert.equal(saved,0);
  const form = new FormData();
  form.set("studentId",crypto.randomUUID());
  form.set("kind","Photograph");
  form.set("file",new File([new Uint8Array([137,80,78,71,13,10,26,10,...Array(36).fill(0)])],"fiction.png",{type:"image/png"}));
  const ok = await post(new Request("http://localhost/api/documents",{
    method:"POST", headers:{"Idempotency-Key":"valid"}, body:form,
  }));
  assert.equal(ok.status,200);
  assert.equal(saved,1);
});
