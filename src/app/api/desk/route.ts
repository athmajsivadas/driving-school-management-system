import { demo, demoId, transaction } from "../../../lib/db";
import { verifiedSession } from "../../../features/bookings/http";
import { deskRequest } from "../../../features/finance/desk-http";
export async function POST(req: Request) {
  return deskRequest(
    req,
    async (request) => (demo ? demoId : (await verifiedSession(request)).actor),
    transaction,
  );
}
