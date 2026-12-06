"use client";

import Link from "next/link";

import { useUser } from "@/lib/auth/use-user";
import { removeInstruction, useSavedInstructions } from "../chat/saved-instructions";

function EmptyState() {
  return (
    <p className="text-lg text-zinc-600 dark:text-zinc-400">
      You haven&apos;t saved any steps yet. When the chatbot gives you helpful instructions, tap
      &ldquo;Save these steps&rdquo; to keep them here.
    </p>
  );
}

function SignedOutState() {
  return (
    <p className="text-lg text-zinc-600 dark:text-zinc-400">
      <Link href="/login" className="underline underline-offset-2">
        Log in
      </Link>{" "}
      to see the steps you&apos;ve saved.
    </p>
  );
}

export function SavedInstructionsUI() {
  const { user, loading: userLoading } = useUser();
  const { items, loading, error, reload } = useSavedInstructions();

  if (userLoading) return null;
  if (!user) return <SignedOutState />;
  if (loading) return <p className="text-sm text-zinc-500">Loading…</p>;
  if (error) return <p className="text-base text-red-700 dark:text-red-400">{error}</p>;
  if (items.length === 0) return <EmptyState />;

  const onRemove = async (id: string) => {
    await removeInstruction(id);
    reload();
  };

  return (
    <ul className="flex flex-col gap-6">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-col gap-2 rounded-2xl border border-black/10 p-5 dark:border-white/15"
        >
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-lg font-semibold text-black dark:text-zinc-50">{item.question}</h2>
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              className="shrink-0 text-sm font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400"
            >
              Remove
            </button>
          </div>
          <p className="whitespace-pre-wrap text-base leading-relaxed text-zinc-800 dark:text-zinc-200">
            {item.answer}
          </p>
          {item.sources.length > 0 && (
            <ul className="mt-1 flex flex-col gap-1 border-t border-black/10 pt-2 dark:border-white/15">
              {item.sources.map((source) => (
                <li key={source.documentId}>
                  <a
                    href={source.sourceUrl}
                    className="text-sm text-zinc-700 underline underline-offset-2 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                  >
                    {source.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-zinc-500 dark:text-zinc-500">
            Saved {new Date(item.createdAt).toLocaleDateString("en", { dateStyle: "medium" })}
          </p>
        </li>
      ))}
    </ul>
  );
}
