-- One row per step-by-step answer a signed-in end user saved from the chat (User Story 13).
create table if not exists public.saved_instructions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question    text not null,
  answer      text not null,
  sources     jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists saved_instructions_user_id_idx
  on public.saved_instructions (user_id, created_at desc);

-- Unlike documents/usage_logs, end users talk to this table directly (not through the
-- service role), so RLS policies - not just "no policies" - are what keeps rows private.
alter table public.saved_instructions enable row level security;

create policy "Users can view their own saved instructions"
  on public.saved_instructions for select
  using (auth.uid() = user_id);

create policy "Users can insert their own saved instructions"
  on public.saved_instructions for insert
  with check (auth.uid() = user_id);

create policy "Users can delete their own saved instructions"
  on public.saved_instructions for delete
  using (auth.uid() = user_id);
