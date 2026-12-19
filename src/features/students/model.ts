import { z } from "zod";
export const id = z.string().uuid();
export const note = z.string().trim().max(1500);
export const student = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 -]{7,20}$/)
    .refine((x) => x.replace(/\D/g, "").length >= 7),
  email: z.union([z.literal(""), z.string().email()]),
  address: note,
  pickupLocation: note,
  emergencyContact: note,
  hasLL: z.boolean(),
  hasDL: z.boolean(),
});
export type Student = z.infer<typeof student> & {
  id: string;
  status: "prospect" | "active" | "completed";
};
export const blank = {
  name: "",
  phone: "",
  email: "",
  address: "",
  pickupLocation: "",
  emergencyContact: "",
  hasLL: false,
  hasDL: false,
};
export function filterRows<
  T extends { name: string; phone: string; status: string },
>(rows: T[], search: string, status: string) {
  return rows.filter(
    (r) =>
      (!status || r.status === status) &&
      [r.name, r.phone].some((v) =>
        v.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
}
