import { NextResponse } from "next/server";
import { transaction,demo } from "./lib/db";
import { allowLocalRpc, allowRequest } from "./lib/limits";

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };

const reads = new Set(["dashboard","schedule","resources","availability","operations","students/access"]);
export function methodGuard(req: Request) {
  const path = new URL(req.url).pathname.replace(/\/$/, "");
  const api = path.startsWith("/api/");
  const route = path.slice(5);
  const read = reads.has(route) || /^students\/[^/]+\/(attempts|progress|profile)$/.test(route);
  const methods = !api || route === "enquiries" ? ["GET","HEAD","POST"]
    : read ? ["GET","HEAD"] : ["POST"];
  if (api) methods.push("OPTIONS");
  // Server actions use a Next-Action header or progressive enhancement via a form.
  const action = req.headers.has("next-action") ||
    /^(multipart\/form-data|application\/x-www-form-urlencoded)(;|$)/i.test(req.headers.get("content-type") ?? "");
  if (methods.includes(req.method) && (api || req.method !== "POST" || action)) return;
  return NextResponse.json(
    {error:{code:"METHOD_NOT_ALLOWED",message:"Unsupported request method."}},
    {status:405,headers:{Allow:methods.join(", "),"Cache-Control":"no-store"}},
  );
}

export async function proxy(req:Request){
 const blocked = methodGuard(req);
 if (blocked) return blocked;
 if (!new URL(req.url).pathname.startsWith("/api/") || req.method === "OPTIONS") return NextResponse.next();
 if(demo) return NextResponse.next();
 const fail=(status:number,message:string)=>NextResponse.json({error:{code:status===429?"RATE_LIMIT":"UNAVAILABLE",message}},
   {status,headers:{"Cache-Control":"no-store","Retry-After":"60"}});
 try{
   const localRpc = process.env.NODE_ENV === "development" &&
     !process.env.VERCEL &&
     /^\/api\/(dashboard|schedule|availability|waitlist|bookings(?:\/[^/]+\/(?:move|cancel))?)\/?$/.test(new URL(req.url).pathname);
   const allowed = localRpc ? allowLocalRpc(req) : await transaction(q=>allowRequest(q,req));
   if(!allowed)
     return fail(429,"Too many requests. Please try again in a minute.");
 }catch(error){
   const code = (error as {code?:string})?.code;
   console.error("Request limit unavailable", code && /^[A-Z0-9_]{2,40}$/.test(code) ? code : "UNKNOWN");
   return fail(503,"Service temporarily unavailable. Please retry in a minute.");
 }
 return NextResponse.next();
}
