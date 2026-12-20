import { apiError } from "../../lib/api-error";
const actions = new Set([
  "read", "room", "allocate", "cancelClass", "attend", "paper", "verify",
  "download", "movement", "assignFine", "identity", "issue", "correct",
  "plan", "balance", "remind", "settle", "share", "revoke",
]);
import type { transaction } from "../../lib/db";
import { desk } from "./desk";
import { readShare } from "../analytics/sharing";

export async function deskRequest(
  req: Request,
  session: (req: Request) => Promise<string>,
  run: typeof transaction,
) {
  const actor = await session(req).catch(() => null);
  if (!actor)
    return apiError(401, "AUTH", "Sign in required.");
  try {
    const body = req.headers
      .get("content-type")
      ?.startsWith("multipart/form-data")
      ? Object.fromEntries(await req.formData())
      : await req.json();
    if (!actions.has(body?.action)) return apiError(400, "INVALID_ACTION", "Choose a valid desk action.");
    const data = await run((q) => desk(q, actor, body));
    return Response.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    const denied = e instanceof Error && e.message === "FORBIDDEN";
    return denied
      ? apiError(403, "FORBIDDEN", "Access denied.")
      : apiError(400, "INVALID", "Check inputs, availability and current status.");
  }
}
export async function sharedRequest(req: Request, run: typeof transaction) {
  const token = await req.text();
  const snapshot = /^[a-f0-9]{64}$/.test(token)
    ? await run((q) => readShare(q, token))
    : null;
  if (!snapshot) return apiError(404, "NOT_FOUND", "Report unavailable.");
  return Response.json(snapshot, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
