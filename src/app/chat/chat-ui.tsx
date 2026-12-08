"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { useUser } from "@/lib/auth/use-user";
import type { AnswerQuestionResult, AnswerSource } from "@/lib/rag/answer";
import { saveInstruction } from "./saved-instructions";
import { isLanguageCode, LANGUAGE_NAMES, SUPPORTED_LANGUAGES, type LanguageCode } from "@/lib/rag/languages";
import { splitAnswerLines } from "./answer-lines";

type Role = "user" | "assistant";
type MessageStatus = "done" | "pending" | "error";

type Message = {
  id: string;
  role: Role;
  text: string;
  status: MessageStatus;
  sources?: readonly AnswerSource[];
  /** The question this answer responds to; only set on assistant messages, used to save it. */
  question?: string;
  translation?: AnswerQuestionResult["translation"];
  translationError?: boolean;
};

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Calls the existing /api/chat endpoint built in src/app/api/chat/route.ts. */
async function askBackend(question: string, language: LanguageCode): Promise<AnswerQuestionResult> {
  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(language === "en" ? { question } : { question, language }),
    });
  } catch {
    throw new Error("Could not reach the server. Please check your connection and try again.");
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body.error === "string" ? body.error : `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return body as AnswerQuestionResult;
}

const bubbleBaseClass = "max-w-[80%] rounded-2xl px-4 py-3 text-lg leading-relaxed break-words";

function SourceList({ sources }: { sources: readonly AnswerSource[] }) {
  return (
    <div className="mt-3 border-t border-black/10 pt-2 dark:border-white/15">
      <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">Sources</p>
      <ul className="mt-1 flex flex-col gap-1">
        {sources.map((source) => {
          const isExternal = /^https?:\/\//i.test(source.sourceUrl);
          return (
            <li key={source.documentId}>
              <a
                href={source.sourceUrl}
                className="text-base text-zinc-700 underline underline-offset-2 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {source.title}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const saveLinkClass =
  "mt-3 inline-block text-sm font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400";

function SaveButton({ message }: { message: Message }) {
  const { user, loading: userLoading } = useUser();
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  if (userLoading) return null;

  if (!user) {
    return (
      <Link href="/login" className={saveLinkClass}>
        Log in to save these steps
      </Link>
    );
  }

  const onClick = async () => {
    setState("saving");
    try {
      await saveInstruction({
        question: message.question ?? "",
        answer: message.text,
        sources: message.sources ?? [],
      });
      setState("saved");
    } catch {
      setState("error");
    }
  };

  if (state === "saved") {
    return <p className={saveLinkClass}>✓ Saved</p>;
  }

  return (
    <button type="button" onClick={onClick} disabled={state === "saving"} className={saveLinkClass}>
      {state === "saving" ? "Saving…" : state === "error" ? "Couldn't save, try again" : "Save these steps"}
    </button>
  );
}

function AnswerText({ text }: { text: string }) {
  return splitAnswerLines(text).map((line, index) => (
    <span key={index} className={`block ${/^\d{1,2}[.)]\s/.test(line) ? "mt-2" : index > 0 ? "mt-3" : ""}`}>
      {line}
    </span>
  ));
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  const isPending = message.status === "pending";
  const isError = message.status === "error";
  const hasDistinctTranslation = Boolean(
    message.translation && message.translation.text.trim() !== message.text.trim(),
  );

  const srPrefix = isUser
    ? "You said: "
    : isPending
      ? "Assistant is thinking: "
      : isError
        ? "Something went wrong: "
        : "Assistant said: ";

  const toneClass = isUser
    ? "bg-foreground text-background"
    : isError
      ? "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
      : "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100";

  return (
    <li className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`${bubbleBaseClass} ${toneClass} ${isPending ? "animate-pulse" : ""}`}>
        <span className="sr-only">{srPrefix}</span>
        <AnswerText text={message.text} />
        {!isPending && !isError && message.translation && hasDistinctTranslation && (
          <div className="mt-3 border-t border-black/10 pt-3 dark:border-white/15">
            <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
              {LANGUAGE_NAMES.get(message.translation.language as LanguageCode) ?? message.translation.language}
            </p>
            <AnswerText text={message.translation.text} />
          </div>
        )}
        {!isPending && !isError && message.translationError && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
            Translation was unavailable, so the English answer is shown.
          </p>
        )}
        {!isPending && !isError && message.sources && message.sources.length > 0 && (
          <SourceList sources={message.sources} />
        )}
        {!isUser && !isPending && !isError && <SaveButton message={message} />}
      </div>
    </li>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <p className="text-xl font-semibold text-zinc-800 dark:text-zinc-100">
        Ask a question to get started
      </p>
      <p className="max-w-sm text-base text-zinc-600 dark:text-zinc-400">
        For example: &ldquo;How do I video call my grandson?&rdquo; or &ldquo;How do I make my
        phone text bigger?&rdquo;
      </p>
    </div>
  );
}

export function ChatUI() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [language, setLanguage] = useState<LanguageCode>("en");
  const inputId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  // Keeps the newest message in view as the conversation grows.
  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;

    const userMessage: Message = { id: createId(), role: "user", text, status: "done" };
    const pendingId = createId();
    const pendingMessage: Message = {
      id: pendingId,
      role: "assistant",
      text: "Thinking…",
      status: "pending",
      question: text,
    };

    setMessages((current) => [...current, userMessage, pendingMessage]);
    setDraft("");
    setPending(true);

    askBackend(text, language)
      .then((result) => {
        setMessages((current) =>
          current.map((message) =>
            message.id === pendingId
              ? {
                  ...message,
                  text: result.answer,
                  status: "done",
                  sources: result.sources,
                  translation: result.translation,
                  translationError: result.translationError,
                }
              : message,
          ),
        );
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
        setMessages((current) =>
          current.map((entry) => (entry.id === pendingId ? { ...entry, text: message, status: "error" } : entry)),
        );
      })
      .finally(() => setPending(false));
  };

  return (
    <div className="flex flex-1 flex-col">
      {messages.length === 0 ? (
        <EmptyState />
      ) : (
        <ul
          ref={listRef}
          aria-live="polite"
          className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-6 sm:px-8"
        >
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
        </ul>
      )}

      <form
        onSubmit={onSubmit}
        className="flex items-end gap-3 border-t border-black/10 bg-white px-4 py-4 dark:border-white/15 dark:bg-black sm:px-8"
      >
        <label htmlFor="chat-language" className="sr-only">Response language</label>
        <select
          id="chat-language"
          aria-label="Response language"
          value={language}
          onChange={(event) => {
            const next = event.target.value;
            if (isLanguageCode(next)) {
              setLanguage(next);
            }
          }}
          className="min-h-12 max-w-40 rounded-full border border-black/10 bg-white px-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100"
        >
          {SUPPORTED_LANGUAGES.map(([code, name]) => (
            <option key={code} value={code}>{name}</option>
          ))}
        </select>
        <label htmlFor={inputId} className="sr-only">
          Type your question
        </label>
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          placeholder="Type your question here…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="min-h-12 flex-1 rounded-full border border-black/10 bg-white px-5 text-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={pending || !draft.trim()}
          className="min-h-12 rounded-full bg-foreground px-6 text-lg font-medium text-background transition-colors hover:bg-[#383838] disabled:opacity-50 dark:hover:bg-[#ccc]"
        >
          {pending ? "Sending…" : "Send"}
        </button>
      </form>
    </div>
  );
}
