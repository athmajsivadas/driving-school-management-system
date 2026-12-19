import { notFound } from "next/navigation";
import Page from "../page";
export const dynamic = "force-dynamic";
// Next.js turns the folder name [role] into a parameter. Await params before checking the URL.
export default async function RolePage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  if (
    !["admin", "staff", "student", "instructor", "parent"].includes(
      (await params).role,
    )
  )
    notFound();
  // The URL selects a valid entry point. The signed-in school profile determines access.
  return <Page />;
}
