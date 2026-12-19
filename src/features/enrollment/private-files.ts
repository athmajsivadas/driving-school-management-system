import type { Query } from "../../lib/db";

type Metadata = {
  studentId: string;
  kind: string;
  enrollmentId: string | null;
  path: string;
};

// Both writes run on the caller's transaction. Never include content in request_log.
export async function saveDocument(
  q: Query,
  actor: string,
  key: string,
  metadata: Metadata,
  mediaType: string,
  bytes: Uint8Array,
) {
  const { rows } = await q(
    "select school_action($1,'upload',$2::jsonb,$3) as receipt",
    [actor, JSON.stringify(metadata), key],
  );
  const receipt = rows[0].receipt;
  await q(
    "insert into firstgear_private.document_files(document_id,media_type,content) values($1,$2,$3) on conflict(document_id) do nothing",
    [receipt.id, mediaType, Buffer.from(bytes)],
  );
  return receipt;
}

// Check who may read this document before returning private file contents.
export async function readDocument(
  q: Query,
  actor: string,
  body: { studentId: string; id: string },
) {
  const { rows } = await q(
    "select school_action($1,'download',$2::jsonb,null) as path",
    [actor, JSON.stringify(body)],
  );
  const file = (
    await q(
      "select media_type,content from firstgear_private.document_files where document_id=$1",
      [body.id],
    )
  ).rows[0];
  if (!file) return { legacyPath: String(rows[0].path) };
  const extension =
    file.media_type === "application/pdf"
      ? "pdf"
      : file.media_type === "image/png"
        ? "png"
        : "jpg";
  return {
    response: new Response(new Uint8Array(file.content), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": file.media_type,
        "Content-Disposition":
          'attachment; filename="firstgear-document.' + extension + '"',
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    }),
  };
}
