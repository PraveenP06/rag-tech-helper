import { z } from "zod";

/** Letters, digits, underscore or hyphen; matches the `username` input's own `pattern`. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_-]{3,32}$/, "Usernames can only have letters, numbers, _ and -, and must be 3-32 characters.");

/**
 * Supabase Auth is keyed by email, so a username becomes a fake address under the
 * reserved ".invalid" TLD (RFC 2606) - never a real, deliverable email.
 */
export function usernameToEmail(username: string): string {
  return `${username.toLowerCase()}@users.invalid`;
}
