-- Zorqade — Free Supabase Backend Schema
-- Run this entire script ONCE inside your Supabase Dashboard → SQL Editor.

-- 1. PROFILES TABLE (stores Player / Developer role and studio info)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  email text not null,
  is_developer boolean not null default false,
  studio_name text,
  website text,
  bio text,
  developer_since timestamptz,
  created_at timestamptz not null default now()
);

-- 2. GAMES TABLE
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'Arcade',
  description text not null,
  controls text default 'Use keyboard or mouse inside the game window.',
  tags text[] not null default '{}',
  source_type text not null check (source_type in ('file', 'url')),
  game_url text,
  game_storage_path text,
  thumbnail_url text,
  icon_url text,
  portrait_cover_url text,
  screenshots text[] not null default '{}',
  game_id_slug text,
  engine text default 'HTML5',
  short_description text,
  orientation text default 'Landscape',
  viewport_w integer default 1280,
  viewport_h integer default 720,
  progress_save text default 'None',
  video_url text,
  release_notes text,
  status text not null default 'Published',
  build_size bigint default 0,
  uploader_id uuid not null references public.profiles (id) on delete cascade,
  uploader_name text not null,
  plays integer not null default 0,
  created_at timestamptz not null default now()
);

-- 3. LIKES TABLE
create table if not exists public.game_likes (
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (game_id, user_id)
);

-- 4. COMMENTS TABLE
create table if not exists public.game_comments (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  username text not null,
  text text not null,
  created_at timestamptz not null default now()
);

-- 5. SAFE PLAY COUNT INCREMENT FUNCTION
create or replace function public.increment_game_plays(p_game_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_plays integer;
begin
  update public.games
  set plays = plays + 1
  where id = p_game_id
  returning plays into new_plays;
  return coalesce(new_plays, 0);
end;
$$;

grant execute on function public.increment_game_plays(uuid) to anon, authenticated;

-- 6. AUTO-CREATE PROFILE ON SIGN UP (optional safety trigger)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 7. GRANT API ACCESS + ENABLE ROW LEVEL SECURITY (RLS)
grant usage on schema public to anon, authenticated;

grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;

grant select on public.games to anon, authenticated;
grant insert, update, delete on public.games to authenticated;

grant select on public.game_likes to anon, authenticated;
grant insert, delete on public.game_likes to authenticated;

grant select on public.game_comments to anon, authenticated;
grant insert, delete on public.game_comments to authenticated;

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.game_likes enable row level security;
alter table public.game_comments enable row level security;

-- Profiles policies (emails are PRIVATE to the account owner)
drop policy if exists "Public profiles are readable" on public.profiles;
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles for select using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert with check (auth.uid() = id and is_developer = false);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- Safe public view (no email column exposed)
create or replace view public.public_profiles as
  select id, username, is_developer, studio_name, website, bio, developer_since, created_at
  from public.profiles;
grant select on public.public_profiles to anon, authenticated;

-- Games policies (ONLY registered Developers can submit Draft / Pending Review; cannot fake plays or self-publish!)
drop policy if exists "Games are publicly readable" on public.games;
create policy "Games are publicly readable"
  on public.games for select using (status = 'Published' or auth.uid() = uploader_id);

drop policy if exists "Developers can insert games" on public.games;
create policy "Developers can insert games"
  on public.games for insert with check (
    auth.uid() = uploader_id
    and plays = 0
    and status in ('Draft', 'Pending Review')
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_developer = true
    )
  );

drop policy if exists "Developers can update own games" on public.games;
create policy "Developers can update own games"
  on public.games for update
  using (auth.uid() = uploader_id)
  with check (
    auth.uid() = uploader_id
    and status in ('Draft', 'Pending Review', 'Unlisted')
  );

-- Prevent direct tampering with plays counter via UPDATE
create or replace function public.protect_game_plays()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.plays := old.plays;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_game_plays on public.games;
create trigger trg_protect_game_plays
  before update on public.games
  for each row execute procedure public.protect_game_plays();

drop policy if exists "Developers can delete own games" on public.games;
create policy "Developers can delete own games"
  on public.games for delete using (auth.uid() = uploader_id);

-- Likes policies
drop policy if exists "Likes are publicly readable" on public.game_likes;
create policy "Likes are publicly readable"
  on public.game_likes for select using (true);

drop policy if exists "Users can like games" on public.game_likes;
create policy "Users can like games"
  on public.game_likes for insert with check (auth.uid() = user_id);

drop policy if exists "Users can unlike games" on public.game_likes;
create policy "Users can unlike games"
  on public.game_likes for delete using (auth.uid() = user_id);

-- Comments policies
drop policy if exists "Comments are publicly readable" on public.game_comments;
create policy "Comments are publicly readable"
  on public.game_comments for select using (true);

drop policy if exists "Users can post comments" on public.game_comments;
create policy "Users can post comments"
  on public.game_comments for insert with check (auth.uid() = user_id);

drop policy if exists "Users can delete own comments" on public.game_comments;
create policy "Users can delete own comments"
  on public.game_comments for delete using (auth.uid() = user_id);

-- 8. PUBLIC STORAGE BUCKET FOR UPLOADED HTML5 GAMES & COVER IMAGES
insert into storage.buckets (id, name, public)
values ('zorqade-games', 'zorqade-games', true)
on conflict (id) do nothing;

drop policy if exists "Public read zorqade-games" on storage.objects;
create policy "Public read zorqade-games"
  on storage.objects for select using (bucket_id = 'zorqade-games');

drop policy if exists "Developers upload zorqade-games" on storage.objects;
create policy "Developers upload zorqade-games"
  on storage.objects for insert with check (
    bucket_id = 'zorqade-games'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_developer = true
    )
  );

drop policy if exists "Developers update own zorqade-games" on storage.objects;
create policy "Developers update own zorqade-games"
  on storage.objects for update using (
    bucket_id = 'zorqade-games' and auth.uid() = owner
  );

drop policy if exists "Developers delete own zorqade-games" on storage.objects;
create policy "Developers delete own zorqade-games"
  on storage.objects for delete using (
    bucket_id = 'zorqade-games' and auth.uid() = owner
  );
