import Planner from "@/features/bookings/Planner";
import { demo } from "@/lib/db";
export const dynamic = "force-dynamic";
export default function Page() {
  return <Planner operations demo={demo} />;
}
