import { z } from "zod";
import { id } from "../students/model";
import { instant } from "../enquiries/model";
export const day = z.string().date();
export function puneDate(instant: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    instant,
  );
}
export function timeline(
  issue: string,
  recorded: string | null,
  today = puneDate(new Date()),
) {
  const d = new Date(day.parse(issue));
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 7, 0));
  last.setUTCDate(Math.min(d.getUTCDate(), last.getUTCDate()));
  const expiry = iso(last);
  d.setUTCDate(d.getUTCDate() + 30);
  const eligibleOn = iso(d);
  const until = recorded && day.parse(recorded) < expiry ? recorded : expiry;
  const days = (Date.parse(until) - Date.parse(today)) / 86400000;
  return {
    eligibleOn,
    daysRemaining: Math.max(0, days),
    until,
    expiry,
    discrepancy: !!recorded && recorded !== expiry,
    alert:
      days <= 0 ? "Expired" : days <= 30 ? "Expires in " + days + " days" : "",
    eligible: today >= eligibleOn && today < until,
  };
}
export const appointment = z
  .object({ licenceId: id, vehicleId: id, startsAt: instant, endsAt: instant })
  .strict()
  .refine((x) => Date.parse(x.endsAt) > Date.parse(x.startsAt));
export const licence = z
  .object({
    studentId: id,
    stage: z.enum(["Documents", "Applied", "Issued"]),
    issuedOn: day.nullable(),
    expiresOn: day.nullable(),
  })
  .refine((x) =>
    x.stage === "Issued"
      ? !!x.issuedOn &&
        x.issuedOn <= puneDate(new Date()) &&
        (!x.expiresOn || x.expiresOn > x.issuedOn)
      : !x.issuedOn && !x.expiresOn,
  );
