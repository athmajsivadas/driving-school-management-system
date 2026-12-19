// The default run checks for pending work. Passing --send enables delivery through the configured webhook.
import { transaction } from "../src/lib/db";
import { deliverOne, queueFleetNotices, inDeliveryWindow, deliveryAdapter } from "../src/features/bookings/reminders";

async function main() {
  const live = process.argv.includes("--send");
  const send=deliveryAdapter();
  if (!live) {
    console.log(await deliverOne(transaction) ? "Dry run: reminder pending. Skips fleet generation and delivery." : "No queued reminder is due. Dry run skips fleet generation and delivery.");
    return;
  }
  if (!send)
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
