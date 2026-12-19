import {after} from "next/server";
import { verifiedSession } from "../bookings/http";
import { deliveryAdapter, dispatchUrgent } from "../bookings/reminders";
import { Issue } from "../bookings/service";
import { demo, demoId, transaction } from "../../lib/db";
import { handler, schemas, type Action } from "./api.server";
import { execute, queries } from "./database";
import { overview } from "./overview";
// Resolve the signed-in profile before serving a read or passing a write to the action handler.
export async function operations(req: Request, action: string, id?: string) {
  try {
    const actor = demo ? demoId : (await verifiedSession(req)).actor;
    if (action !== "overview" && !Object.hasOwn(schemas, action))
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Unknown operation." } },
        { status: 404 },
      );
    const result = await transaction(async (q) => {
      // Look up the role using the verified account ID so the browser cannot choose its own permissions.
      const role = (
        await queries(q).rows("select role from profiles where id=$1", actor)
      )[0]?.role;
      if (!role) throw Error("FORBIDDEN");
      const session = { id: actor, role };
      if (action === "overview")
        return Response.json(
          { data: await overview(q, session,new URL(req.url).searchParams.get("view")==="summary") },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      const response = await handler(
        {
          session: async () => session,
          execute: (a, i, b, k) => execute(q, session, a, i, b, k),
        },
        action as Action,
      )(req, id);
      // The shared transaction must roll back even when the handler maps an exception to HTTP.
      if (!response.ok) throw response;
      return response;
    });
    if(action==="breakdowns" && !demo) {
      after(()=>dispatchUrgent(transaction,deliveryAdapter()).catch(()=>console.error("Urgent queue pending retry")));
    }
    return result;
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof Issue)
      return Response.json(
        { error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    const forbidden =
      e instanceof Error && ["FORBIDDEN", "NOT_FOUND"].includes(e.message);
    return Response.json(
      {
        error: {
          code: forbidden ? "FORBIDDEN" : "DATABASE",
          message: forbidden
            ? "Operations access denied."
            : "Operations unavailable. Check database setup.",
        },
      },
      { status: forbidden ? 403 : 500 },
    );
  }
}
