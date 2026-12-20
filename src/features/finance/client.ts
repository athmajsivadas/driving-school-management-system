import type { Send } from "./Controls";
// Translate a form action into its API request and refresh the operations data after success.
export function sender(token: string, refresh: () => void): Send {
  return async (action, body, key, id) => {
    const path =
      action === "payments"
        ? "/api/invoices/" + encodeURIComponent(id ?? "") + "/payments"
        : action === "breakdowns"
          ? "/api/vehicles/" + encodeURIComponent(id ?? "") + "/breakdowns"
          : "/api/operations/" + encodeURIComponent(action);
    const response = await fetch(path, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    if (!response.ok || !("data" in json))
      throw Error(json.error?.message ?? "Unable to save. Retry.");
    if(action!=="vehicleImpact")refresh();
    return json.data;
  };
}
