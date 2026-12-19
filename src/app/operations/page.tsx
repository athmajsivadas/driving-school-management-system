import Workspace from "@/components/layout/Workspace";
import { demo } from "@/lib/db";
export const dynamic = "force-dynamic";
export default function Page() {
  return <Workspace operations demo={demo} />;
}
