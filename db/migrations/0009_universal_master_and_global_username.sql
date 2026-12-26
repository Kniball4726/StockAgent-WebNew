-- 0009 · Master universal (tenant_id NULL) y unicidad global de username para login sin selector de empresa.

alter table iam.users drop constraint if exists users_tenant_role_check;

update iam.users
set tenant_id = null
where role = 'master';

alter table iam.users
  add constraint users_tenant_role_check check (
    (role in ('superadmin', 'master') and tenant_id is null)
    or (role not in ('superadmin', 'master') and tenant_id is not null)
  );

drop index if exists iam.idx_users_tenant_username;
drop index if exists iam.idx_users_superadmin_username;

create unique index if not exists idx_users_global_username
  on iam.users (lower(username));
