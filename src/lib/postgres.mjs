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

// pg parses SSL parameters in a URI before applying pool options. Use one TLS
// configuration source, retaining the CLI and custom-CA file paths as supplied.
export function poolOptions(value, projectUrl, ca) {
  const connectionString = postgresUrl(value, projectUrl);
  if (!ca || new URL(value).searchParams.has("sslrootcert"))
    return { connectionString };
  const url = new URL(connectionString);
  if (!url.searchParams.has("sslrootcert")) return { connectionString };
  for (const key of url.searchParams.keys()) {
    if (key.startsWith("ssl") && !["sslrootcert", "sslmode"].includes(key))
      throw Error("Unexpected TLS parameter");
  }
  url.searchParams.delete("sslrootcert");
  url.searchParams.delete("sslmode");
  return { connectionString: url.href, ssl: { ca, rejectUnauthorized: true } };
}
