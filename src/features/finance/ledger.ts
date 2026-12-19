export type Line = {kind:'course'|'extra'|'licence'|'government'|'refresher';amountPaise:number;taxPaise:number}
export type Payment = {paymentId:string;receivedAt:string;method:'cash'|'upi'|'card';amountPaise:number}
export type Invoice = {id:string; number:string; issuedAt:string; school:string; student:string; course:string; items:Line[]; payments:Payment[]}
export const money=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paise/100)
export function paise(value:string) {
  if(!/^\d+(\.\d{1,2})?$/.test(value)) throw Error('Enter rupees with up to two decimal places')
  const [whole,fraction='']=value.split('.')
  return checked(Number(whole+fraction.padEnd(2,'0')))
}
function checked(n:number){
  if(!Number.isSafeInteger(n)||n<0) throw Error('Invalid paise')
  return n
}
export function charge(kind:Line['kind'],amountPaise:number,taxBasisPoints:number):Line {
  const numerator=checked(checked(amountPaise)*checked(taxBasisPoints))
  return {kind,amountPaise,taxPaise:Math.floor(checked(numerator+5000)/10000)}
}
export function invoiceItems(enrollment:{pricePaise:number},courseTaxBps:number,extras:Line[]=[]){
  if(extras.some(l=>l.kind==='course')) throw Error('Duplicate course')
  return [charge('course',enrollment.pricePaise,courseTaxBps),...extras]
}
export function totals(invoice:Pick<Invoice,'items'|'payments'>) {
  const sum=(items:Line[])=>checked(items.reduce((a,l)=>a+checked(l.amountPaise),0))
  const schoolPaise=sum(invoice.items.filter(l=>l.kind!=='government'))
  const governmentPaise=sum(invoice.items.filter(l=>l.kind==='government'))
  const taxPaise=checked(invoice.items.reduce((a,l)=>a+checked(l.taxPaise),0))
  const totalPaise=checked(schoolPaise+governmentPaise+taxPaise)
  const paidPaise=checked(invoice.payments.reduce((a,p)=>a+checked(p.amountPaise),0))
  if(paidPaise>totalPaise) throw Error('OVERPAYMENT')
  return {schoolPaise,governmentPaise,taxPaise,totalPaise,paidPaise,outstandingPaise:totalPaise-paidPaise}
}
export function validatePayment(invoice:Invoice,amountPaise:number,method:string){
  if(!checked(amountPaise)||!['cash','upi','card'].includes(method)) throw Error('INVALID_PAYMENT')
  const due=totals(invoice).outstandingPaise
  if(amountPaise>due) throw Error('OVERPAYMENT')
  return due-amountPaise
}
