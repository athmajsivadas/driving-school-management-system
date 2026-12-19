 "use client";
import {useState} from "react";
type Option={id:string;label:string};
export function Desk({token,role}:{token:string;role:string}){
 const [data,set]=useState<Record<string,Option[]>>({});
 const [message,say]=useState(""),[busy,wait]=useState(false);
 async function run(body:Record<string,unknown>){
 wait(true);
 try{
 const post=async(payload:unknown)=>{
 const res=await fetch("/api/desk",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
 const result=await res.json();
 if(!res.ok)throw Error(result.error);
 return result;
 };
 const result=await post(body);
 set(body.action==="read"?result:await post({action:"read"}));
 say(result.link||"Updated");
 }catch(e){say(e instanceof Error?e.message:"Unable to save")}finally{wait(false)}
 }
 function form(title:string,action:string,fields:Record<string,string>){
 return <form className="my-4 flex flex-wrap gap-3 items-end print:hidden" onSubmit={e=>{e.preventDefault();void run({...Object.fromEntries(new FormData(e.currentTarget)),action})}}>
 {Object.entries(fields).map(([name,type])=><label key={name} className="grid">{name}
 {type.startsWith("@")||type.includes("|")?<select name={name} required className="border p-2"><option value="">Choose</option>{(type.startsWith("@")?data[type.slice(1)]??[]:type.split("|").map(id=>({id,label:id}))).map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select>:<input className="border p-2" name={name} type={type} required/>}</label>)}
 <button disabled={busy} className="rounded bg-slate-900 p-2 text-white">{title}</button></form>
 }
 const office=role!=="instructor",owner=role==="admin";
 return <details className="rounded-xl bg-white text-slate-900 p-4 my-3" onToggle={e=>{if(e.currentTarget.open)void run({action:"read"})}}>
 <summary className="cursor-pointer font-bold">Classes and records</summary>
 <p role="status">{message}</p>
 {office&&<><h2>Classes (30 minutes, IST)</h2>
 {form("Register resource","room",{name:"text",kind:"theory|simulator"})}
 {form("Allocate session","allocate",{course:"@courses",teacher:"@teachers",room:"@rooms",start:"datetime-local"})}
 {form("Cancel session","cancelClass",{session:"@sessions"})}</>}
 {data.sessions?.map(s=><p key={s.id}>{s.label}</p>)}
 {(owner||!office)&&form("Record attendance (0 = absent)","attend",{session:"@sessions",minutes:"number"})}
{/* forms */}
 </details>
}
