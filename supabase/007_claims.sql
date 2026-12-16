-- Listings Sweet Main adds from public information (OpenStreetMap), and requests
-- from owners to claim or remove them. Safe to run more than once.

-- false = added by Sweet Main and not yet claimed by the owner (owner_email is '').
alter table public.businesses add column if not exists claimed boolean not null default true;
-- Where an imported listing came from, e.g. source 'openstreetmap', source_ref 'node/123'.
alter table public.businesses add column if not exists source text;
alter table public.businesses add column if not exists source_ref text;
create unique index if not exists businesses_source_ref_idx on public.businesses (source_ref) where source_ref is not null;

create table if not exists public.claim_requests (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  business_id text not null references public.businesses (id) on delete cascade,
  -- 'claim' = "this is my business", 'remove' = "please take this listing down".
  kind        text not null check (kind in ('claim', 'remove')),
  name        text not null,
  email       text not null,
  role        text not null default '',
  message     text not null default '',
  -- 'open' until you approve or reject it on the admin page.
  status      text not null default 'open' check (status in ('open', 'approved', 'rejected'))
);

create index if not exists claim_requests_status_idx on public.claim_requests (status, created_at desc);

-- Same lock-down as the other tables: only the website's server can read or write.
alter table public.claim_requests enable row level security;
