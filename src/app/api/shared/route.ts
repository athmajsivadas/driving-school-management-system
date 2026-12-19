import {transaction} from "../../../lib/db";
import {readShare} from "../../../features/analytics/sharing";
export async function POST(req:Request){
 const token=await req.text();
 const snapshot=await transaction(q=>readShare(q,token));
 return Response.json(snapshot,{status:snapshot?200:404,headers:{"Cache-Control":"private, no-store"}});
}
