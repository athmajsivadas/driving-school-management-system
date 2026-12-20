import { Issue } from "@/features/bookings/service";
import { apiError } from "@/lib/api-error";
// /api/documents/sign - Use a temporary signing token to open or complete an enrollment signature.
import { allowedSize } from "@/features/enrollment/documents";
import { z } from "zod";
import { demo, demoId, transaction } from "@/lib/db";
import { verifiedSession } from "@/features/bookings/http";
import { invite, signing } from "@/features/enrollment/signing.server";

const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function POST(req: Request) {
  try {
    if (req.headers.get("content-type")?.startsWith("application/json")) {
      const { enrollmentId } = z
        .object({ enrollmentId: z.uuid() })
        .parse(await req.json());
      const actor = demo ? demoId : (await verifiedSession(req)).actor;
      return reply({
        data: await transaction((q) => invite(q, actor, enrollmentId)),
      });
    }
    const form = await req.formData();
    const token = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(form.get("token"));
    const file = form.get("signature");
    if (
      file !== null &&
      (typeof file === "string" ||
        file.type !== "image/png" ||
        !allowedSize(file.size) ||
        form.get("consent") !== "yes")
    )
      throw Error("INVALID");
    const bytes = file ? new Uint8Array(await file.arrayBuffer()) : undefined;
    return reply({ data: await transaction((q) => signing(q, token, bytes)) });
  } catch (error) {
    if (error instanceof Issue) return apiError(error.status, error.code, error.message);
    const code = error instanceof Error ? error.message : "";
    if (code === "INCOMPLETE_TERMS")
      return apiError(422, code, "Enrollment terms are incomplete or inconsistent. Ask staff to check the agreement before signing.");
    if (code === "EXPIRED" || code === "ALREADY_COLLECTED")
      return apiError(410, "EXPIRED", "This signing link expired or was used. Ask staff for a new link.");
    if (code === "DENIED") return apiError(403, code, "Access denied.");
    return apiError(400, "INVALID", "Unable to process this signing request.");
  }
}
