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
    const code = error instanceof Error ? error.message : "";
    if (code === "INCOMPLETE_TERMS")
      return reply(
        { error: { message: "Enrollment terms are incomplete or inconsistent. Ask staff to check the agreement before signing." } },
        422,
      );
    const expired = ["EXPIRED", "ALREADY_COLLECTED"].includes(code);
    return reply(
      {
        error: {
          message: expired
            ? "This signing link expired or was used. Ask staff for a new link."
            : "Unable to process this signing request.",
        },
      },
      expired ? 410 : code === "DENIED" ? 403 : 400,
    );
  }
}
