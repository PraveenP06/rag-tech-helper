"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { usernameToEmail } from "@/lib/auth/username";
import { getBrowserSupabase } from "@/lib/supabase/browser-client";

type Mode = "login" | "signup";

const inputClass =
  "min-h-12 w-full rounded-md border border-black/10 bg-white px-3 text-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100";

export function LoginForm() {
  const router = useRouter();
  const usernameId = useId();
  const passwordId = useId();
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setMessage(null);

    if (mode === "signup") {
      let response: Response;
      try {
        response = await fetch("/api/signup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username, password }),
        });
      } catch {
        setPending(false);
        setMessage("Could not reach the server. Please try again.");
        return;
      }

      const responseBody = await response.json().catch(() => null);
      if (!response.ok) {
        setPending(false);
        setMessage(responseBody?.error ?? "Unable to create that account.");
        return;
      }
    }

    const { error } = await getBrowserSupabase().auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });

    setPending(false);

    if (error) {
      setMessage(mode === "login" ? "Username or password is incorrect." : error.message);
      return;
    }

    router.push("/saved");
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={usernameId} className="text-base font-medium text-zinc-700 dark:text-zinc-300">
          Username
        </label>
        <input
          id={usernameId}
          type="text"
          required
          minLength={3}
          maxLength={32}
          pattern="[a-zA-Z0-9_-]+"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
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
        <p role="alert" className="text-base text-red-700 dark:text-red-400">
          {message}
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
