# FirstGear interface guide

Use Geist with a system sans-serif fallback. Use navy #0F172A for navigation and text, #F8FAFC for page backgrounds, white for surfaces and orange #F97316 for highlights. Use navy text on orange buttons. Pair green, amber and red status indicators with explicit labels.

- Use a shared collapsible desktop sidebar and a mobile navigation drawer. Put the page title and primary action above the content.
- Use an 8 px spacing grid, 16 px body text, 24 px section headings and touch targets at least 44 px tall. Keep keyboard focus visible and label icon buttons and inputs.
- Reuse shadcn/ui controls and Lucide icons. Share a page header, status badge, money display, date filter, confirmation dialog and empty state. Use FullCalendar for the timetable and Recharts with text summaries for analytics.
- Display Indian currency grouping and local dates. Show lesson start and end together. Show available credits separately from completed lessons.
- Handle loading, empty, permission denied, conflict and retry states. Disable repeat submissions while saving. Announce failures inline and preserve entered data.

## Screen checks

| Screen | First thing the user should see |
| --- | --- |
| Learner | Next lesson, pickup, credits and Book lesson |
| Instructor | Today's ordered stops, assigned vehicle and Report breakdown |
| Staff | Student search, New enquiry and unresolved bookings |
| Owner | Date filter, collections, outstanding dues and fleet alerts |
| Guardian | Linked learner and latest progress |

Check a narrow phone screen and a desktop screen. Offer a list view of calendar slots on mobile. Confirm late cancellation with the exact credit consequence. Label simulated integrations and keep identity documents out of previews.
