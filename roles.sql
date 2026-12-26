-- GPP Work: user roles (admin, editor, viewer), Settings tab, login history.
-- Safe to run again. Supabase > SQL Editor > New query > paste all > Run.
-- The result lists every account with its role: check that yours says admin.

-- 1. Roles. No row = viewer. Nobody reads or writes this table directly: only the functions below do.
create table if not exists roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'editor', 'viewer')),
  updated_at timestamptz not null default now()
);
alter table roles enable row level security;
revoke all on table roles from public, anon, authenticated;

-- First run only: who is the admin. The app writes the email of the person who copies this text
-- into the line below; pasted by hand, type your own sign-in email between the quotes.
select set_config('gpp.admin_email', '', false);
-- Once an admin exists this part changes nothing, so running the text again never moves the admin role.
-- The other accounts that could edit so far stay editors, everyone else is a viewer.
do $$
declare v_admin uuid; v_email text := lower(trim(coalesce(current_setting('gpp.admin_email', true), '')));
begin
  if exists (select 1 from roles where role = 'admin') then return; end if;
  if v_email <> '' then
    select id into v_admin from auth.users where lower(email) = v_email;
    if v_admin is null then raise exception 'No account with the email % exists. Nothing was changed.', v_email; end if;
  elsif (select count(*) from auth.users where email is not null) = 1 then
    select id into v_admin from auth.users where email is not null;
  else
    raise exception 'Type your own sign-in email between the quotes in the line that starts with select set_config, near the top, then run again. Nothing was changed.';
  end if;
  if to_regclass('public.editors') is not null then
    insert into roles (user_id, role)
      select u.id, 'editor' from auth.users u join editors e on lower(e.email) = lower(u.email)
      on conflict (user_id) do nothing;
  end if;
  insert into roles (user_id, role) values (v_admin, 'admin')
    on conflict (user_id) do update set role = 'admin', updated_at = now();
end $$;

-- The app must always keep one admin, whatever is typed here or sent to the database.
create or replace function roles_keep_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
     and not exists (select 1 from roles where role = 'admin' and user_id <> old.user_id) then
    raise exception 'This is the only admin. The app must keep one.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists roles_keep_admin on roles;
create trigger roles_keep_admin before update or delete on roles for each row execute function roles_keep_admin();

-- 2. Who am I. Used by the app and by the access rules.
create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from roles where user_id = auth.uid()), 'viewer');
$$;
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select my_role() = 'admin';
$$;
-- Same name as before, so every existing rule (statuses, photos) now follows the roles: admins and editors can write.
create or replace function is_editor() returns boolean
language sql stable security definer set search_path = public as $$
  select my_role() in ('admin', 'editor');
$$;

-- 3. Login history: everyone logs their own visit, only the admin reads it.
create table if not exists logins (
  id bigint generated always as identity primary key,
  email text not null default (auth.jwt() ->> 'email'),
  at timestamptz not null default now(),
  kind text,
  ua text
);
alter table logins enable row level security;
revoke all on table logins from public, anon, authenticated;
grant select, insert on table logins to authenticated;
drop policy if exists "log own visit" on logins;
create policy "log own visit" on logins for insert to authenticated with check (lower(email) = lower(auth.jwt() ->> 'email'));
drop policy if exists "editors read history" on logins;
drop policy if exists "admin reads history" on logins;
create policy "admin reads history" on logins for select to authenticated using (is_admin());
create index if not exists logins_at on logins (at desc);

-- 4. The saved records. The key that unlocks the plan and the list of people who see the To do list can only be
-- changed by the admin. The To do list itself (coll = todo) is read and changed only by the admin and the people
-- ticked under To do in Settings > Users; the ones among them who are viewers read it and change nothing.
create or replace function can_todo() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from docs where coll = 'app' and id = 'todo_share'
                               and data -> 'users' ? lower(auth.jwt() ->> 'email'));
$$;
revoke all on function can_todo() from public, anon;
grant execute on function can_todo() to authenticated;
drop policy if exists "signed-in users read" on docs;
create policy "signed-in users read" on docs for select to authenticated
  using (coll <> 'todo' or (select can_todo()));
drop policy if exists "editors insert" on docs;
create policy "editors insert" on docs for insert to authenticated
  with check (is_editor() and (is_admin() or not (coll = 'app' and id in ('key', 'todo_share')))
              and (coll <> 'todo' or can_todo()));
drop policy if exists "editors update" on docs;
create policy "editors update" on docs for update to authenticated
  using (is_editor() and (is_admin() or not (coll = 'app' and id in ('key', 'todo_share')))
         and (coll <> 'todo' or can_todo()))
  with check (is_editor() and (is_admin() or not (coll = 'app' and id in ('key', 'todo_share')))
              and (coll <> 'todo' or can_todo()));
drop policy if exists "editors delete" on docs;
create policy "editors delete" on docs for delete to authenticated
  using (is_editor() and not (coll = 'app' and id = 'key') and (is_admin() or not (coll = 'app' and id = 'todo_share'))
         and (coll <> 'todo' or can_todo()));

-- 5. What the Settings tab calls. Each one first checks that the caller is the admin.
create or replace function admin_users()
returns table (email text, role text, created_at timestamptz, last_sign_in_at timestamptz, me boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  return query
    select u.email::text, coalesce(r.role, 'viewer'), u.created_at, u.last_sign_in_at, u.id = auth.uid()
    from auth.users u left join roles r on r.user_id = u.id
    where u.email is not null
    order by case coalesce(r.role, 'viewer') when 'admin' then 0 when 'editor' then 1 else 2 end, lower(u.email);
end $$;

create or replace function admin_set_role(p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  if p_role is null or p_role not in ('editor', 'viewer') then raise exception 'The role must be editor or viewer.'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No such user.'; end if;
  if v_id = auth.uid() or exists (select 1 from roles where user_id = v_id and role = 'admin') then
    raise exception 'The admin role cannot be changed.';
  end if;
  insert into roles (user_id, role) values (v_id, p_role)
    on conflict (user_id) do update set role = excluded.role, updated_at = now();
end $$;

create or replace function admin_add_user(p_email text, p_password text, p_role text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid := gen_random_uuid(); v_email text := lower(trim(p_email)); c record;
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'That user name cannot be used.'; end if;
  if p_password is null or length(p_password) < 6 then raise exception 'The password needs at least 6 characters.'; end if;
  if p_role is null or p_role not in ('editor', 'viewer') then raise exception 'The role must be editor or viewer.'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'This user already has an account.'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
          crypt(p_password, gen_salt('bf', 10)), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());
  -- the sign-in service cannot read empty (null) text fields on a user, so they are set to ''
  for c in select column_name from information_schema.columns
           where table_schema = 'auth' and table_name = 'users' and is_generated = 'NEVER'
             and data_type in ('text', 'character varying')
             and (column_name like '%token%' or column_name in ('email_change', 'phone_change')) loop
    execute format('update auth.users set %I = '''' where id = $1 and %I is null', c.column_name, c.column_name) using v_id;
  end loop;
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, 'email',
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
          now(), now(), now());
  insert into roles (user_id, role) values (v_id, p_role);
end $$;

create or replace function admin_set_password(p_email text, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  if p_password is null or length(p_password) < 6 then raise exception 'The password needs at least 6 characters.'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No such user.'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf', 10)), updated_at = now() where id = v_id;
  -- sign that user out everywhere, so the old password stops working on every device
  if v_id <> auth.uid() then delete from auth.sessions where user_id = v_id; end if;
end $$;

create or replace function admin_remove_user(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Only the admin can do this.'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No such user.'; end if;
  if v_id = auth.uid() or exists (select 1 from roles where user_id = v_id and role = 'admin') then
    raise exception 'The admin account cannot be removed.';
  end if;
  delete from auth.users where id = v_id;
end $$;

revoke all on function my_role(), is_admin(), is_editor(), admin_users(), admin_set_role(text, text),
  admin_add_user(text, text, text), admin_set_password(text, text), admin_remove_user(text), roles_keep_admin()
  from public, anon;
grant execute on function my_role(), is_admin(), is_editor(), admin_users(), admin_set_role(text, text),
  admin_add_user(text, text, text), admin_set_password(text, text), admin_remove_user(text) to authenticated;
notify pgrst, 'reload schema';

select u.email, coalesce(r.role, 'viewer') as role from auth.users u left join roles r on r.user_id = u.id order by 2, 1;
