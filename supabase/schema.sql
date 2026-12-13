-- Spendwise schema. Paste into Supabase > SQL Editor > Run.
create extension if not exists pgcrypto;

-- PROFILES
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  currency text default 'PKR',
  privacy_mode boolean default false,
  plan text default 'free' check (plan in ('free','premium')),
  created_at timestamptz default now()
);

-- FAMILY
create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text unique default substr(md5(random()::text),1,8),
  created_at timestamptz default now()
);
create table if not exists family_members (
  family_id uuid references families(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  primary key (family_id, user_id)
);

-- ACCOUNTS
create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'bank' check (kind in ('bank','cash','wallet','card','gold','investment','property','loan')),
  balance numeric(14,2) not null default 0,
  is_liability boolean not null default false,
  zakatable boolean not null default true,
  shared_family_id uuid references families(id) on delete set null,
  created_at timestamptz default now()
);

-- CATEGORIES
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  icon text default 'tag',
  kind text not null default 'expense' check (kind in ('expense','income'))
);

-- TRANSACTIONS
create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid references accounts(id) on delete set null,
  category_id uuid references categories(id) on delete set null,
  kind text not null check (kind in ('expense','income')),
  amount numeric(14,2) not null check (amount > 0),
  merchant text,
  note text,
  source text default 'manual' check (source in ('manual','scan','import')),
  receipt_url text,
  occurred_on date not null default current_date,
  created_at timestamptz default now()
);
create index if not exists tx_user_date on transactions(user_id, occurred_on desc);

-- BUDGETS
create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid references categories(id) on delete cascade,
  monthly_limit numeric(14,2) not null,
  auto_adjust boolean default true,
  unique (user_id, category_id)
);

-- GOALS
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  family_id uuid references families(id) on delete set null,
  name text not null,
  target numeric(14,2) not null,
  saved numeric(14,2) not null default 0,
  due_on date,
  created_at timestamptz default now()
);

-- LENDING LEDGER
create table if not exists loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  person text not null,
  direction text not null check (direction in ('lent','borrowed')),
  amount numeric(14,2) not null,
  repaid numeric(14,2) not null default 0,
  due_on date,
  created_at timestamptz default now()
);

-- BILLS (Bill Radar + Forecast)
create table if not exists bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  amount numeric(14,2) not null,
  due_day int not null check (due_day between 1 and 31),
  is_income boolean default false
);

-- SADAQAH
create table if not exists sadaqah (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount numeric(14,2) not null,
  note text,
  given_on date default current_date
);

-- ROW LEVEL SECURITY
alter table profiles enable row level security;
alter table families enable row level security;
alter table family_members enable row level security;
alter table accounts enable row level security;
alter table categories enable row level security;
alter table transactions enable row level security;
alter table budgets enable row level security;
alter table goals enable row level security;
alter table loans enable row level security;
alter table bills enable row level security;
alter table sadaqah enable row level security;

create or replace function is_family_member(fid uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from family_members where family_id = fid and user_id = auth.uid());
$$;

create policy "own profile" on profiles for all using (id = auth.uid()) with check (id = auth.uid());

create policy "family read" on families for select using (owner_id = auth.uid() or is_family_member(id));
create policy "family create" on families for insert with check (owner_id = auth.uid());
create policy "family owner edit" on families for update using (owner_id = auth.uid());
create policy "family owner delete" on families for delete using (owner_id = auth.uid());

create policy "members read" on family_members for select using (user_id = auth.uid() or is_family_member(family_id));
create policy "members join self" on family_members for insert with check (user_id = auth.uid());
create policy "members leave self" on family_members for delete using (user_id = auth.uid());

create policy "own accounts" on accounts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "shared accounts read" on accounts for select using (shared_family_id is not null and is_family_member(shared_family_id));

create policy "own categories" on categories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own transactions" on transactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "shared tx read" on transactions for select using (
  exists (select 1 from accounts a where a.id = transactions.account_id
          and a.shared_family_id is not null and is_family_member(a.shared_family_id)));

create policy "own budgets" on budgets for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own goals" on goals for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "family goals read" on goals for select using (family_id is not null and is_family_member(family_id));
create policy "own loans" on loans for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own bills" on bills for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own sadaqah" on sadaqah for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Join a family by invite code (safe: only returns the family id)
create or replace function join_family(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  select id into fid from families where invite_code = code;
  if fid is null then raise exception 'Invalid invite code'; end if;
  insert into family_members(family_id, user_id) values (fid, auth.uid()) on conflict do nothing;
  return fid;
end $$;

-- New user: create profile + default categories
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)));
  insert into categories(user_id, name, icon, kind) values
    (new.id,'Groceries','cart','expense'),(new.id,'Dining','utensils','expense'),
    (new.id,'Transport','car','expense'),(new.id,'Bills','receipt','expense'),
    (new.id,'Shopping','bag','expense'),(new.id,'Health','heart','expense'),
    (new.id,'Education','book','expense'),(new.id,'Entertainment','film','expense'),
    (new.id,'Salary','wallet','income'),(new.id,'Business','briefcase','income'),(new.id,'Other income','plus','income');
  insert into accounts(user_id, name, kind) values (new.id,'Cash','cash');
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Receipt storage bucket (private)
insert into storage.buckets (id, name, public) values ('receipts','receipts',false) on conflict do nothing;
create policy "own receipts read" on storage.objects for select using (bucket_id='receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own receipts write" on storage.objects for insert with check (bucket_id='receipts' and (storage.foldername(name))[1] = auth.uid()::text);
