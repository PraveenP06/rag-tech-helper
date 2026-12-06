"use client";

import Link from "next/link";

import { useUser } from "@/lib/auth/use-user";
import { getBrowserSupabase } from "@/lib/supabase/browser-client";

const linkClass =
  "text-sm font-medium text-zinc-600 underline-offset-4 hover:text-black hover:underline dark:text-zinc-400 dark:hover:text-zinc-50";

/** Shows who's signed in (with a log-out link), or a log-in link when nobody is. */
export function AuthStatus() {
  const { user, loading } = useUser();

  if (loading) return null;

  if (!user) {
    return (
      <Link href="/login" className={linkClass}>
        Log in
      </Link>
    );
  }

  const username = typeof user.user_metadata.username === "string" ? user.user_metadata.username : user.email;

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-zinc-600 dark:text-zinc-400">{username}</span>
      <button type="button" onClick={() => getBrowserSupabase().auth.signOut()} className={linkClass}>
        Log out
      </button>
    </div>
  );
}
