import {demo,demoId,transaction} from "../../../lib/db";
import {verifiedSession} from "../../../features/bookings/http";
import {desk} from "../../../features/finance/desk";
export async function POST(req:Request){
 try{
 const actor=demo?demoId:(await verifiedSession(req)).actor;
 const body=req.headers.get("content-type")?.startsWith("multipart/form-data")?Object.fromEntries(await req.formData()):await req.json();
 const data=await transaction(q=>desk(q,actor,body));
 return Response.json(data,{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){
 const denied=e instanceof Error&&e.message==="FORBIDDEN";
 return Response.json({error:denied?"Access denied":"Check inputs, availability and current status."},{status:denied?403:400});
 }
}
