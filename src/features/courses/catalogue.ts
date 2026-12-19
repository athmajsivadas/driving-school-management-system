import { z } from "zod";
export const terms = z.object({
  name: z.string().trim().min(1),
  vehicleType: z.enum(["car", "scooter"]),
  pricePaise: z.number().int().positive(),
  durationMinutes: z.number().int().positive(),
  practicalCount: z.number().int().positive(),
  simulatorCount: z.number().int().nonnegative(),
  includesLicence: z.boolean(),
  perLesson: z.boolean(),
  benefits: z.string(),
});
export const course = terms.extend({ id: z.string().uuid() });
export type Course = z.infer<typeof course>;
export const rupees = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    paise / 100,
  );
// Calculate the agreed course price and lesson count, including the per-lesson Refresher option.
export function quote(c: Course, quantity: number, licensed: boolean) {
  if (c.perLesson && !licensed)
    throw new Error("Refresher requires a driving licence");
  const units = c.perLesson
    ? z.number().int().min(1).max(100).parse(quantity)
    : 1;
  return {
    ...c,
    pricePaise: c.pricePaise * units,
    practicalCount: c.practicalCount * units,
  };
}
