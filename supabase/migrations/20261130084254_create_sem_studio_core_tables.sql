
create table public.sem_scripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  category text,
  language text not null default 'English',
  format text not null default '9:16',
  script_text text not null default '',
  status text not null default 'Draft' check (status in ('Draft','Needs review','Approved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.sem_content_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  platform text,
  language text,
  planned_date date,
  status text not null default 'Idea',
  notes text not null default '',
  created_at timestamptz not null default now()
);
create table public.sem_media_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  media_type text,
  language text,
  file_url text,
  notes text not null default '',
  created_at timestamptz not null default now()
);
create table public.sem_approval_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  content_type text,
  language text,
  status text not null default 'Needs review' check (status in ('Needs review','Approved','Changes requested')),
  scheduled_for timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now()
);
alter table public.sem_scripts enable row level security;
alter table public.sem_content_plans enable row level security;
alter table public.sem_media_assets enable row level security;
alter table public.sem_approval_items enable row level security;

create policy "Users manage own SEM scripts" on public.sem_scripts
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
create policy "Users manage own SEM plans" on public.sem_content_plans
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
create policy "Users manage own SEM media" on public.sem_media_assets
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
create policy "Users manage own SEM approvals" on public.sem_approval_items
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create index sem_scripts_user_updated_idx on public.sem_scripts(user_id, updated_at desc);
create index sem_plans_user_date_idx on public.sem_content_plans(user_id, planned_date);
create index sem_media_user_created_idx on public.sem_media_assets(user_id, created_at desc);
create index sem_approvals_user_created_idx on public.sem_approval_items(user_id, created_at desc);
