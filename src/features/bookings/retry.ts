// Preserve the current intent across lost responses. A successful request ends it.
export function bookingIntent(){
 let pending:{payload:string;key:string}|undefined;
 return {
   start(path:string,body:object){
     const payload=JSON.stringify([path,body]);
     if(pending?.payload!==payload) pending={payload,key:crypto.randomUUID()};
     return pending.key;
   },
   finish(key:string){
     if(pending?.key===key) pending=undefined;
   }
 };
}
