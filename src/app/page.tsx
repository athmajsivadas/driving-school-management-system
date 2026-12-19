import Workspace from "@/components/layout/Workspace";
import { demo } from "@/lib/db";
// Render on each request so the running server can choose the demo or live configuration.
export const dynamic = "force-dynamic";
// Next.js renders this entry page on the server. Workspace handles sign-in and screen changes in the browser.
export default function Page() {
  return <Workspace demo={demo} />;
}
