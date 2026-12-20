import type { Profile } from "../students/client";
export function application(
  p: Pick<Profile, "student" | "licence" | "documents">,
) {
  const s = p.student;
  return [
    s.name,
    s.dateOfBirth || "Birth date pending",
    s.address || "Address pending",
    s.phone,
    "Learner licence: " +
      (p.licence?.issuedOn ?? "not issued") +
      " / expiry " +
      (p.licence?.expiresOn ?? "pending"),
    ...[
      "ID proof",
      "Address proof",
      "Photograph",
      "Signature",
      "Learner licence",
    ].map((kind) => {
      const matches = p.documents.filter((d) => d.kind === kind);
      return (
        kind +
        " - " +
        (matches.some((d) => d.verifiedAt)
          ? "verified"
          : matches.length
            ? "awaiting verification"
            : "missing")
      );
    }),
  ];
}
