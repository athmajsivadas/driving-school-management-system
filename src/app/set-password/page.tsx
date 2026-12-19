"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { panel, primary } from "@/features/students/ui";

export default function SetPassword() {
  const started = useRef(false);
  const [client, setClient] = useState<SupabaseClient>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Checking your setup link...");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, "", location.pathname);
    async function verify() {
      const access_token = params.get("access_token"),
        refresh_token = params.get("refresh_token");
      if (
        !access_token ||
        !refresh_token ||
        !["signup", "magiclink", "invite", "recovery", "email"].includes(
          params.get("type") || "",
        )
      )
        throw Error();
      // Never fall back to a staff session already signed in on this device.
      const isolated = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
            storageKey: "firstgear-setup",
          },
        },
      );
      const { data, error } = await isolated.auth.setSession({
        access_token,
        refresh_token,
      });
      if (error || !data.session || !data.user?.email_confirmed_at)
        throw Error();
      const response = await fetch("/api/dashboard", {
        headers: { Authorization: "Bearer " + data.session.access_token },
        cache: "no-store",
      });
      if (
        !response.ok ||
        (await response.json()).data?.profile?.role !== "learner"
      )
        throw Error();
      setClient(isolated);
      setMessage("Choose a password for " + data.user.email);
    }
    void verify().catch(() =>
      setMessage(
        "This link is invalid, expired or not linked to a learner. Ask reception for a fresh setup email.",
      ),
    );
  }, []);
  return (
    <main className="mx-auto max-w-md p-5">
      <section className={panel}>
        <h1 className="text-2xl font-bold">FirstGear learner login</h1>
        <p role="status">{message}</p>
        {client && (
          <form
            className="space-y-4"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              const form = new FormData(event.currentTarget);
              const password = String(form.get("password"));
              if (password !== form.get("repeat"))
                return setMessage("Passwords do not match.");
              setBusy(true);
              try {
                const { error } = await client.auth.updateUser({ password });
                if (error) throw error;
                setMessage(
                  "Password saved. Sign in with your email and new password.",
                );
                setClient(undefined);
                await client.auth.signOut({ scope: "local" }).catch(() => {});
              } catch {
                setMessage(
                  "Could not save. Check the password requirements or request a fresh link.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {["password", "repeat"].map((name) => (
              <label className="block" key={name}>
                {name === "password"
                  ? "New password (at least 12 characters)"
                  : "Repeat password"}
                <input
                  className="block w-full rounded-xl border p-3"
                  type="password"
                  name={name}
                  autoComplete="new-password"
                  required
                  minLength={12}
                />
              </label>
            ))}
            <button className={primary} disabled={busy}>
              Save password
            </button>
          </form>
        )}
        <Link className="block underline" href="/">
          Go to sign in
        </Link>
      </section>
    </main>
  );
}
