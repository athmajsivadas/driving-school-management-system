'use client'
import { numeric } from "../../lib/numeric";
import {useRef,useState,type ReactNode} from 'react'
import {Check,LoaderCircle} from 'lucide-react'
export const panel='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4'
export const button='min-h-11 px-4 rounded-lg bg-orange-500 text-slate-900 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50'
export const field='block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base focus:outline-orange-500'
export type Send=(action:string,body:Record<string,unknown>,key:string,id?:string)=>Promise<unknown>
// Keep the form busy while saving and reuse the request key if the same submission needs a retry.
export function Submit({children,label,run,confirm}:{children:ReactNode;label:string;run:(data:FormData,key:string)=>Promise<unknown>;confirm?:string}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const last=useRef({payload:'',key:''})
 return <form className="space-y-4" onSubmit={async e=>{
  e.preventDefault()
  if(busy||confirm&&!window.confirm(confirm))return
  const form=e.currentTarget,data=new FormData(form),payload=JSON.stringify([...data])
  if(last.current.payload!==payload||!last.current.key)last.current={payload,key:crypto.randomUUID()}
  setBusy(true);setMessage('')
  try{await run(data,last.current.key);last.current.key='';setMessage('Saved');form.reset()}
  catch(err){setMessage(err instanceof Error?err.message:'Save failed. Retry.')}
  finally{setBusy(false)}
 }}>
 <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">{children}</fieldset>
 <button disabled={busy} className={button}>{busy?<LoaderCircle className="animate-spin"/>:<Check size={18}/>}{label}</button>
 <p role="status">{message}</p></form>
}
// Use the field type to choose a text box, constrained numeric input or dropdown.
export function Input({name,label,type='text',value,options,optional=false}:{name:string;label:string;type?:string;value?:string|number;options?:string[];optional?:boolean}){
 return <label className="block text-sm font-medium text-slate-700">{label}
 {options?<select name={name} className={field} defaultValue={value}>{options.map(o=><option key={o}>{o}</option>)}</select>:
 <input name={name} required={!optional} className={field} {...(type==='tel'?numeric("phone"):type==='number'?numeric("integer",name==="serviceDueKm"?1:0,name==="experienceYears"?80:2147483647):name==="litres"?numeric("litres",0.001):["amount","cost"].includes(name)?numeric("money",0.01,21474836.47):{type})} defaultValue={value}/>}</label>
}
export const str=(f:FormData,k:string)=>String(f.get(k)??'').trim()
