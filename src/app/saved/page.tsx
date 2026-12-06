import type { Metadata } from "next";

import { AuthStatus } from "../auth-status";
import { HomeLink } from "../home-link";
import { SavedInstructionsUI } from "./saved-ui";

export const metadata: Metadata = {
  title: "Saved steps · RAG Tech Helper",
  description: "Step-by-step instructions you've saved from the chatbot",
};

export default function SavedPage() {
  return (
    <div className="flex flex-1 justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-2xl flex-1 flex-col gap-8 bg-white px-6 py-14 dark:bg-black sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <HomeLink />
          <AuthStatus />
        </div>
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
            Saved steps
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Instructions you&apos;ve saved from the chat, so you don&apos;t have to ask again.
          </p>
        </header>
        <SavedInstructionsUI />
      </main>
    </div>
  );
}
