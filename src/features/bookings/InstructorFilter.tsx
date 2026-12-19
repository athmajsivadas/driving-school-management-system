import { useState } from "react";

// Keep the selected preference in React state and show only matching instructors and time slots.
export function useInstructorFilter<
  T extends {
    instructorId: string;
    instructor: string;
    womanInstructor?: boolean;
  },
>(available: T[] | undefined, reset?: () => void) {
  const [preferred, setPreferred] = useState("");
  // Map uses the instructor ID as a key so each instructor appears once across all available slots.
  const names = new Map(available?.map((s) => [s.instructorId, s.instructor]));
  const preference =
    preferred === "woman" ? "woman" : preferred ? "specific" : "any";
  const slots =
    preferred === "woman"
      ? available?.filter((s) => s.womanInstructor)
      : preferred
        ? available?.filter((s) => s.instructorId === preferred)
        : available;
  const filter = (
    <label>
      Preferred instructor
      <select
        value={preferred}
        onChange={(e) => {
          setPreferred(e.target.value);
          reset?.();
        }}
      >
        <option value="">Any available instructor</option>
        <option value="woman">Woman instructor</option>
        {preferred && preferred !== "woman" && !names.has(preferred) && (
          <option value={preferred}>Selected instructor unavailable</option>
        )}
        {Array.from(names, ([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  return { slots, filter, preferred, setPreferred, preference };
}
