"use client";
import { useState } from "react";
import { Intake } from "../enquiries/Intake";
import { trialRequest, type Receipt } from "../enquiries/model";
import { Dashboard } from "../student-dashboard/Dashboard";
import { api } from "./client";
import { button, useAction } from "./ui";
export type TrialSlot = Parameters<typeof trialRequest>[2];
type Props = {
  version?: number;
  selectTrial: (
    studentId: string,
    courseId: string,
  ) => Promise<TrialSlot | null>;
  book: (enrollmentId: string) => void;
  enrolled?: (receipt: Receipt) => void;
};
// Mount inside the shared staff shell. selectTrial opens the lead's slot picker.
// Switch between the enquiry directory and the selected learner's dashboard.
export function Admissions({ selectTrial, book, enrolled, version }: Props) {
  const [invitation, setInvitation] = useState<Receipt["invitation"]>();
  const [resume, setResume] = useState<string>();
  const [student, open] = useState<string>();
  const { run, notice } = useAction();
  if (student)
    return (
      <>
        <button className={button} onClick={() => { setInvitation(undefined); open(undefined); }}>
          Back to admissions
        </button>
        <Dashboard initialInvitation={invitation} key={version} studentId={student} staff book={book}
          resumeEnrollment={() => { setResume(student); open(undefined); window.scrollTo(0, 0); }} />
      </>
    );
  return (
    <>
      {notice}
      <Intake
        resumeStudentId={resume}
        openStudent={(id) => { setResume(undefined); open(id); }}
        onEnrolled={(receipt) => {
          setResume(undefined);
          setInvitation(receipt.invitation);
          open(receipt.studentId);
          enrolled?.(receipt);
        }}
        openTrial={(studentId, courseId) =>
          void run(async () => {
            const slot = await selectTrial(studentId, courseId);
            if (!slot) return;
            await api("bookings", trialRequest(studentId, courseId, slot));
            open(studentId);
          }, "")
        }
      />
    </>
  );
}
