"use client";
import { useData, panel, button, useAction } from "./ui";
import type { Mark } from "../training/progress";
import { local, api, type Profile } from "./client";
import { Dashboard } from "../student-dashboard/Dashboard";
import { Attendance, LinkedProgress } from "../training/Training";
import { useEffect,type ReactNode } from "react";
// Use the server's list of linked students and assigned lessons to decide which records to show.
export function Access({
  children,
  book,
  version,
}: {
  children: ReactNode;
  book: (id: string) => void;
  version: number;
}) {
  const { data, state, reload } = useData<{
    role: string;
    assigned: {
      id: string;
      name: string;
      startsAt: string;
      endsAt: string;
      kind: string;
      status: string;
      draft: null | {
        actualMinutes?: number;
        present: boolean;
        assessments?: Mark[];
      };
    }[];
    students: { id: string; name: string }[];
  }>("students/access");
  useEffect(()=>{
    const id = new URLSearchParams(location.search).get("lesson");
    if(!id || !data?.assigned.some(x=>x.id===id))return;
    const item = document.getElementById("assessment-"+id);
    if(item instanceof HTMLDetailsElement){
      const group=item.parentElement;
      if(group instanceof HTMLDetailsElement)group.open=true;
      item.open=true;
      item.scrollIntoView({block:"start"});
    }
  },[data]);
  if (!data) return state;
  const assessment = data.assigned.length > 0 && (
    <details className={panel}>
      <summary className="cursor-pointer font-semibold">
        Lesson assessments · {data.assigned.length} bookings
      </summary>
      {data.assigned.map((x) => (
        <details key={x.id} id={"assessment-"+x.id}>
          <summary className="cursor-pointer py-3">
            {local(x.startsAt)} · {x.name} · {x.kind}{" "}
            {x.status === "completed"
              ? "· Awaiting assessment"
              : x.draft && "· Draft saved"}
          </summary>
          <Attendance
            bookingId={x.id}
            completed={x.status === "completed"}
            reportAbsence={
              Date.parse(x.endsAt) <= Date.now() && x.status === "confirmed"
                ? async (id) => {
                    await api("bookings/" + id + "/complete", {
                      present: false,
                    });
                  }
                : undefined
            }
            draft={x.draft}
            minutes={
              x.draft?.actualMinutes ??
              Math.round(
                (Date.parse(x.endsAt) - Date.parse(x.startsAt)) / 60000,
              )
            }
            onComplete={reload}
          />
        </details>
      ))}
    </details>
  );
  if (["admin", "staff"].includes(data.role))
    return (
      <>
        <a className={button} href="/operations">
          Operations and billing
        </a>
        {assessment}
        {children}
      </>
    );
  if (!data.students.length && !assessment)
    return (
      <section className={panel}>
        No learner is linked to this account. Contact the school office.
      </section>
    );
  if (data.role === "learner")
    return (
      <Dashboard
        key={version}
        studentId={data.students[0].id}
        staff={false}
        book={book}
      />
    );
  return (
    <div className="space-y-6">
      {assessment}
      {data.students.map((x) => (
        <LinkedProgress key={x.id} studentId={x.id} />
      ))}
    </div>
  );
}
// Link a verified guardian account to a learner so the parent can view that learner's progress.
export function GuardianLinks({
  profile,
  reload,
}: {
  profile: Profile;
  reload: () => void;
}) {
  const { run, busy, notice } = useAction();
  if (!profile.guardians) return null;
  return (
    <details className={panel}>
      <summary className="cursor-pointer font-semibold">
        Guardian access · {profile.guardians.filter((g) => g.linked).length}{" "}
        linked
      </summary>
      <p>
        Only link a verified guardian. This grants access to driving progress
        and instructor feedback.
      </p>
      {!profile.guardians.length && (
        <p>No guardian accounts provisioned yet.</p>
      )}
      {profile.guardians.map((g) => (
        <div
          className="flex flex-wrap items-center justify-between gap-2"
          key={g.id}
        >
          <span>
            {g.name} · {g.id.slice(-8)}
          </span>
          <button
            className={button}
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  (g.linked ? "Remove" : "Grant") +
                    " progress access for " +
                    g.name +
                    " · " +
                    profile.student.name +
                    "?",
                )
              )
                void run(async () => {
                  await api("guardians", {
                    studentId: profile.student.id,
                    guardianId: g.id,
                    linked: !g.linked,
                  });
                  reload();
                }, "Access updated");
            }}
          >
            {g.linked ? "Revoke access" : "Link guardian"}
          </button>
        </div>
      ))}
      {notice}
    </details>
  );
}
