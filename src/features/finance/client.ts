import type {Send} from './Controls'
// Proposed additional paths must be agreed with the app owner before mounting.
export function sender(refresh:()=>void):Send{
 return async(action,body,key,id)=>{
  const path=action==='payments'?'/api/invoices/'+encodeURIComponent(id??'')+'/payments':
    action==='breakdowns'?'/api/vehicles/'+encodeURIComponent(id??'')+'/breakdowns':
    '/api/operations/'+encodeURIComponent(action)
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(body)})
  const json=await response.json()
  if(!response.ok||!('data' in json))throw Error(json.error?.message??'Unable to save. Retry.')
  refresh()
  return json.data
 }
}
