import { notFound } from "next/navigation";
import Page from "../page";
export const dynamic = "force-dynamic";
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
  return <Page />;
}
