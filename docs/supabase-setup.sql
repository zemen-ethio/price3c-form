-- Supabase SQL (run in Supabase SQL Editor)
-- Project: https://qpzgbdomkbwoydtykzte.supabase.co
-- Purpose: auth profiles/roles + API/AI gateway logging on Supabase Postgres.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'merchant' check (role in ('merchant','admin')),
  merchant_name text,
  merchant_status text not null default 'pending' check (merchant_status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, role, merchant_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'role', 'merchant'),
    new.raw_user_meta_data ->> 'merchant_name'
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Profiles policies (users read own; admins read/manage all)
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role='admin'));
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role='admin'));

-- API / AI gateway request log (middleware/gateway observability)
create table if not exists public.api_gateway_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id),
  route text not null,
  method text not null,
  status_code int,
  source text default 'form.price3c.com',
  merchant_id uuid,
  branch_id uuid,
  model text,              -- for AI gateway calls
  tokens_in int,
  tokens_out int,
  latency_ms int,
  meta jsonb default '{}'::jsonb
);

alter table public.api_gateway_logs enable row level security;
create policy "gateway_logs_admin_read" on public.api_gateway_logs
  for select using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role='admin'));
create policy "gateway_logs_insert_service" on public.api_gateway_logs
  for insert with check (true);

-- Optional: merchant/branch tables if you move full app DB to Supabase Postgres.
-- (The FastAPI app can point DATABASE_URL to Supabase Postgres connection string.)
