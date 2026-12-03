"use client";

import { useSyncExternalStore } from "react";

import type { AnswerSource } from "@/lib/rag/answer";

export type SavedInstruction = {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly sources: readonly AnswerSource[];
  readonly savedAt: string;
};

const STORAGE_KEY = "saved-instructions";
const SAVED_EVENT = "saved-instructions-change";

// useSyncExternalStore requires a stable snapshot reference when nothing changed,
// so the parsed list is cached and only re-parsed when the raw storage value changes.
let cachedRaw: string | null = null;
let cachedParsed: readonly SavedInstruction[] = [];

function readAll(): readonly SavedInstruction[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return cachedParsed;
  }
  if (raw === cachedRaw) return cachedParsed;

  cachedRaw = raw;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    cachedParsed = Array.isArray(parsed) ? parsed : [];
  } catch {
    cachedParsed = [];
  }
  return cachedParsed;
}

function writeAll(entries: readonly SavedInstruction[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  window.dispatchEvent(new Event(SAVED_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(SAVED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SAVED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The user's saved answers, kept in localStorage so they survive a reload with no account needed. */
const EMPTY: readonly SavedInstruction[] = [];

export function useSavedInstructions(): readonly SavedInstruction[] {
  return useSyncExternalStore(subscribe, readAll, () => EMPTY);
}

export function saveInstruction(entry: SavedInstruction) {
  const current = readAll();
  if (current.some((item) => item.id === entry.id)) return;
  writeAll([entry, ...current]);
}

export function removeInstruction(id: string) {
  writeAll(readAll().filter((item) => item.id !== id));
}
