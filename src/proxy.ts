import { NextResponse } from "next/server";
import { transaction,demo } from "./lib/db";
import { allowRequest } from "./lib/limits";

// The matcher limits this check to API requests so loading a page or stylesheet does not consume its quota.
export const config = { matcher: "/api/:path*" };
// Next.js runs this check before matched API routes. A failed limit check stops the request here.
export async function proxy(req:Request){
 if(demo) return NextResponse.next();
 const fail=(status:number,message:string)=>NextResponse.json({error:{message}},
   {status,headers:{"Cache-Control":"no-store","Retry-After":"60"}});
 try{
   if(!await transaction(q=>allowRequest(q,req)))
     return fail(429,"Too many requests. Please try again in a minute.");
 }catch{
   return fail(503,"Service temporarily unavailable. Please retry in a minute.");
 }
 return NextResponse.next();
}
