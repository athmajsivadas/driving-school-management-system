import { z } from "zod";
import { student, id, note } from "../students/model";
export const stages = [
  "New",
  "Contacted",
  "Trial Scheduled",
  "Trial Completed",
  "Not Interested",
] as const;
export const enquiry = z.object({
  id: id.optional(),
  studentId: id.optional(),
  contact: student,
  source: z.enum(["Phone", "WhatsApp", "Walk-in"]),
  courseId: id,
  vehicle: z.enum(["car", "scooter"]),
  timing: note,
  followUpAt: z.string().datetime({ offset: true }).nullable(),
  notes: note,
  trial: z.boolean(),
  status: z.enum(stages),
});
export type Enquiry = z.infer<typeof enquiry>;
export const enrollment = z
  .object({
    enquiryId: id,
    courseId: id,
    quantity: z.number().int().min(1).max(100).default(1),
    expectedPaise: z.number().int().positive().optional(),
  })
  .strict();
export type Receipt = {
  invitation?: import("../enrollment/accounts").InviteResult;
  studentId: string;
  enrollmentId: string;
  availableCredits: number;
};
export const instant = z.string().datetime({ offset: true });
// Build the trial booking details from the enquiry so staff can reuse the same learner information.
export function trialRequest(
  studentId: string,
  courseId: string,
  slot: { preference?:string; startsAt: string; vehicleId: string; instructorId: string },
) {
  return { studentId, courseId, ...slot, kind: "trial" as const };
}
