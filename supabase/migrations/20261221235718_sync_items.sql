-- Every synced row of the app, as the JSON the app stores on the device.
create table public.items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('foods', 'products', 'recipes', 'lots', 'listRecipes', 'listExtras', 'cart', 'batches', 'eaten', 'plans')),
  id text not null check (length(id) between 1 and 200),
  -- Null once the row is deleted, so other devices learn about the deletion.
  data jsonb check (pg_column_size(data) < 200000),
  -- When the device made the change, in milliseconds. The latest change wins.
  changed_at bigint not null,
  -- Goes up with every change that reaches the server. Devices ask for what is newer than they have.
  version bigint not null,
  primary key (user_id, kind, id)
);
create index items_by_version on public.items (user_id, version);
create sequence public.items_version;

alter table public.items enable row level security;
create policy "Read your own items" on public.items for select to authenticated using ((select auth.uid()) = user_id);
create policy "Add your own items" on public.items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Change your own items" on public.items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.items from anon, authenticated;
revoke all on sequence public.items_version from anon, authenticated;
grant select, insert, update on public.items to authenticated;
grant usage on sequence public.items_version to authenticated;

-- Saves changes from one device: [{"kind", "id", "data", "changed_at"}]. Older changes than the saved ones are skipped.
create function public.push_items(changes jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  -- One push at a time per person, so versions become visible in order and no device skips one.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  insert into public.items as old (user_id, kind, id, data, changed_at, version)
  select auth.uid(), c.kind, c.id, nullif(c.data, 'null'::jsonb), c.changed_at, nextval('public.items_version')
  from jsonb_to_recordset(changes) as c (kind text, id text, data jsonb, changed_at bigint)
  on conflict (user_id, kind, id) do update
    set data = excluded.data, changed_at = excluded.changed_at, version = excluded.version
    where excluded.changed_at > old.changed_at;
end $$;
revoke all on function public.push_items (jsonb) from public, anon;
grant execute on function public.push_items (jsonb) to authenticated;
