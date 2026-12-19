import { phone } from "../../lib/numeric";
import { z } from "zod";
export const id = z.string().uuid();
export const note = z.string().trim().max(1500);
export const student = z.object({
  name: z.string().trim().min(1).max(100),
  phone,
  dateOfBirth: z.union([z.literal(""), z.iso.date()]).default(""),
  guardianName: z.string().trim().max(100).default(""),
  guardianRelationship: z.string().trim().max(60).default(""),
  guardianPhone: z.union([z.literal(""), phone]).default(""),
  email: z.union([z.literal(""), z.string().email()]),
  address: note,
  pickupMinutes: z.union([z.string().regex(/^(?:[0-9]{1,2}|1[01][0-9]|120)?$/),z.number().int().min(0).max(120)]).nullish(),
  pickupLocation: note,
  emergencyContact: z.union([z.literal(""), phone]),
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
  dateOfBirth: "",
  guardianName: "",
  guardianRelationship: "",
  guardianPhone: "",
  email: "",
  address: "",
  pickupMinutes: "",
  pickupLocation: "",
  emergencyContact: "",
  hasLL: false,
  hasDL: false,
};
// Calculate completed years on the chosen date, accounting for birthdays later in the year.
export function ageOn(birth: string, today: string) {
  if (!birth || birth > today) return null;
  return (
    Number(today.slice(0, 4)) -
    Number(birth.slice(0, 4)) -
    Number(today.slice(5) < birth.slice(5))
  );
}
// Apply the user's search and filter choices to the displayed records.
export function filterRows<
  T extends { name: string; phone: string; status: string },
>(rows: T[], search: string, status: string) {
  return rows.filter(
    (r) =>
      (!status || r.status === status) &&
      (r.name.toLowerCase().includes(search.trim().toLowerCase()) ||
        (!!search.replace(/\D/g, "") &&
          /^[+0-9 -]+$/.test(search.trim()) &&
          r.phone.replace(/\D/g, "").includes(search.replace(/\D/g, "")))),
  );
}
