-- 0001 · Roles de servicio y schemas (un schema por servicio, sin joins entre servicios).
-- NO aplicar sin aprobación explícita del usuario (ver db/README.md).
--
-- Los roles se crean NOLOGIN. La contraseña y el LOGIN se asignan fuera del repositorio:
--   alter role svc_orders login password '<secreto>';
-- Nunca versionar credenciales.

create extension if not exists citext with schema extensions;

do $$
declare
  r text;
begin
  foreach r in array array['svc_iam', 'svc_inventory', 'svc_orders', 'svc_chat', 'svc_audit']
  loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit', r);
    end if;
  end loop;
end
$$;

create schema if not exists iam;
create schema if not exists inventory;
create schema if not exists orders;
create schema if not exists chat;
create schema if not exists audit;

-- Los schemas no se exponen por PostgREST (solo `public` está expuesto por defecto en Supabase)
-- y se niega todo acceso a los roles de la API de Supabase.
revoke all on schema iam, inventory, orders, chat, audit from public, anon, authenticated;

-- Cada servicio solo ve su propio schema.
grant usage on schema iam       to svc_iam;
grant usage on schema inventory to svc_inventory;
grant usage on schema orders    to svc_orders;
grant usage on schema chat      to svc_chat;
grant usage on schema audit     to svc_audit;

-- Privilegios por defecto para objetos futuros creados por el rol que migra.
alter default privileges in schema iam       grant select, insert, update, delete on tables    to svc_iam;
alter default privileges in schema iam       grant usage, select                  on sequences to svc_iam;
alter default privileges in schema inventory grant select, insert, update, delete on tables    to svc_inventory;
alter default privileges in schema inventory grant usage, select                  on sequences to svc_inventory;
alter default privileges in schema orders    grant select, insert, update, delete on tables    to svc_orders;
alter default privileges in schema orders    grant usage, select                  on sequences to svc_orders;
alter default privileges in schema chat      grant select, insert, update, delete on tables    to svc_chat;
alter default privileges in schema chat      grant usage, select                  on sequences to svc_chat;
-- audit es append-only: el servicio solo inserta y lee (ver 0006_audit.sql).
alter default privileges in schema audit     grant select, insert                 on tables    to svc_audit;
alter default privileges in schema audit     grant usage, select                  on sequences to svc_audit;

-- Utilidad común (una copia por schema para no crear dependencias entre servicios).
create or replace function iam.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create or replace function inventory.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create or replace function orders.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;
