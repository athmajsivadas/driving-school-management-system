export type Line = {taxBasisPoints?:number;code?:string;cgst?:number;sgst?:number;igst?:number;kind:'course'|'extra'|'licence'|'government'|'refresher';amountPaise:number;taxPaise:number}
export type Payment = {paymentId:string;receivedAt:string;method:'cash'|'upi'|'card';amountPaise:number}
export type Invoice = {correction?:string;id:string; number:string; issuedAt:string; school:string; student:string; course:string; items:Line[]; payments:Payment[]}
export const money=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paise/100)
// Convert a rupee input into whole paise so monetary values can be stored as integers.
export function paise(value:string) {
  if(!/^\d+(\.\d{1,2})?$/.test(value)) throw Error('Enter rupees with up to two decimal places')
  const [whole,fraction='']=value.split('.')
  // Padding turns 12.5 rupees into 1250 paise without multiplying a decimal fraction.
  return checked(Number(whole+fraction.padEnd(2,'0')))
}
// Validate money calculations before using their results in an invoice.
function checked(n:number){
  if(!Number.isSafeInteger(n)||n<0) throw Error('Invalid paise')
  return n
}
// Calculate tax on an invoice line using basis points. One hundred basis points equal one percent.
export function charge(kind:Line['kind'],amountPaise:number,taxBasisPoints:number):Line {
  // Adding half the divisor before rounding down rounds the tax to the nearest paise.
  if(kind==='government')taxBasisPoints=0
  const numerator=checked(checked(amountPaise)*checked(taxBasisPoints))
  return {kind,amountPaise,taxBasisPoints,taxPaise:Math.floor(checked(numerator+5000)/10000)}
}
// Build the separate charge lines that make up an enrollment invoice.
export function invoiceItems(enrollment:{pricePaise:number},courseTaxBps:number,extras:Line[]=[]){
  if(extras.some(l=>l.kind==='course')) throw Error('Duplicate course')
  return [charge('course',enrollment.pricePaise,courseTaxBps),...extras]
}
// Add charges and taxes, then subtract payments already received to find the balance.
export function totals(invoice:Pick<Invoice,'items'|'payments'>) {
  const sum=(items:Line[])=>checked(items.reduce((a,l)=>a+checked(l.amountPaise),0))
  // Government charges contribute to the amount due but are tracked separately from school revenue.
  const schoolPaise=sum(invoice.items.filter(l=>l.kind!=='government'))
  const governmentPaise=sum(invoice.items.filter(l=>l.kind==='government'))
  const taxPaise=checked(invoice.items.reduce((a,l)=>a+checked(l.taxPaise),0))
  const totalPaise=checked(schoolPaise+governmentPaise+taxPaise)
  const paidPaise=checked(invoice.payments.reduce((a,p)=>a+p.amountPaise,0))
  if(paidPaise>totalPaise) throw Error('OVERPAYMENT')
  return {schoolPaise,governmentPaise,taxPaise,totalPaise,paidPaise,outstandingPaise:totalPaise-paidPaise}
}
// Check the proposed payment against the current invoice balance before recording a receipt.
export function validatePayment(invoice:Invoice,amountPaise:number,method:string){
  if(!checked(amountPaise)||!['cash','upi','card'].includes(method)) throw Error('INVALID_PAYMENT')
  const due=totals(invoice).outstandingPaise
  if(amountPaise>due) throw Error('OVERPAYMENT')
  return due-amountPaise
}
