'use client'
import {useState} from 'react'
import {Input,Submit,panel,str,field,button,type Send} from './Controls'
import {money,totals,paise,validatePayment,type Invoice} from './ledger'
// Show invoices and outstanding amounts and let authorized users record payments or quote extra lessons.
export function Billing({invoices,send,enrollments,offers,role,extraPrice,extraWarnings}:{extraWarnings:{label:string;reason:string;invoiceId?:string}[];role:string;extraPrice:{price:number;tax:number}|null;offers:{id:string;label:string;amountPaise:number}[];invoices:Invoice[];send:Send;enrollments:{id:string;label:string;needsTax?:boolean}[]}){
 const [selectedEnrollment,selectEnrollment]=useState('')
 const current=enrollments.find(e=>e.id===selectedEnrollment)??enrollments[0]
 const [filter,set]=useState('All'),[selected,choose]=useState('')
 const list=invoices.filter(i=>{
 const t=totals(i)
 return filter==='All'||filter===(t.outstandingPaise===0?'Paid':t.paidPaise?'Partial':'Unpaid')
 })
 const invoice=list.find(i=>i.id===selected)??list[0]
 const t=invoice&&totals(invoice)
 return <section className="space-y-4 bg-slate-50 p-4 text-slate-900">
 <div className="space-y-3 print:hidden">
 <h1 className="text-2xl font-semibold">Billing</h1>
 {role==="admin" && <details className={panel}><summary className="cursor-pointer">Extra lesson pricing {extraPrice&&" · "+money(extraPrice.price)+" + "+extraPrice.tax/100+"% tax"}</summary>
 <p>Applies to new quotes only. Use the approved school rate.</p>
 <Submit label="Save extra lesson price" confirm="Apply this price to new extra lesson quotes?" run={(f,k)=>send("extraPrice",{pricePaise:paise(str(f,"amount")),taxBps:Number(str(f,"tax"))},k)}>
 <Input name="amount" label="Base price (₹)" value={extraPrice?extraPrice.price/100:undefined}/>
 <Input type="number" name="tax" label="Tax in basis points (100 = 1%)" value={extraPrice?.tax}/>
 </Submit></details>}
 {current && <Submit label="Generate invoice" run={(f,k)=>{
   const rate=str(f,'courseTax')
   if(current.needsTax && (role!=='admin'||!rate)) throw Error('The owner must enter the approved course tax rate.')
   return send('invoices',{enrollmentId:current.id,...(current.needsTax?{taxBasisPoints:Number(rate)}:{})},k)
 }}>
 <label>Enrollment<select className={field} name="enrollmentId" value={current.id} onChange={e=>selectEnrollment(e.target.value)}>{enrollments.map(e=><option key={e.id} value={e.id}>{e.label}</option>)}</select></label>
 {current.needsTax && (role==='admin'?
 <label key={current.id}>Approved course tax in basis points (100 = 1%). Saved with this enrollment.
 <input required className={field} type="number" min={0} max={10000} step={1} name="courseTax"/></label>:
 <p>Ask the owner to issue this invoice. The course tax rate is missing.</p>)}
 </Submit>}
 {offers.length>0&&<Submit label="Invoice extra lesson" confirm="Has the learner agreed to the displayed total? One credit will be added after full payment." run={(f,k)=>{
 const enrollmentId=str(f,'extra')
 const offer=offers.find(o=>o.id===enrollmentId)!
 return send('extras',{enrollmentId,confirmed:true,amountPaise:offer.amountPaise},k)}}>
 <label>Extra lesson including tax<select required className={field} name="extra" defaultValue=""><option value="">Choose learner</option>{offers.map(o=><option key={o.id} value={o.id}>{o.label} · {money(o.amountPaise)}</option>)}</select></label></Submit>}
 {extraWarnings.map((w,i)=><p key={i} role="status">{w.label} · {w.reason} {w.invoiceId&&<button className={button} onClick={()=>{set('All');choose(w.invoiceId!)}}>View invoice</button>}</p>)}
 <select value={filter} aria-label="Payment status"  className={field} onChange={e=>set(e.target.value)}>{['All','Paid','Partial','Unpaid'].map(f=><option key={f}>{f}</option>)}</select>
 {list.map(i=><button className="block min-h-11 text-left" key={i.id} onClick={()=>choose(i.id)}>{i.number} · {i.student} · {money(totals(i).outstandingPaise)} due</button>)}</div>
 {!invoice?<p>No matching invoices.</p>:<article className={panel} key={invoice.id}>
 <h2 className="text-xl font-semibold">{invoice.school} · Invoice {invoice.number} {invoice.correction}</h2>
 <p>{invoice.student} · {invoice.course} · {new Date(invoice.issuedAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</p>
 <table className="w-full text-left"><thead><tr><th>Charge</th><th>Base</th><th>Tax</th></tr></thead><tbody>
 {invoice.items.map((l,i)=><tr key={i}><td>{l.kind} {l.code} {l.taxBasisPoints!=null&&l.taxBasisPoints/100+"%"}
 {l.cgst!=null&&<small className="block">CGST {money(l.cgst)} / SGST {money(l.sgst??0)} / IGST {money(l.igst??0)}</small>}</td><td>{money(l.amountPaise)}</td><td>{money(l.taxPaise)}</td></tr>)}</tbody></table>
 <p>School {money(t.schoolPaise)} / GST {money(t.taxPaise)} / Government {money(t.governmentPaise)}</p><p>Total {money(t.totalPaise)} · Paid {money(t.paidPaise)}</p><strong>Outstanding {money(t.outstandingPaise)}</strong>
 <h3>Receipts</h3>{invoice.payments.map(p=><p key={p.paymentId}>{p.paymentId} · {p.receivedAt} · {p.method} · {money(p.amountPaise)}</p>)}
 <div className="space-y-4 print:hidden">
 <button className={button} onClick={()=>window.print()}>Print / Save PDF</button>
 {t.outstandingPaise>0&&<Submit label="Record payment" confirm="Confirm you received this payment?" run={(f,k)=>{
 const amountPaise=paise(str(f,'amount')),method=str(f,'method')
 validatePayment(invoice,amountPaise,method)
 return send('payments',{amountPaise,method},k,invoice.id)}}>
 <Input label="Amount (₹)" name="amount"/><Input name="method" label="Method" options={['cash','upi','card']}/></Submit>}</div></article>}</section>
}
