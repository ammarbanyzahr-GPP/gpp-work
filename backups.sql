-- GPP Work: three rolling backup copies of everything entered in the app.
-- Safe to run again. Supabase > SQL Editor > New query > paste all > Run. Run it after roles.sql.
-- What a copy holds: every saved record (stage statuses, day records behind the daily reports, the photo list
-- with captions, tags, app settings) and the list of users with their roles.
-- What it never holds: passwords, the key that unlocks the plan, the photo files themselves.

-- 1. Where the copies live. Nobody reads or writes these tables directly: only the functions below do.
create table if not exists backups (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('copy', 'safety')),   -- copy = one of the three, safety = state just before a restore
  taken_at timestamptz not null default now(),
  how text not null,                                         -- daily, manual, before restore
  by_email text,                                             -- null = taken automatically
  n integer not null,                                        -- number of records
  counts jsonb not null default '{}'::jsonb,                 -- records per kind
  data jsonb not null
);
alter table backups enable row level security;
revoke all on table backups from public, anon, authenticated;

-- A backup that was NOT taken because the data had far fewer records than the newest copy. One row at most.
create table if not exists backup_hold (
  one boolean primary key default true check (one),
  at timestamptz not null default now(),
  n integer not null,
  last_n integer not null,
  counts jsonb not null default '{}'::jsonb
);
alter table backup_hold enable row level security;
revoke all on table backup_hold from public, anon, authenticated;

-- 2. Take one copy. Inside use only (no one can call it from the app).
-- It reads the database itself, so it never depends on what a phone or a browser managed to load.
create or replace function backup_take_(p_kind text, p_how text, p_by text, p_force boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_n integer; v_counts jsonb; v_last integer; v_last_counts jsonb; v_id bigint; v_data jsonb; v_keep integer;
begin
  perform pg_advisory_xact_lock(778201);
  select count(*) into v_n from docs where not (coll = 'app' and id = 'key');
  select coalesce(jsonb_object_agg(coll, c), '{}'::jsonb) into v_counts
    from (select coll, count(*) as c from docs where not (coll = 'app' and id = 'key') group by coll) t;
  if p_kind = 'copy' then
    -- an empty database never becomes one of the three copies
    if not exists (select 1 from docs where coll in ('status', 'day', 'photos', 'tags')) then
      return jsonb_build_object('ok', false, 'reason', 'empty', 'n', v_n);
    end if;
    select b.n, b.counts into v_last, v_last_counts from backups b where b.kind = 'copy' order by b.taken_at desc, b.id desc limit 1;
    -- far fewer records than the newest copy: do not push out a good copy unless the admin says so
    if not p_force and v_last is not null and (
         v_n < v_last * 0.8
         or coalesce((v_counts ->> 'status')::integer, 0) < coalesce((v_last_counts ->> 'status')::integer, 0) * 0.8) then
      insert into backup_hold (one, at, n, last_n, counts) values (true, now(), v_n, v_last, v_counts)
        on conflict (one) do update set at = excluded.at, n = excluded.n, last_n = excluded.last_n, counts = excluded.counts;
      return jsonb_build_object('ok', false, 'reason', 'fewer', 'n', v_n, 'last_n', v_last);
    end if;
  end if;
  select jsonb_build_object(
    'docs', coalesce((select jsonb_agg(jsonb_build_object('c', coll, 'i', id, 'd', data, 'u', updated_at) order by coll, id)
                      from docs where not (coll = 'app' and id = 'key')), '[]'::jsonb),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'role', r.role) order by u.email)
                       from roles r join auth.users u on u.id = r.user_id), '[]'::jsonb))
    into v_data;
  insert into backups (kind, how, by_email, n, counts, data) values (p_kind, p_how, p_by, v_n, v_counts, v_data) returning id into v_id;
  -- three copies remain (the newest replaces the oldest); one safety copy remains
  v_keep := case when p_kind = 'copy' then 3 else 1 end;
  delete from backups where kind = p_kind and id not in
    (select b.id from backups b where b.kind = p_kind order by b.taken_at desc, b.id desc limit v_keep);
  if p_kind = 'copy' then delete from backup_hold; end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'n', v_n);
end $$;

-- 3. The daily copy. Run by the database's own clock (part 6), with nobody in the app.
create or replace function backup_daily() returns jsonb
language sql security definer set search_path = public as $$
  select backup_take_('copy', 'daily', null, false);
$$;

-- Second line of defence if the database clock is not available: when an admin or editor opens the app
-- and the newest copy is older than a day, the database takes the daily copy then.
create or replace function backup_due() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_editor() then return jsonb_build_object('ok', false, 'reason', 'role'); end if;
  if exists (select 1 from backups where kind = 'copy' and taken_at > now() - interval '24 hours')
     or exists (select 1 from backup_hold where at > now() - interval '24 hours') then
    return jsonb_build_object('ok', false, 'reason', 'recent');
  end if;
  return backup_take_('copy', 'daily', null, false);
end $$;

-- 4. What the Settings tab calls. Each one first checks that the caller is the admin.
create or replace function backup_now(p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  return backup_take_('copy', 'manual', auth.jwt() ->> 'email', coalesce(p_force, false));
end $$;

create or replace function backup_list() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_clock boolean := false;
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  begin
    if to_regclass('cron.job') is not null then
      execute 'select exists (select 1 from cron.job where jobname = ''gpp-backup-daily'' and active)' into v_clock;
    end if;
  exception when others then v_clock := false;
  end;
  return jsonb_build_object(
    'copies', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'at', taken_at, 'how', how, 'by', by_email,
                                                            'n', n, 'counts', counts) order by taken_at desc, id desc) from backups), '[]'::jsonb),
    'hold', (select jsonb_build_object('at', at, 'n', n, 'last_n', last_n, 'counts', counts) from backup_hold),
    'now', jsonb_build_object('n', (select count(*) from docs where not (coll = 'app' and id = 'key')),
                              'counts', coalesce((select jsonb_object_agg(coll, c) from
                                 (select coll, count(*) as c from docs where not (coll = 'app' and id = 'key') group by coll) t), '{}'::jsonb)),
    'clock', v_clock);
end $$;

-- Put one copy back. The state just before is kept as the safety copy, apart from the three.
-- Put back: every saved record. Left as they are: the key that unlocks the plan, the two notes that say where
-- the photo files are stored, users, roles and passwords, and the photo files themselves.
create or replace function backup_restore(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_data jsonb; v_at timestamptz; v_n integer; v_del integer; v_put integer; v_safe jsonb;
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  perform pg_advisory_xact_lock(778201);
  select data, taken_at into v_data, v_at from backups where id = p_id;
  if v_data is null then raise exception 'This backup copy no longer exists.'; end if;
  v_n := jsonb_array_length(coalesce(v_data -> 'docs', '[]'::jsonb));
  if v_n = 0 then raise exception 'This backup copy is empty. Nothing was changed.'; end if;
  -- restoring the safety copy itself must not overwrite it before it is read: it was read above
  v_safe := backup_take_('safety', 'before restore', auth.jwt() ->> 'email', true);
  create temporary table bk_in on commit drop as
    select x.c as coll, x.i as id, x.d as data, coalesce(x.u, now()) as updated_at
    from jsonb_to_recordset(v_data -> 'docs') as x(c text, i text, d jsonb, u timestamptz)
    where not (x.c = 'app' and x.i in ('key', 'imported', 'photos_r2'));
  delete from docs d where not (d.coll = 'app' and d.id in ('key', 'imported', 'photos_r2'))
    and not exists (select 1 from bk_in b where b.coll = d.coll and b.id = d.id);
  get diagnostics v_del = row_count;
  insert into docs (coll, id, data, updated_at) select coll, id, data, updated_at from bk_in
    on conflict (coll, id) do update set data = excluded.data, updated_at = excluded.updated_at
    where docs.data is distinct from excluded.data;
  get diagnostics v_put = row_count;
  return jsonb_build_object('ok', true, 'at', v_at, 'n', v_n, 'removed', v_del, 'written', v_put, 'safety', v_safe -> 'id');
end $$;

-- 5. Who may call what.
revoke all on function backup_take_(text, text, text, boolean), backup_daily(), backup_due(), backup_now(boolean),
  backup_list(), backup_restore(bigint) from public, anon, authenticated;
grant execute on function backup_due(), backup_now(boolean), backup_list(), backup_restore(bigint) to authenticated;

-- 6. The database's own clock: one copy every day at 20:30 UTC (23:30 in Iraq), before the day's ongoing marks reset.
-- If this part cannot be switched on, everything else still works and the app takes the daily copy when it is opened.
do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.unschedule(jobid) from cron.job where jobname = 'gpp-backup-daily';
  perform cron.schedule('gpp-backup-daily', '30 20 * * *', 'select public.backup_daily()');
exception when others then
  raise notice 'The daily clock could not be switched on (%). The app takes the daily copy when it is opened instead.', sqlerrm;
end $$;

notify pgrst, 'reload schema';

-- 7. The first copy, now. The result lists the copies: there should be at least one line.
select backup_daily();
select id, kind, taken_at, how, n as records from backups order by taken_at desc;
