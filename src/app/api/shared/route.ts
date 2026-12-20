import { transaction } from "../../../lib/db";
import { sharedRequest } from "../../../features/finance/desk-http";
export async function POST(req: Request) {
  return sharedRequest(req, transaction);
}
