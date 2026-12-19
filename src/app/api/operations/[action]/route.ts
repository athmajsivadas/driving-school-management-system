import { operations } from "@/features/finance/http";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ action: string }> },
) {
  const { action } = await ctx.params;
  return operations(
    req,
    ["overview", "resources", "payments", "breakdowns"].includes(action)
      ? "unknown"
      : action,
  );
}
