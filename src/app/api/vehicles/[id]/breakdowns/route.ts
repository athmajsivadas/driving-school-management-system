// /api/vehicles/[id]/breakdowns - Block a vehicle, look for replacements and queue staff alerts.
import { operations } from "@/features/finance/http";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return operations(req, "breakdowns", (await ctx.params).id);
}
