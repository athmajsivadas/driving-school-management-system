import { createHash } from "node:crypto";
import type { Query } from "./db";

// A single local dev server can enforce the same quota without a PostgreSQL socket.
// Only routes backed by authenticated Supabase HTTPS RPCs use this counter.
const localBuckets = new Map<string, number>();
let minute = -1;
export function allowLocalRpc(req: Request, now = Date.now()) {
 const current = Math.floor(now / 60000);
 if (current !== minute) {
   localBuckets.clear();
   minute = current;
 }
 const key = createHash("sha256").update(req.headers.get("authorization") || "shared").digest("hex");
 const hits = localBuckets.get(key) ?? 0;
 if (hits >= 240 || (!hits && localBuckets.size >= 1024)) return false;
 localBuckets.set(key, hits + 1);
 return true;
}

// Count requests against the configured limit before the API handler starts its main work.
export async function allowRequest(q:Query,req:Request){
 const signing = new URL(req.url).pathname.replace(/\/$/,"")==="/api/documents/sign";
 const header=process.env.VERCEL==="1"?"x-real-ip":process.env.FIRSTGEAR_TRUSTED_IP_HEADER;
 const ip=header && req.headers.get(header);
 const identity=ip || (!signing && req.headers.get("authorization")) || "shared";
 const key=createHash("sha256").update((signing?"sign:":"api:")+identity).digest("hex");
 const limit=signing?30:240;
 const result=await q(`insert into firstgear_private.api_limits as a values($1,date_trunc('minute',now()),1)
 on conflict(bucket) do update set window_start=excluded.window_start,
 hits=case when a.window_start=excluded.window_start then a.hits+1 else 1 end
 where a.window_start<>excluded.window_start or a.hits<$2 returning hits`,[key,limit]);
 if(result.rows[0]?.hits===1)
   await q("delete from firstgear_private.api_limits where bucket in (select bucket from firstgear_private.api_limits where window_start<now()-interval '10 minutes' limit 100 for update skip locked)");
 return result.rows.length>0;
}
