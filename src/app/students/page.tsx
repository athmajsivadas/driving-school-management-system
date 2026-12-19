import { demo } from "@/lib/db";
import { Workspace } from "@/features/students/Workspace";
export const dynamic = "force-dynamic";
export default async function Page() {
  return <Workspace demo={demo} />;
}
