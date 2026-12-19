import { transaction } from "../src/lib/db";
import { deliverOne, type Reminder } from "../src/features/bookings/reminders";

async function main() {
  const live = process.argv.includes("--send");
  const url = process.env.REMINDER_WEBHOOK;
  const token = process.env.REMINDER_TOKEN;
  async function send(row: Reminder) {
    if (!url || new URL(url).protocol !== "https:" || !token)
      throw Error("Configure a trusted HTTPS reminder webhook and token");
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        "Idempotency-Key": row.id,
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error("Reminder delivery failed");
  }
  if (!live) {
    console.log(await transaction(q=>deliverOne(q)) ? "Reminder pending" : "Queue clear");
    return;
  }
  let count = 0;
  while (count < 100 && await transaction(q=>deliverOne(q,send))) count++;
  console.log("Reminders accepted", count);
}
main().catch(() => {
  console.error("Reminder job failed. Check database and webhook configuration.");
  process.exitCode = 1;
});
