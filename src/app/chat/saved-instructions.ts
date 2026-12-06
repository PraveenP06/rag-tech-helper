"use client";

import { useEffect, useState } from "react";

import { useUser } from "@/lib/auth/use-user";
import type { AnswerSource } from "@/lib/rag/answer";
import { getBrowserSupabase } from "@/lib/supabase/browser-client";

export type SavedInstruction = {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly sources: readonly AnswerSource[];
  readonly createdAt: string;
};

const TABLE = "saved_instructions";

type Row = {
  id: string;
  question: string;
  answer: string;
  sources: AnswerSource[];
  created_at: string;
};

const fromRow = (row: Row): SavedInstruction => ({
  id: row.id,
  question: row.question,
  answer: row.answer,
  sources: row.sources,
  createdAt: row.created_at,
});

/** Saves one answer for the signed-in user. `user_id` is filled in by the table's default (auth.uid()). */
export async function saveInstruction(entry: {
  question: string;
  answer: string;
  sources: readonly AnswerSource[];
}): Promise<void> {
  const { error } = await getBrowserSupabase().from(TABLE).insert({
    question: entry.question,
    answer: entry.answer,
    sources: entry.sources,
  });
  if (error) throw new Error(error.message);
}

export async function removeInstruction(id: string): Promise<void> {
  const { error } = await getBrowserSupabase().from(TABLE).delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export type SavedInstructionsState = {
  readonly items: readonly SavedInstruction[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly reload: () => void;
};

/** The signed-in user's saved answers. Row Level Security scopes the query to their own rows. */
export function useSavedInstructions(): SavedInstructionsState {
  const { user, loading: userLoading } = useUser();
  const [state, setState] = useState<{ items: readonly SavedInstruction[]; loading: boolean; error: string | null }>({
    items: [],
    loading: true,
    error: null,
  });

  const [reloadToken, setReloadToken] = useState(0);
  const reload = () => setReloadToken((token) => token + 1);

  useEffect(() => {
    if (userLoading || !user) return;

    let active = true;
    getBrowserSupabase()
      .from(TABLE)
      .select("id, question, answer, sources, created_at")
      .order("created_at", { ascending: false })
      .then((result: { data: Row[] | null; error: { message: string } | null }) => {
        if (!active) return;
        if (result.error) {
          setState({ items: [], loading: false, error: result.error.message });
          return;
        }
        setState({ items: (result.data ?? []).map(fromRow), loading: false, error: null });
      });

    return () => {
      active = false;
    };
  }, [user, userLoading, reloadToken]);

  if (userLoading) return { items: [], loading: true, error: null, reload };
  if (!user) return { items: [], loading: false, error: null, reload };

  return { ...state, reload };
}
