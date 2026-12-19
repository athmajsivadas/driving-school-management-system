// /api/invoices/[id]/payments - Record a payment against the invoice named in the URL.
import { operations } from "@/features/finance/http";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return operations(req, "payments", (await ctx.params).id);
}
