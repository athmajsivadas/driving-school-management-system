import { NextResponse } from "next/server";
import { transaction,demo } from "./lib/db";
import { allowLocalRpc, allowRequest } from "./lib/limits";

// The matcher limits this check to API requests so loading a page or stylesheet does not consume its quota.
export const config = { matcher: "/api/:path*" };
// Next.js runs this check before matched API routes. A failed limit check stops the request here.
export async function proxy(req:Request){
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
