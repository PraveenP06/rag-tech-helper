import { z } from "zod";

import { getSupabase } from "@/lib/clients";
import { usernameSchema, usernameToEmail } from "@/lib/auth/username";

const signupSchema = z.object({
  username: usernameSchema,
  password: z.string().min(6).max(72),
});

/** Creates an already-confirmed account: no email provider, no confirmation step. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid username or password." }, { status: 400 });
  }

  const { username, password } = parsed.data;

  const { error } = await getSupabase().auth.admin.createUser({
    email: usernameToEmail(username),
    password,
    email_confirm: true,
    user_metadata: { username },
  });

  if (error) {
    const taken = error.code === "email_exists" || error.message.toLowerCase().includes("already been registered");
    return Response.json(
      { error: taken ? "That username is taken." : "Unable to create that account." },
      { status: taken ? 409 : 500 },
    );
  }

  return Response.json({ ok: true });
}
