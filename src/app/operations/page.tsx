import Workspace from "@/components/layout/Workspace";
import { demo } from "@/lib/db";
export const dynamic = "force-dynamic";
// This page connects the URL to the operations screen.
export default function Page() {
  return <Workspace operations demo={demo} />;
}
