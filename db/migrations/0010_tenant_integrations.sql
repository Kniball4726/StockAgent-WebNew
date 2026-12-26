-- 0010 · Configuración de integraciones por empresa (SMTP, Telegram, Mercado Libre, Geofencing).

create table if not exists iam.tenant_integrations (
  tenant_id                bigint primary key references iam.tenants(id) on delete cascade,
  smtp_host                text not null default '',
  smtp_port                integer not null default 587,
  smtp_user                text not null default '',
  smtp_from                text not null default '',
  smtp_pass_enc            text not null default '',
  smtp_pass_configured     boolean not null default false,
  telegram_chat_id         text not null default '',
  telegram_token_enc       text not null default '',
  telegram_token_configured boolean not null default false,
  ml_seller_id             text not null default '',
  ml_client_id             text not null default '',
  ml_client_secret_enc     text not null default '',
  ml_secret_configured     boolean not null default false,
  deposito_lat             double precision not null default -34.6037,
  deposito_lng             double precision not null default -58.3816,
  geofence_metros          integer not null default 200,
  updated_at               timestamptz not null default now()
);

drop trigger if exists trg_tenant_integrations_updated_at on iam.tenant_integrations;
create trigger trg_tenant_integrations_updated_at
  before update on iam.tenant_integrations
  for each row execute function iam.touch_updated_at();

alter table iam.tenant_integrations enable row level security;

drop policy if exists tenant_isolation on iam.tenant_integrations;
create policy tenant_isolation on iam.tenant_integrations
  using (
    nullif(current_setting('app.current_tenant_id', true), '') is null
    or tenant_id = nullif(current_setting('app.current_tenant_id', true), '')::bigint
  )
  with check (
    nullif(current_setting('app.current_tenant_id', true), '') is null
    or tenant_id = nullif(current_setting('app.current_tenant_id', true), '')::bigint
  );
