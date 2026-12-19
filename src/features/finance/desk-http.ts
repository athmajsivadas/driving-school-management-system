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
    return Response.json({ error: "Sign in required" }, { status: 401 });
  try {
    const body = req.headers
      .get("content-type")
      ?.startsWith("multipart/form-data")
      ? Object.fromEntries(await req.formData())
      : await req.json();
    const data = await run((q) => desk(q, actor, body));
    return Response.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    const denied = e instanceof Error && e.message === "FORBIDDEN";
    return Response.json(
      {
        error: denied
          ? "Access denied"
          : "Check inputs, availability and current status.",
      },
      { status: denied ? 403 : 400 },
    );
  }
}
export async function sharedRequest(req: Request, run: typeof transaction) {
  const token = await req.text();
  const snapshot = /^[a-f0-9]{64}$/.test(token)
    ? await run((q) => readShare(q, token))
    : null;
  return Response.json(snapshot, {
    status: snapshot ? 200 : 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}
