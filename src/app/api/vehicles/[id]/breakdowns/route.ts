import { operations } from "@/features/finance/http";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return operations(req, "breakdowns", (await ctx.params).id);
}
