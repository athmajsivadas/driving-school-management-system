import { randomBytes, createHash } from "node:crypto";
import type { Query } from "../../lib/db";
import { overview } from "../finance/overview";
import { report } from "./report";
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function share(
  q: Query,
  actor: string,
  from: string,
  to: string,
  hours: number,
) {
  const result = await overview(q, { id: actor, role: "admin" }, true);
  if (result.role !== "admin") throw Error("FORBIDDEN");
  // Keep only fixed, aggregate keys. Chart labels may contain staff or vehicle identifiers.
  const snapshot = {
    from,
    to,
    summary: report(result.metrics, from, to).summary,
  };
  const token = randomBytes(32).toString("hex");
  const { rows } = await q(
    "insert into firstgear_private.shares(digest,created_by,expires,snapshot) select $1,id,now()+make_interval(hours=>$3),$4 from profiles where id=$2 and role='admin' returning id",
    [digest(token), actor, hours, JSON.stringify(snapshot)],
  );
  if (!rows.length) throw Error("FORBIDDEN");
  return { link: "/shared#" + token, id: rows[0].id };
}
export async function readShare(q: Query, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const { rows } = await q(
    `update firstgear_private.shares set minute=date_trunc('minute',now()),hits=case when minute=date_trunc('minute',now()) then hits+1 else 1 end
 where digest=$1 and revoked is null and expires>now() and (minute is distinct from date_trunc('minute',now()) or hits<30) returning snapshot`,
    [digest(token)],
  );
  return rows[0]?.snapshot ?? null;
}
