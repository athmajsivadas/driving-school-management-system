// Preserve the current intent across lost responses. A successful request ends it.
// Reuse a unique request ID while the user retries the same booking after a lost response.
export function bookingIntent(){
 let pending:{payload:string;key:string}|undefined;
 return {
   start(path:string,body:object){
     const payload=JSON.stringify([path,body]);
     // A different time, vehicle or action is a new request and needs its own key.
     if(pending?.payload!==payload) pending={payload,key:crypto.randomUUID()};
     return pending.key;
   },
   finish(key:string){
     if(pending?.key===key) pending=undefined;
   }
 };
}
