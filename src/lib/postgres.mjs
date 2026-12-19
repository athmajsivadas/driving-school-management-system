import { resolve } from "node:path";

// pg reads the CA from sslrootcert when parsing the connection string.
// Keep this trust scoped to database connections, never to global HTTPS.
// Validate the database target and configure certificate verification for hosted Supabase connections.
export function postgresUrl(value, projectUrl, requireHosted = false) {
  if (!URL.canParse(value)) throw Error("Configure DATABASE_URL.");
  const url = new URL(value);
  // A pooler identifies the project through the database username. A direct connection includes it in the hostname.
  const pooler = url.hostname.endsWith(".pooler.supabase.com");
  const direct = /^db\.[a-z0-9-]+\.supabase\.co$/.test(url.hostname);
  if (!pooler && !direct && !requireHosted) return value;
  const project = URL.canParse(projectUrl)
    ? new URL(projectUrl).hostname.split(".")[0]
    : null;
  if (
    !project ||
    !(pooler
      ? url.username === "postgres." + project
      : direct && url.hostname === "db." + project + ".supabase.co") ||
    url.searchParams.getAll("sslmode").length !== 1 ||
    url.searchParams.get("sslmode") !== "verify-full" ||
    url.searchParams.has("host")
  )
    throw Error("Check the Supabase project and use sslmode=verify-full.");
  if (!url.searchParams.has("sslrootcert"))
    url.searchParams.set(
      "sslrootcert",
      resolve("supabase", "prod-ca-2021.crt"),
    );
  return url.href;
}
