-- Creative Online Typing Test: Supabase database setup
-- Run the complete script in Supabase Dashboard > SQL Editor.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Student',
  role text not null default 'student' check (role in ('student','admin')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', 'Student'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create table if not exists public.paragraphs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  language text not null check (language in ('Hindi','English')),
  content text not null,
  duration_minutes integer not null check (duration_minutes in (1,5,10,15)),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  paragraph_id uuid not null references public.paragraphs(id),
  gross_wpm numeric(8,2) not null default 0,
  net_wpm numeric(8,2) not null default 0,
  accuracy numeric(5,2) not null default 0,
  correct_chars integer not null default 0,
  incorrect_chars integer not null default 0,
  typed_chars integer not null default 0,
  duration_seconds integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists results_created_at_idx on public.results(created_at desc);
create index if not exists results_user_id_idx on public.results(user_id);
create index if not exists results_net_wpm_idx on public.results(net_wpm desc);

alter table public.profiles enable row level security;
alter table public.paragraphs enable row level security;
alter table public.results enable row level security;

drop policy if exists "Authenticated users can read profiles" on public.profiles;
create policy "Authenticated users can read profiles" on public.profiles for select to authenticated using (true);

drop policy if exists "Authenticated users can read active paragraphs" on public.paragraphs;
create policy "Authenticated users can read active paragraphs" on public.paragraphs for select to authenticated using (is_active = true or public.is_admin());
drop policy if exists "Admins can insert paragraphs" on public.paragraphs;
create policy "Admins can insert paragraphs" on public.paragraphs for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "Admins can update paragraphs" on public.paragraphs;
create policy "Admins can update paragraphs" on public.paragraphs for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins can delete paragraphs" on public.paragraphs;
create policy "Admins can delete paragraphs" on public.paragraphs for delete to authenticated using (public.is_admin());

drop policy if exists "Authenticated users can read results for leaderboard" on public.results;
create policy "Authenticated users can read results for leaderboard" on public.results for select to authenticated using (true);
drop policy if exists "Students can insert own results" on public.results;
create policy "Students can insert own results" on public.results for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Admins can delete results" on public.results;
create policy "Admins can delete results" on public.results for delete to authenticated using (public.is_admin());

-- IMPORTANT: After registering your own account through the website,
-- replace YOUR_EMAIL with the email used for your account and run:
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR_EMAIL');
