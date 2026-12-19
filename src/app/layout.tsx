// These styles apply across the app. Individual screens can also define their own layout rules.
import "./globals.css";
export const metadata = { title: "FirstGear · Lesson planner" };
// Wrap every page in the same HTML document. Global CSS imported here applies across screens.
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
