import { readFileSync } from "node:fs";
export default {
  // The proxy has a separate bundle. Inline only the public CA, never connection secrets.
  env: { FIRSTGEAR_PUBLIC_CA: readFileSync("supabase/prod-ca-2021.crt", "utf8") },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  devIndicators: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
  outputFileTracingIncludes: { "/api/**": ["./supabase/prod-ca-2021.crt"] },
};
