import { z } from "zod";
import { note } from "../students/model";
export const skills = [
  "Steering",
  "Clutch control",
  "Gear shifting",
  "Braking",
  "Reverse parking",
  "Hill start",
  "Traffic awareness",
  "Lane discipline",
  "Mirror usage",
  "Road confidence",
] as const;
export const assessment = z.object({
  skill: z.enum(skills),
  rating: z.number().int().min(1).max(5),
  notes: note,
});
export const completion = z.object({
  actualMinutes: z.number().int().positive(),
  assessments: z
    .array(assessment)
    .refine((a) => new Set(a.map((v) => v.skill)).size === a.length),
});
export type Mark = z.infer<typeof assessment>;
export type Lesson = {
  id: string;
  enrollmentId: string | null;
  kind: string;
  startsAt: string;
  endsAt: string;
  status: string;
  vehicleId: string | null;
  assessments: Mark[];
};
export function progress(history: Lesson[], total: number) {
  const done = history
    .filter((l) => l.status === "completed")
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const ratings = done.flatMap((l) => l.assessments);
  const latest = new Map(ratings.map((a) => [a.skill, a]));
  const count = (kind: string) => done.filter((l) => l.kind === kind).length;
  const completedLessons = count("practical");
  return {
    completedLessons,
    theory: count("theory"),
    simulator: count("simulator"),
    percentage: total
      ? Math.min(100, Math.round((100 * completedLessons) / total))
      : 0,
    skills: Array.from(latest.values()),
    latestFeedback:
      ratings
        .map((r) => r.notes)
        .filter(Boolean)
        .at(-1) ?? "",
    recommendations: Array.from(latest.values())
      .filter((a) => a.rating <= 2)
      .map(
        (a) =>
          "Practise " +
          a.skill.toLowerCase() +
          " with your instructor next lesson.",
      ),
  };
}
