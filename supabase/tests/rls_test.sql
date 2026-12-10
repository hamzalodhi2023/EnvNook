-- RLS checks. Run against a LOCAL database only:
--   supabase start
--   psql "$(supabase status -o env | grep DB_URL | cut -d= -f2-)" -f supabase/tests/rls_test.sql
--
-- These tests build JWTs by setting request.jwt.claims, which is what PostgREST
-- does for a verified token. They do not need Clerk.

begin;

-- Two fake users with Clerk-shaped ids.
select set_config('request.jwt.claims', '{"sub":"user_alice","role":"authenticated"}', true);
set local role authenticated;

insert into public.projects (user_id, name) values ('user_alice', 'Alice project');

-- Spoofing attempt: claim another user in the row.
do $$
begin
  begin
    insert into public.projects (user_id, name) values ('user_bob', 'Spoofed');
    raise exception 'FAIL: insert with another user_id was allowed';
  exception
    when insufficient_privilege then null; -- expected: RLS rejected it
  end;
end;
$$;

-- Alice can read her own project.
do $$
declare
  n integer;
begin
  select count(*) into n from public.projects;
  if n <> 1 then
    raise exception 'FAIL: expected 1 visible project, got %', n;
  end if;
end;
$$;

-- The helper must be executable by the signed-in role. Without the grant in
-- 20261210000400_rls_fixes.sql every policy below fails with a permission
-- error.
do $$
begin
  perform public.current_user_id();
end;
$$;

-- A soft-deleted project hides its environments.
do $$
declare
  pid uuid;
  eid uuid;
  visible integer;
begin
  insert into public.projects (user_id, name) values ('user_alice', 'Delete me') returning id into pid;
  insert into public.environments (user_id, project_id, name)
    values ('user_alice', pid, 'temp') returning id into eid;

  update public.projects set deleted_at = now() where id = pid;

  select count(*) into visible from public.environments where id = eid;
  if visible <> 0 then
    raise exception 'FAIL: an environment of a deleted project is still visible';
  end if;
end;
$$;

-- An environment cannot be created under a project the caller does not own.
do $$
declare
  bob_project uuid;
begin
  insert into public.projects (user_id, name) values ('user_alice', 'Private') returning id into bob_project;
  begin
    insert into public.environments (user_id, project_id, name)
      values ('user_bob', bob_project, 'stolen');
    raise exception 'FAIL: created an environment under another owner';
  exception
    when insufficient_privilege then null; -- expected: RLS rejected it
    when foreign_key_violation then null;  -- expected: ownership key rejected it
  end;
end;
$$;

-- Bob sees nothing.
select set_config('request.jwt.claims', '{"sub":"user_bob","role":"authenticated"}', true);

do $$
declare
  n integer;
begin
  select count(*) into n from public.projects;
  if n <> 0 then
    raise exception 'FAIL: Bob can see % project rows', n;
  end if;
end;
$$;

-- Bob cannot read Alice's environments either.
do $$
declare
  n integer;
begin
  select count(*) into n from public.environments;
  if n <> 0 then
    raise exception 'FAIL: Bob can see % environment rows', n;
  end if;
end;
$$;

-- No token: anon must see nothing.
select set_config('request.jwt.claims', '', true);
set local role anon;

do $$
begin
  perform 1 from public.projects limit 1;
  raise exception 'FAIL: anon was able to query projects';
exception
  when insufficient_privilege then null;
end;
$$;

rollback;
