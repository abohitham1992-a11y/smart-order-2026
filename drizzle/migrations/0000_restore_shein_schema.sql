create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read their own roles" on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create table public.profiles (
  id uuid primary key,
  email text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  approval_requested_at timestamptz,
  trial_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_status_idx on public.profiles (status);
create index profiles_created_at_idx on public.profiles (created_at desc, id);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Own profile or admin reads all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create or replace function public.is_approved(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _user_id is not null
    and _user_id = (select auth.uid())
    and (
      public.has_role(_user_id, 'admin')
      or exists (
        select 1 from public.profiles p
        where p.id = _user_id
          and (
            p.status = 'approved'
            or (p.status = 'pending' and p.trial_started_at is not null
                and now() < p.trial_started_at + interval '48 hours')
          )
      )
    )
$$;
revoke execute on function public.is_approved(uuid) from public, anon;
grant execute on function public.is_approved(uuid) to authenticated, service_role;

create or replace function public.start_account_trial()
returns table (started_at timestamptz, server_now timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
begin
  if _uid is null then
    raise exception 'not signed in';
  end if;
  insert into public.profiles (id, email, approval_requested_at)
  values (_uid, '', now())
  on conflict (id) do nothing;
  update public.profiles set trial_started_at = now()
  where id = _uid and trial_started_at is null;
  return query select p.trial_started_at, now() from public.profiles p where p.id = _uid;
end;
$$;
revoke execute on function public.start_account_trial() from public, anon;
grant execute on function public.start_account_trial() to authenticated;

create or replace function public.request_account_approval()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  update public.profiles set approval_requested_at = now(), updated_at = now()
  where id = auth.uid();
end;
$$;
revoke execute on function public.request_account_approval() from public, anon;
grant execute on function public.request_account_approval() to authenticated;

create or replace function public.set_account_status(_user_id uuid, _status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'only the admin can change an account status';
  end if;
  if _status not in ('pending', 'approved', 'suspended') then
    raise exception 'unknown status';
  end if;
  update public.profiles set status = _status, updated_at = now() where id = _user_id;
end;
$$;
revoke execute on function public.set_account_status(uuid, text) from public, anon;
grant execute on function public.set_account_status(uuid, text) to authenticated;

create table public.account_notes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  note text not null default '',
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.account_notes to authenticated;
grant all on public.account_notes to service_role;
alter table public.account_notes enable row level security;
create policy "Admin reads notes" on public.account_notes for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin adds notes" on public.account_notes for insert to authenticated
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits notes" on public.account_notes for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin deletes notes" on public.account_notes for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create table public.orders (
  user_id uuid not null default auth.uid(),
  id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index orders_user_created_idx on public.orders (user_id, created_at desc, id);

create table public.shipments (
  user_id uuid not null default auth.uid(),
  id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index shipments_user_created_idx on public.shipments (user_id, created_at desc, id);

create table public.user_settings (
  user_id uuid primary key default auth.uid(),
  fx_rate numeric not null default 412,
  usd_rate numeric not null default 3.83,
  display_currency text not null default 'SAR',
  notifications_enabled boolean not null default false,
  activity_logs jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.orders, public.shipments, public.user_settings to authenticated;
grant all on public.orders, public.shipments, public.user_settings to service_role;
alter table public.orders enable row level security;
alter table public.shipments enable row level security;
alter table public.user_settings enable row level security;

create policy "Merchant reads own orders" on public.orders for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant adds own orders" on public.orders for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant edits own orders" on public.orders for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))))
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant deletes own orders" on public.orders for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));

create policy "Merchant reads own shipments" on public.shipments for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant adds own shipments" on public.shipments for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant edits own shipments" on public.shipments for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))))
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant deletes own shipments" on public.shipments for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));

create policy "Merchant reads own settings" on public.user_settings for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant adds own settings" on public.user_settings for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant edits own settings" on public.user_settings for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))))
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));
create policy "Merchant deletes own settings" on public.user_settings for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));

-- Images: private bucket, one folder per merchant.
create policy "Merchant reads own images" on storage.objects for select to authenticated
  using (bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid()))));
create policy "Merchant uploads own images" on storage.objects for insert to authenticated
  with check (bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid()))));
create policy "Merchant deletes own images" on storage.objects for delete to authenticated
  using (bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid()))));

-- Image retention: the upload time in storage decides, never an order's date.
create or replace function public.merchant_image_retention()
returns interval language sql immutable set search_path = public as $$
  select interval '30 days'
$$;

create or replace function public.valid_merchant_image_paths(_paths text[])
returns table (path text) language sql stable security definer set search_path = public, storage as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'merchant-images'
    and o.name = any (_paths)
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
    and o.created_at > now() - public.merchant_image_retention()
$$;
revoke execute on function public.valid_merchant_image_paths(text[]) from public, anon;
grant execute on function public.valid_merchant_image_paths(text[]) to authenticated;

create or replace function public.expired_merchant_image_paths()
returns table (path text) language sql stable security definer set search_path = public, storage as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'merchant-images'
    and o.created_at <= now() - public.merchant_image_retention()
  order by o.created_at
  limit 100
$$;
revoke execute on function public.expired_merchant_image_paths() from public, anon, authenticated;
grant execute on function public.expired_merchant_image_paths() to service_role;

create or replace function public.prune_expired_merchant_images(_paths text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  _refs text[] := array(select 'sb:' || p from unnest(_paths) as p);
begin
  update public.orders o
  set data = jsonb_set(o.data, '{images}', coalesce(
    (select jsonb_agg(e.value order by e.ord)
     from jsonb_array_elements(o.data -> 'images') with ordinality as e(value, ord)
     where not (jsonb_typeof(e.value) = 'string' and (e.value #>> '{}') = any (_refs))),
    '[]'::jsonb))
  where jsonb_typeof(o.data -> 'images') = 'array' and (o.data -> 'images') ?| _refs;

  update public.shipments s
  set data = jsonb_set(s.data, '{images}', coalesce(
    (select jsonb_agg(e.value order by e.ord)
     from jsonb_array_elements(s.data -> 'images') with ordinality as e(value, ord)
     where not (jsonb_typeof(e.value) = 'string' and (e.value #>> '{}') = any (_refs))),
    '[]'::jsonb))
  where jsonb_typeof(s.data -> 'images') = 'array' and (s.data -> 'images') ?| _refs;
end;
$$;
revoke execute on function public.prune_expired_merchant_images(text[]) from public, anon, authenticated;
grant execute on function public.prune_expired_merchant_images(text[]) to service_role;

-- A stale device must not write back a reference to an image that expired, is gone or belongs to someone else.
create or replace function public.sanitize_merchant_images()
returns trigger language plpgsql security definer set search_path = public, storage as $$
begin
  if jsonb_typeof(new.data -> 'images') = 'array' then
    new.data := jsonb_set(new.data, '{images}', coalesce(
      (select jsonb_agg(e.value order by e.ord)
       from jsonb_array_elements(new.data -> 'images') with ordinality as e(value, ord)
       where jsonb_typeof(e.value) <> 'string'
          or (e.value #>> '{}') not like 'sb:%'
          or exists (
            select 1 from storage.objects o
            where o.bucket_id = 'merchant-images'
              and o.name = substr(e.value #>> '{}', 4)
              and (storage.foldername(o.name))[1] = new.user_id::text
              and o.created_at > now() - public.merchant_image_retention()
          )),
      '[]'::jsonb));
  end if;
  return new;
end;
$$;
revoke execute on function public.sanitize_merchant_images() from public, anon, authenticated;

create trigger orders_sanitize_images before insert or update on public.orders
  for each row execute function public.sanitize_merchant_images();
create trigger shipments_sanitize_images before insert or update on public.shipments
  for each row execute function public.sanitize_merchant_images();

-- Storage monitor: admin only.
create table public.storage_monitor_settings (
  id boolean primary key default true check (id),
  limit_gb numeric not null default 1,
  webhook_url text not null default '',
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.storage_monitor_settings to authenticated;
grant all on public.storage_monitor_settings to service_role;
alter table public.storage_monitor_settings enable row level security;
create policy "Admin reads monitor settings" on public.storage_monitor_settings for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin adds monitor settings" on public.storage_monitor_settings for insert to authenticated
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits monitor settings" on public.storage_monitor_settings for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

create table public.storage_alerts (
  id uuid primary key default gen_random_uuid(),
  threshold integer not null,
  percent numeric not null,
  used_bytes bigint not null,
  limit_bytes bigint not null,
  webhook_status text not null default 'none',
  created_at timestamptz not null default now()
);
create index storage_alerts_created_idx on public.storage_alerts (created_at desc);
grant select on public.storage_alerts to authenticated;
grant all on public.storage_alerts to service_role;
alter table public.storage_alerts enable row level security;
create policy "Admin reads storage alerts" on public.storage_alerts for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.storage_usage()
returns table (image_bytes bigint, image_count bigint, data_bytes bigint)
language sql stable security definer set search_path = public, storage as $$
  select
    coalesce((select sum(coalesce((o.metadata ->> 'size')::bigint, 0))
              from storage.objects o where o.bucket_id = 'merchant-images'), 0)::bigint,
    (select count(*) from storage.objects o where o.bucket_id = 'merchant-images')::bigint,
    (pg_total_relation_size('public.orders') + pg_total_relation_size('public.shipments')
      + pg_total_relation_size('public.user_settings') + pg_total_relation_size('public.profiles'))::bigint
$$;
revoke execute on function public.storage_usage() from public, anon, authenticated;
grant execute on function public.storage_usage() to service_role;

-- One alert per level per 24 hours; a repeat returns null.
create or replace function public.record_storage_alert(
  _threshold integer, _percent numeric, _used_bytes bigint, _limit_bytes bigint
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  _id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('storage_alert'), _threshold);
  if exists (
    select 1 from public.storage_alerts a
    where a.threshold = _threshold and a.created_at > now() - interval '24 hours'
  ) then
    return null;
  end if;
  insert into public.storage_alerts (threshold, percent, used_bytes, limit_bytes)
  values (_threshold, _percent, _used_bytes, _limit_bytes)
  returning id into _id;
  return _id;
end;
$$;
revoke execute on function public.record_storage_alert(integer, numeric, bigint, bigint) from public, anon, authenticated;
grant execute on function public.record_storage_alert(integer, numeric, bigint, bigint) to service_role;
