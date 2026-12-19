// The default run checks for pending work. Passing --send enables delivery through the configured webhook.
import { transaction } from "../src/lib/db";
import { deliverOne, queueFleetNotices, inDeliveryWindow, type Reminder } from "../src/features/bookings/reminders";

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
    console.log(await deliverOne(transaction) ? "Reminder pending" : "Queue clear");
    return;
  }
  if (!url || new URL(url).protocol !== "https:" || !token)
    throw Error("Missing delivery configuration");
  await transaction(queueFleetNotices);
  let failed = 0, processed = 0;
  while (processed < 100) {
    const result = await deliverOne(transaction,send,inDeliveryWindow(new Date()));
    if (!result) break;
    processed++;
    if (result === "failed") failed++;
  }
  console.log("Reminders processed", processed, "failures", failed);
  if (failed) process.exitCode=1;
}
main().catch(() => {
  console.error("Reminder job failed. Check database and webhook configuration.");
  process.exitCode = 1;
});
