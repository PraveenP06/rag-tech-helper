import type { Metadata } from "next";
import Link from "next/link";

import { AuthStatus } from "../auth-status";
import { HomeLink } from "../home-link";
import { ChatUI } from "./chat-ui";

export const metadata: Metadata = {
  title: "Chat · RAG Tech Helper",
  description: "Ask a question and get a simple, grounded answer",
};

export default function ChatPage() {
  return (
    <div className="flex flex-1 justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-2xl flex-1 flex-col bg-white dark:bg-black">
        <header className="flex flex-col gap-1 border-b border-black/10 px-4 py-6 dark:border-white/15 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <HomeLink />
            <div className="flex items-center gap-4">
              <AuthStatus />
              <Link
                href="/saved"
                className="text-sm font-medium text-zinc-600 underline-offset-4 hover:text-black hover:underline dark:text-zinc-400 dark:hover:text-zinc-50"
              >
                Saved steps →
              </Link>
            </div>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
            Tech Helper Chat
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Ask a tech question in plain language and get simple, step-by-step help.
          </p>
        </header>
        <ChatUI />
      </main>
    </div>
  );
}
