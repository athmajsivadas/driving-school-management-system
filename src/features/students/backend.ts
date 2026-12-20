import { verifiedSession } from "../bookings/http";
import { saveDocument, readDocument } from "../enrollment/private-files";
import { billingSummary } from "./billing";
import { demo, demoId, transaction } from "../../lib/db";
import { simulateInvite, enrolledContact, inviteLearner, sendSetup } from "../enrollment/accounts";
import { routes } from "./api.server";

// Resolve the account for this request. Development demo mode uses the fictional school administrator.
async function session(request: Request) {
  if (demo) return demoId;
  try {
    return (await verifiedSession(request)).actor;
  } catch {
    return null;
  }
}
// Use a server-only key for legacy files kept in the private Supabase storage bucket.
async function files() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (demo || !key) throw Error("STORAGE_DISABLED");
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from("firstgear-private");
}
// Student API routes share this handler. It connects request validation to authentication, private files and database transactions.
export const handle = routes({
  session,
  saveDocument: (...args) => transaction((q) => saveDocument(q, ...args)),
  readDocument: (...args) => transaction((q) => readDocument(q, ...args)),
  payments: (actor, studentId) =>
    transaction(async (q) => {
      return billingSummary(q, actor, studentId);
    }),
  // school_action uses the operation name to select a workflow such as enrollment or an RTO booking.
  async rpc(_name, { actor, op, body, request_key_in }) {
    try {
      if (op === "invite") {
        const enrollmentId = (body as {enrollmentId:string}).enrollmentId;
        const invitation = demo ? await transaction(q => simulateInvite(q, actor, enrollmentId)) : await inviteLearner(transaction,actor,enrollmentId,sendSetup,true,request_key_in!);
        return {data:{invitation},error:null};
      }
      const data = await transaction(async (q) => {
        if (
          op === "rto" &&
          !(
            await q(
              "select to_regprocedure('reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz)') as adapter",
            )
          ).rows[0].adapter
        )
          throw Error("RESERVATION_DISABLED");
        const result = (
          await q("select school_action($1,$2,$3::jsonb,$4) as value", [
            actor,
            op,
            JSON.stringify(body),
            request_key_in,
          ])
        ).rows[0].value;
        // A missing email rolls back the new course and credits together.
        if (op==="enroll" && !demo) await enrolledContact(q,actor,result.enrollmentId);
        return result;
      });
      if(op==="enroll"){
        // A delivery outage must not make a committed enrollment look unsuccessful.
        data.invitation=demo?"demo":await inviteLearner(transaction,actor,data.enrollmentId,sendSetup,false,request_key_in!).catch(()=>"pending");
      }
      return { data, error: null };
    } catch (e) {
      return {
        data: null,
        error: { message: e instanceof Error ? e.message : "FAILED" },
      };
    }
  },
  privateFiles: {
    async upload(path, file) {
      return (await files()).upload(path, file, { upsert: false });
    },
    async createSignedUrl(path, seconds) {
      return (await files()).createSignedUrl(path, seconds);
    },
  },
});
