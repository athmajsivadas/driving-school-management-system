import { demo } from "@/lib/db";
import { Workspace } from "@/features/students/Workspace";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <Workspace demo={demo} studentId={(await params).id} linked />;
}
