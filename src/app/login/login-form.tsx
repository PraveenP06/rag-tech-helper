"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { getBrowserSupabase } from "@/lib/supabase/browser-client";

type Mode = "login" | "signup";

const inputClass =
  "min-h-12 w-full rounded-md border border-black/10 bg-white px-3 text-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100";

export function LoginForm() {
  const router = useRouter();
  const emailId = useId();
  const passwordId = useId();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setMessage(null);

    const supabase = getBrowserSupabase();
    const { data, error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });

    setPending(false);

    if (error) {
      setMessage({ kind: "error", text: error.message });
      return;
    }

    // Signing up with email confirmation turned on returns a user but no session yet.
    if (mode === "signup" && !data.session) {
      setMessage({ kind: "info", text: "Check your email to confirm your account, then log in." });
      return;
    }

    router.push("/saved");
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={emailId} className="text-base font-medium text-zinc-700 dark:text-zinc-300">
          Email
        </label>
        <input
          id={emailId}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={passwordId} className="text-base font-medium text-zinc-700 dark:text-zinc-300">
          Password
        </label>
        <input
          id={passwordId}
          type="password"
          required
          minLength={6}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
      </div>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={
            message.kind === "error"
              ? "text-base text-red-700 dark:text-red-400"
              : "text-base text-zinc-600 dark:text-zinc-400"
          }
        >
          {message.text}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-12 rounded-full bg-foreground px-6 text-lg font-medium text-background transition-colors hover:bg-[#383838] disabled:opacity-50 dark:hover:bg-[#ccc]"
      >
        {pending ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
      </button>

      <button
        type="button"
        onClick={() => {
          setMode(mode === "login" ? "signup" : "login");
          setMessage(null);
        }}
        className="self-start text-base font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400"
      >
        {mode === "login" ? "Need an account? Sign up" : "Already have an account? Log in"}
      </button>
    </form>
  );
}
