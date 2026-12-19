import { demo } from "@/lib/db";
import { Workspace } from "@/features/students/Workspace";
export const dynamic = "force-dynamic";
// This page connects the URL to the student screen.
export default async function Page() {
  return <Workspace demo={demo} />;
}
