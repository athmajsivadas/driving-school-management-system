import { allowedSize } from "../enrollment/documents";
import { completion } from "../training/progress";
import { z } from "zod";
import { id } from "./model";
import { enquiry, enrollment } from "../enquiries/model";
import { appointment, licence } from "../licence/dates";
import { progress, type Lesson } from "../training/progress";
import { kinds } from "../enrollment/documents";

const student = z.object({ studentId: id });
const record = student.extend({ id });
const post = {
  "students/reviews": [
    "feedback",
    student
      .extend({
        rating: z.number().int().min(1).max(5),
        feedback: z.string().trim().max(1500),
      })
      .strict(),
  ],
  "students/assessments": [
    "assess",
    completion
      .pick({ assessments: true })
      .extend({ bookingId: id })
      .strict()
      .refine((v) => v.assessments.length > 0),
  ],
  "students/assessment-drafts": [
    "draft",
    z.union([
      completion.extend({ bookingId: id, present: z.literal(true) }),
      z.object({ bookingId: id, present: z.literal(false) }).strict(),
    ]),
  ],
  courses: [
    "course",
    z
      .object({
        courseId: id,
        originalPrice: z.number().int().positive(),
        pricePaise: z.number().int().min(1).max(20000000),
        practicalCount: z.number().int().min(1).max(100),
        durationMinutes: z.number().int().min(5).max(180),
        simulatorCount: z.number().int().min(0).max(100),
        benefits: z.string().trim().min(1).max(500),
      })
      .strict(),
  ],
  guardians: [
    "guardian",
    student.extend({ guardianId: id, linked: z.boolean() }).strict(),
  ],
  enquiries: ["enquiry", enquiry],
  enrollments: ["enroll", enrollment],
  "enrollments/invite": ["invite", z.object({enrollmentId:id}).strict()],
  "enrollments/finish": ["finish", record],
  licences: ["licence", licence],
  "rto-tests": ["rto", appointment],
  "rto-tests/result": [
    "result",
    record.extend({ result: z.enum(["pass", "fail"]) }),
  ],
  "documents/verify": ["verify", record],
  "documents/download": ["download", record],
  "examinations/start": [
    "start",
    student.extend({
      topic: z.enum(["Road signs", "Traffic awareness"]).optional(),
    }),
  ],
  "examinations/review": ["review", record],
  "examinations/submit": [
    "submit",
    record.extend({ answers: z.record(id, z.number().int().min(0).max(2)) }),
  ],
} as const;
type Backend = {
  session: (request: Request) => Promise<string | null>;
  rpc: (
    name: "school_action",
    args: {
      actor: string;
      op: string;
      body: unknown;
      request_key_in: string | null;
    },
  ) => PromiseLike<{ data: unknown; error: null | { message: string } }>;
  saveDocument?: (
    actor: string,
    key: string,
    metadata: {
      studentId: string;
      kind: string;
      enrollmentId: string | null;
      path: string;
    },
    mediaType: string,
    bytes: Uint8Array,
  ) => Promise<unknown>;
  readDocument?: (
    actor: string,
    body: { studentId: string; id: string },
  ) => Promise<{ response?: Response; legacyPath?: string }>;
  // Compatibility for pre-existing private bucket files and isolated adapters.
  privateFiles: {
    upload: (path: string, file: File) => PromiseLike<{ error: unknown }>;
    createSignedUrl: (
      path: string,
      seconds: number,
    ) => PromiseLike<{ data: { signedUrl: string } | null; error: unknown }>;
  };
  payments?: (
    actor: string,
    studentId: string,
  ) => Promise<{ outstandingPaise: number; paidPaise: number }>;
};
const errors: Record<string, [number, string]> = {
  AGE_REQUIRED: [
    422,
    "A date of birth confirming age 18 or older is required.",
  ],
  GUARDIAN_INCOMPLETE: [
    422,
    "Enter the guardian’s name, relationship and phone together.",
  ],
  ALREADY_COLLECTED: [
    409,
    "This document is already on file. Refresh the learner record.",
  ],
  INVITE_COOLDOWN: [429,"Wait 60 seconds before requesting another setup email."],
  EMAIL_REQUIRED: [422,"Add the learner’s email to the enquiry before enrollment."],
  DELIVERY: [503,"Email could not be sent. Check mail settings or retry later."],
  AUTH: [401, "Sign in to continue."],
  DENIED: [403, "You cannot access this record."],
  MISSING: [404, "Record not found."],
  MULTIPART_REQUIRED: [415, "Use multipart/form-data to upload a document."],
  MALFORMED_UPLOAD: [400, "Could not read the multipart upload."],
  INVALID: [422, "Check the submitted details and eligibility."],
  CONFLICT: [409, "This record has changed. Refresh and try again."],
  SLOT_CONFLICT: [409, "Choose another time."],
  VEHICLE_UNAVAILABLE: [409, "Choose an available practice vehicle."],
  TEST_TOO_EARLY: [422, "Wait 30 days from licence issue."],
  STORAGE_DISABLED: [
    503,
    "Private storage is unavailable. No document was saved.",
  ],
  RESERVATION_DISABLED: [
    503,
    "RTO reservations are awaiting the shared planner adapter.",
  ],
  FAILED: [500, "Could not save or load data. Please retry."],
};
// Convert database field names such as student_id into browser-friendly names such as studentId.
function camel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camel);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k
          .replace(/_([a-z])/g, (_, c) => c.toUpperCase())
          .replace(/^has(Ll|Dl)$/, (_, c) => "has" + c.toUpperCase()),
        camel(v),
      ]),
    );
  return value;
}
const respond = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
// Match the incoming student request to a supported operation and validate its data before calling the backend.
export function routes(backend: Backend) {
  return async (request: Request) => {
    try {
      const actor = await backend.session(request);
      if (!actor) throw Error("AUTH");
      const path = new URL(request.url).pathname.replace(/^\/api\//, "");
      const key =
        request.method === "POST"
          ? z
              .string()
              .trim()
              .min(1)
              .max(128)
              .parse(request.headers.get("Idempotency-Key"))
          : null;
      // Pass the verified identity and validated input to the database operation.
      async function invoke(op: string, body: unknown) {
        const { data, error } = await backend.rpc("school_action", {
          actor: actor!,
          op,
          body,
          request_key_in: key,
        });
        if (error) throw Error(error.message);
        return camel(data);
      }
      let data: unknown;
      if (request.method === "GET") {
        const [, sid, action] =
          /^students\/([^/]+)\/(progress|profile|attempts)$/.exec(path) ?? [];
        if (path === "students/access") data = await invoke("access", {});
        else if (path === "enquiries") data = await invoke("directory", {});
        else if (action) {
          const input = student.parse({ studentId: sid });
          data = await invoke(action, input);
          if (action === "progress") {
            const { name, lessons, total } = data as {
              name: string;
              lessons: Lesson[];
              total: number;
            };
            data = { name, ...progress(lessons, total) };
          }
          if (action === "profile") {
            const payments =
              (await backend.payments?.(actor, sid).catch(() => null)) ?? null;
            data = { ...(data as object), payments };
          }
        } else throw Error("MISSING");
      } else if (request.method === "POST" && path === "documents") {
        if (!/^multipart\/form-data(?:\s*;|$)/i.test(request.headers.get("content-type") ?? ""))
          throw Error("MULTIPART_REQUIRED");
        const form = await request.formData().catch(() => {
          throw Error("MALFORMED_UPLOAD");
        });
        const studentId = id.parse(form.get("studentId")),
          kind = z.enum(kinds).parse(form.get("kind"));
        const profile = (await invoke("profile", { studentId })) as {
          enrollments: { id: string }[];
        };
        const enrollmentId =
          kind === "Signature" ? id.parse(form.get("enrollmentId")) : null;
        if (
          enrollmentId &&
          !profile.enrollments.some((x) => x.id === enrollmentId)
        )
          throw Error("INVALID");
        if (kind === "Signature" && form.get("consent") !== "yes")
          throw Error("INVALID");
        const file = form.get("file");
        if (!file || typeof file === "string" || !allowedSize(file.size))
          throw Error("INVALID");
        const bytes = new Uint8Array(await file.arrayBuffer());
        const magic = Array.from(bytes.slice(0, 8)).join(",");
        const valid =
          (file.type === "image/png" && magic === "137,80,78,71,13,10,26,10") ||
          (file.type === "image/jpeg" && magic.startsWith("255,216,255,")) ||
          (file.type === "application/pdf" &&
            magic.startsWith("37,80,68,70,45,"));
        if (!valid || (kind === "Signature" && file.type !== "image/png"))
          throw Error("INVALID");
        const hash = async (buf: BufferSource) =>
          Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)))
            .map((x) => x.toString(16).padStart(2, "0"))
            .join("");
        const objectPath =
          studentId +
          "/" +
          (await hash(
            new TextEncoder().encode(actor + ":" + key + ":" + kind),
          )) +
          "-" +
          (await hash(bytes));
        if (backend.saveDocument)
          return respond({
            data: await backend.saveDocument(
              actor,
              key!,
              { studentId, kind, enrollmentId, path: objectPath },
              file.type,
              bytes,
            ),
          });
        const upload = await backend.privateFiles.upload(objectPath, file);
        if (
          upload.error &&
          (upload.error as { error?: string }).error !== "Duplicate"
        )
          throw Error("FAILED");
        data = await invoke("upload", {
          studentId,
          kind,
          enrollmentId,
          path: objectPath,
        });
      } else if (request.method === "POST" && Object.hasOwn(post, path)) {
        const [op, schema] = post[path as keyof typeof post];
        const body = schema.parse(await request.json());
        if (op === "download" && backend.readDocument) {
          const file = await backend.readDocument(actor, record.parse(body));
          if (file.response) return file.response;
          if (!file.legacyPath) throw Error("MISSING");
          data = file.legacyPath;
        } else data = await invoke(op, body);
        if (op === "download") {
          const link = await backend.privateFiles.createSignedUrl(
            String(data),
            60,
          );
          if (!link.data || link.error) throw Error("FAILED");
          data = link.data;
        }
      } else throw Error("MISSING");
      return respond({ data });
    } catch (error) {
      const code =
        error instanceof z.ZodError || error instanceof SyntaxError
          ? "INVALID"
          : error instanceof Error && Object.hasOwn(errors, error.message)
            ? error.message
            : "FAILED";
      const [status, message] = errors[code];
      return respond({ error: { code, message } }, status);
    }
  };
}
