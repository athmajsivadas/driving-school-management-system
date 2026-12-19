// /api/resources - Find vehicles and instructors for the requested date and category.
import { operations } from "@/features/finance/http";
export const GET = (req: Request) => operations(req, "resources");
