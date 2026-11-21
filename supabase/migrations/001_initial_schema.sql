-- QRIFY PRO — PostgreSQL / Supabase Migration Reference Schema
-- Ready for external Supabase / Vercel deployment alongside built-in Firebase Firestore runtime.

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  business_name text default '',
  phone text default '',
  category text default 'Other',
  logo_url text default '',
  address text default '',
  website text default '',
  instagram text default '',
  facebook text default '',
  linkedin text default '',
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  role text not null default 'user' check (role in ('user', 'admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  public_id text not null unique check (public_id ~ '^[a-zA-Z0-9_-]{4,64}$'),
  title text not null,
  business_name text not null,
  description text default '',
  category text not null,
  business_logo_url text default '',
  cover_image_url text default '',
  current_file_url text not null,
  current_file_name text not null,
  current_file_type text not null check (current_file_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  current_file_size bigint not null default 0,
  current_version integer not null default 1,
  allow_download boolean not null default true,
  contact_email text default '',
  contact_phone text default '',
  website text default '',
  instagram text default '',
  fg_color text not null default '#0B132B',
  bg_color text not null default '#FFFFFF',
  qr_size integer not null default 320,
  ec_level text not null default 'M' check (ec_level in ('L', 'M', 'Q', 'H')),
  frame_style text not null default 'minimal' check (frame_style in ('none', 'minimal', 'card', 'dark')),
  cta_text text default 'Scan to View',
  show_logo_in_qr boolean not null default false,
  status text not null default 'active' check (status in ('active', 'inactive', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.content_versions (
  id uuid primary key default gen_random_uuid(),
  qr_id uuid not null references public.qr_codes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  version_number integer not null,
  file_url text not null,
  file_name text not null,
  file_type text not null,
  file_size bigint not null default 0,
  change_notes text default '',
  created_at timestamptz not null default now(),
  unique (qr_id, version_number)
);

create table if not exists public.qr_scan_events (
  id uuid primary key default gen_random_uuid(),
  qr_id uuid not null references public.qr_codes(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  visitor_hash text not null,
  device_type text not null check (device_type in ('Mobile', 'Tablet', 'Desktop')),
  browser text not null,
  os text not null,
  region text not null default 'Unknown',
  date_key text not null,
  scanned_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  status text not null default 'active' check (status in ('active', 'past_due', 'cancelled')),
  qr_limit integer not null default 2,
  razorpay_customer_id text default '',
  razorpay_subscription_id text default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  target_type text not null,
  target_id text not null,
  target_title text not null,
  details text default '',
  created_at timestamptz not null default now()
);

-- Indexes for fast mobile QR resolution and analytics aggregation
create index if not exists idx_qr_codes_public_id on public.qr_codes(public_id);
create index if not exists idx_qr_codes_user_id on public.qr_codes(user_id);
create index if not exists idx_content_versions_qr_id on public.content_versions(qr_id, version_number desc);
create index if not exists idx_qr_scan_events_owner_date on public.qr_scan_events(owner_id, date_key);
create index if not exists idx_qr_scan_events_qr_id on public.qr_scan_events(qr_id);

-- Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.qr_codes enable row level security;
alter table public.content_versions enable row level security;
alter table public.qr_scan_events enable row level security;
alter table public.subscriptions enable row level security;
alter table public.activity_logs enable row level security;

create policy "Users view own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id);

create policy "Owners manage own QR codes" on public.qr_codes for all using (auth.uid() = user_id);
create policy "Public views active QR codes" on public.qr_codes for select using (status = 'active');

create policy "Owners manage own content versions" on public.content_versions for all using (auth.uid() = user_id);

create policy "Owners read own scan analytics" on public.qr_scan_events for select using (auth.uid() = owner_id);
create policy "Public inserts scans for active QR codes" on public.qr_scan_events for insert with check (
  exists (select 1 from public.qr_codes q where q.id = qr_id and q.status = 'active' and q.user_id = owner_id)
);

create policy "Owners read own subscription" on public.subscriptions for select using (auth.uid() = user_id);
create policy "Owners read own activity logs" on public.activity_logs for select using (auth.uid() = user_id);
