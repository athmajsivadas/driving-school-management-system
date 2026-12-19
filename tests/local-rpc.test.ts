import test from "node:test";
import assert from "node:assert/strict";
import {allowLocalRpc} from "../src/lib/limits";
test("local RPC limits isolate callers and reset each minute",()=>{
 const request=(name:string)=>new Request("http://localhost/api/dashboard",{headers:{authorization:"Bearer "+name}});
 const a=request("fictional");
 for(let i=0;i<240;i++) assert.ok(allowLocalRpc(a,0));
 assert.equal(allowLocalRpc(a,0),false);
 assert.ok(allowLocalRpc(request("another"),0));
 assert.ok(allowLocalRpc(a,60000));
});
