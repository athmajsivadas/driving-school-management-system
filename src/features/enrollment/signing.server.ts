import { z } from "zod";
import { allowedSize } from "./documents";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Query } from "../../lib/db";
import { saveDocument } from "./private-files";

const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

// Create a short-lived signing link tied to one enrollment. A replacement link invalidates the earlier one.
export async function invite(q: Query, actor: string, enrollmentId: string) {
  const token = randomBytes(32).toString("hex");
  const { rows } = await q(
    `insert into firstgear_private.signature_requests(enrollment_id,requested_by,token_hash)
    select e.id,p.id,$3 from enrollments e join profiles p on p.id=$1 and p.role in ('admin','staff')
    where e.id=$2 and e.status='active' and not exists (select from documents where enrollment_id=e.id and kind='Signature')
    on conflict(enrollment_id) do update set requested_by=excluded.requested_by,token_hash=excluded.token_hash,expires_at=excluded.expires_at
    returning expires_at`,
    [actor, enrollmentId, digest(token)],
  );
  if (!rows.length) throw Error("DENIED");
  return { token, expiresAt: rows[0].expires_at };
}

const positive = z.number().int().positive();
const agreement = z.object({
  name: z.string().trim().min(1),
  course: z.string().trim().min(1),
  pricePaise: positive,
  lessons: positive,
  minutes: positive,
  benefits: z.string().trim().min(1),
});

// Opening the link checks its validity. Submitting the signature also uses up the single-use link.
export async function signing(q: Query, token: string, signature?: Uint8Array) {
  const hash = digest(token);
  const {
    rows: [entry],
  } = await q(
    `select r.enrollment_id,r.requested_by,e.student_id,s.name,e.price_paise,e.practical_count,e.duration_minutes,e.terms
    from firstgear_private.signature_requests r join enrollments e on e.id=r.enrollment_id
    join students s on s.id=e.student_id join profiles p on p.id=r.requested_by
    where token_hash=$1 and expires_at>now() and e.status='active' and p.role in ('admin','staff')
    and not exists (select from documents where enrollment_id=e.id and kind='Signature')
    for update of r,e`,
    [hash],
  );
  if (!entry) throw Error("EXPIRED");
  // The enrollment snapshot is raw PostgreSQL JSON, unlike the camel-cased profile.
  const terms = agreement.safeParse({
    name: entry.name,
    course: entry.terms?.name,
    pricePaise: entry.price_paise,
    lessons: entry.practical_count,
    minutes: entry.terms?.duration_minutes ?? entry.terms?.durationMinutes,
    benefits: entry.terms?.benefits,
  });
  if (!terms.success || terms.data.minutes !== entry.duration_minutes)
    throw Error("INCOMPLETE_TERMS");
  if (!signature) return terms.data;
  if (
    signature.length < 33 ||
    !allowedSize(signature.length) ||
    !Buffer.from(signature.subarray(0, 8)).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    )
  )
    throw Error("INVALID");
  await saveDocument(
    q,
    entry.requested_by,
    randomUUID(),
    {
      studentId: entry.student_id,
      enrollmentId: entry.enrollment_id,
      kind: "Signature",
      path: entry.student_id + "/" + randomUUID(),
    },
    "image/png",
    signature,
  );
  await q(
    "delete from firstgear_private.signature_requests where token_hash=$1",
    [hash],
  );
  return { signed: true };
}
