"use client";
import { createClient } from "@supabase/supabase-js";

// The browser uses the public project URL and publishable key. Private database credentials stay on the server.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// One browser session for the dashboard, planner, admissions and operations.
export const auth = url && key ? createClient(url, key).auth : null;
