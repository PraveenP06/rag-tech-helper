"use client";

import { useEffect, useState } from "react";
import type { AuthChangeEvent, Session, User, UserResponse } from "@supabase/supabase-js";

import { getBrowserSupabase } from "@/lib/supabase/browser-client";

export type UserState = { user: User | null; loading: boolean };

/** The signed-in end user, if any, kept in sync with Supabase Auth's session. */
export function useUser(): UserState {
  const [state, setState] = useState<UserState>({ user: null, loading: true });

  useEffect(() => {
    let active = true;

    let supabase: ReturnType<typeof getBrowserSupabase>;
    try {
      supabase = getBrowserSupabase();
    } catch (error) {
      console.warn("Auth unavailable.", error);
      Promise.resolve().then(() => {
        if (active) setState({ user: null, loading: false });
      });
      return;
    }

    supabase.auth.getUser().then(({ data }: UserResponse) => {
      if (active) setState({ user: data.user, loading: false });
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event: AuthChangeEvent, session: Session | null) => {
        if (active) setState({ user: session?.user ?? null, loading: false });
      },
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return state;
}
