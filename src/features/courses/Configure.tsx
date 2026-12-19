"use client";
import { numeric } from "../../lib/numeric";
import { useState } from "react";
import { api } from "../students/client";
import { Field, grid, primary, panel, useAction } from "../students/ui";
import { rupees, type Course } from "./catalogue";
// Collect the course settings that staff use when preparing a new enrollment.
export function Configure({
  courses,
  reload,
}: {
  courses: Course[];
  reload: () => void;
}) {
  const [selected, select] = useState("");
  const c = courses.find((x) => x.id === selected) ?? courses[0];
  const { run, notice, busy } = useAction();
  if (!c) return null;
  return (
    <details className={panel}>
      <summary className="cursor-pointer font-semibold">
        Course settings · {courses.length} courses
      </summary>
      <p>
        Changes apply to future enrollments. Existing agreements keep their
        original terms.
      </p>
      <Field label="Course">
        <select value={c.id} onChange={(e) => select(e.target.value)}>
          {courses.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {rupees(x.pricePaise)}
            </option>
          ))}
        </select>
      </Field>
      <form
        className={grid}
        key={JSON.stringify(c)}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (!confirm("Update " + c.name + " for future enrollments?")) return;
          void run(async () => {
            await api("courses", {
              courseId: c.id,
              originalPrice: c.pricePaise,
              pricePaise: Math.round(Number(f.get("price")) * 100),
              practicalCount: Number(f.get("practical")),
              durationMinutes: Number(f.get("duration")),
              simulatorCount: Number(f.get("simulator")),
              benefits: f.get("benefits"),
            });
            reload();
          }, "Catalogue updated");
        }}
      >
        <Field
          label={c.perLesson ? "Price per lesson (₹)" : "Course price (₹)"}
        >
          <input
            name="price"
            required
            {...numeric("money",.01,200000)}
            defaultValue={c.pricePaise / 100}
          />
        </Field>
        <Field label="Practical lessons">
          <input
            name="practical"
            {...numeric("integer",1,100)}
            readOnly={c.perLesson}
            required
            defaultValue={c.practicalCount}
          />
        </Field>
        <Field label="Minutes per lesson">
          <input
            name="duration"
            {...numeric("integer",5,180)}
            required
            defaultValue={c.durationMinutes}
          />
        </Field>
        <Field label="Simulator sessions">
          <input
            name="simulator"
            {...numeric("integer",0,100)}
            required
            defaultValue={c.simulatorCount}
          />
        </Field>
        <Field label="Benefits">
          <textarea
            name="benefits"
            required
            maxLength={500}
            defaultValue={c.benefits}
          />
        </Field>
        <button className={primary} disabled={busy}>
          Save course
        </button>
      </form>
      {notice}
    </details>
  );
}
