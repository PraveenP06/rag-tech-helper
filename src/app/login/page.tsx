import type { Metadata } from "next";

import { HomeLink } from "../home-link";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Log in · RAG Tech Helper",
  description: "Log in or create an account to save step-by-step instructions",
};

export default function LoginPage() {
  return (
    <div className="flex flex-1 justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-md flex-1 flex-col gap-8 bg-white px-6 py-14 dark:bg-black sm:px-10">
        <HomeLink />
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">Log in</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Log in or create a free account to save step-by-step instructions from the chat.
          </p>
        </header>
        <LoginForm />
      </main>
    </div>
  );
}
