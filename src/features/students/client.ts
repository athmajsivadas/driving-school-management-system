import type { Student } from "./model";
import type { Course } from "../courses/catalogue";
import type { Enquiry } from "../enquiries/model";
import type { Lesson } from "../training/progress";
export type LL = {
  id: string;
  studentId: string;
  stage: string;
  issuedOn: string | null;
  expiresOn: string | null;
};
export type Directory = {
  admin: boolean;
  readiness: {
    studentId: string;
    score: number;
    total: number;
    ready: boolean;
  }[];
  students: Student[];
  courses: Course[];
  enquiries: (Omit<Enquiry, "contact" | "status"> & {
    studentId: string;
    id: string;
    status: Enquiry["status"] | "Converted";
  })[];
  licences: LL[];
};
export type Profile = {
  guardians: { id: string; name: string; linked: boolean }[] | null;
  student: Student;
  review: { rating: number; feedback: string } | null;
  history:
    | {
        id: string;
        source: string;
        status: string;
        notes: string;
        trial: boolean;
        timing: string;
        createdAt: string;
        followUpAt: string | null;
        convertedAt: string | null;
        course: string;
      }[]
    | null;
  enrollments: {
    id: string;
    terms: Course;
    pricePaise: number;
    practicalCount: number;
    availableCredits: number;
    status: string;
  }[];
  licence: LL | null;
  lessons: Lesson[];
  documents: {
    id: string;
    kind: string;
    verifiedAt: string | null;
    enrollmentId: string | null;
    createdAt: string;
  }[];
  tests: {
    id: string;
    licenceId: string;
    startsAt: string;
    attemptNumber: number;
    result: string | null;
  }[];
  notifications: string[];
  payments: {
    invoiceCount?: number;
    extraTraining?: string[];
    outstandingPaise: number;
    paidPaise: number;
  } | null;
};
export type Attempt = {
  id: string;
  score: number;
  total: number;
  submittedAt: string;
  ready: boolean;
  threshold: number;
};
export const local = (instant: string) =>
  new Date(instant).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
let bearer: string | undefined;
// Keep the current access token available for subsequent student API calls.
export function setBearer(value: string | undefined) {
  bearer = value;
}
// Student screens use this helper to send authenticated requests and read the shared API response format.
export async function api<T>(
  path: string,
  body?: unknown,
  key = crypto.randomUUID() as string,
): Promise<T> {
  const form = body instanceof FormData;
  const auth: Record<string, string> = bearer
    ? { Authorization: "Bearer " + bearer }
    : {};
  const res = await fetch(
    "/api/" + path,
    body === undefined
      ? { cache: "no-store", headers: auth }
      : {
          method: "POST",
          headers: {
            ...auth,
            "Idempotency-Key": key,
            ...(form ? {} : { "Content-Type": "application/json" }),
          },
          body: form ? body : JSON.stringify(body),
        },
  );
  if (
    path === "documents/download" &&
    res.ok &&
    res.headers.get("Content-Disposition")?.startsWith("attachment")
  ) {
    return (await res.blob()) as T;
  }
  const json = await res.json();
  if (!res.ok) throw Error(json.error?.message ?? "Request failed");
  return json.data;
}
