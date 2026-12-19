// /api/bookings/[id]/move - Replace a booking in one transaction so a failed move preserves the original slot.
export { route as POST } from "@/features/bookings/http";
