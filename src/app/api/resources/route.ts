import { operations } from "@/features/finance/http";
export const GET = (req: Request) => operations(req, "resources");
