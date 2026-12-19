export default {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  devIndicators: false,
  outputFileTracingIncludes: { "/api/**": ["./supabase/prod-ca-2021.crt"] },
};
