// /api/operations - Load the operations data visible to the current school role.
import { operations } from "@/features/finance/http";
export const GET = (req: Request) => operations(req, "overview");
