import { createHash } from "node:crypto";
// This is the shared list of operations each role may request. Individual handlers also check record ownership.
export function permitted(role: string, action: string) {
  return (
    role === "admin" ||
    (role === "staff" &&
      ["resources", "vehicleImpact", "vehicles", "extras", "payments", "invoices", "breakdowns"].includes(action)) ||
    (role === "instructor" && ["breakdowns", "leaves"].includes(action))
  );
}
// Transaction adapter for server integrations. lockRequest must serialize overlapping keys.
type Entry<T> = { signature: string; response: T };
export interface Replay<T> {
  lockRequest(actor: string, key: string): Promise<Entry<T> | null>;
  save(actor: string, key: string, record: Entry<T>): Promise<void>;
}
// Check for a previous request by the same user before recording a payment or another change.
export async function once<T>(
  tx: Replay<T>,
  actor: string,
  key: string,
  route: string,
  input: Record<string, unknown>,
  write: () => Promise<T>,
) {
  if (!actor || !key.trim()) throw Error("INVALID_KEY");
  const signature = createHash("sha256")
    .update(
      JSON.stringify([
        route,
        Object.entries(input).sort(([a], [b]) => a.localeCompare(b)),
      ]),
    )
    .digest("hex");
  const existing = await tx.lockRequest(actor, key);
  if (existing) {
    if (existing.signature !== signature) throw Error("KEY_REUSED");
    return existing.response;
  }
  const response = await write();
  await tx.save(actor, key, { signature, response });
  return response;
}
