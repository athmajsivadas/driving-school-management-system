import type {SupabaseClient} from '@supabase/supabase-js'
import type {Backend} from './api.server'
// Use a request-local verified session and the same cookie-bound Supabase client.
export function operationsBackend(client:SupabaseClient,session:Backend['session'],other:Backend['execute']):Backend{
  return {session,async execute(action,id,body,key){
    if(!['payments','breakdowns','repair'].includes(action))return other(action,id,body,key)
    const target=action==='repair'?(body as {breakdownId:string}).breakdownId:id
    const {data,error}=await client.rpc('operations_write',{op:action,target,body,key_text:key})
    if(error)throw Error(error.message)
    return data
  }}
}
