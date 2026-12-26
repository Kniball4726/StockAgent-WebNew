# Spec 048 · Configuración de Integraciones por Empresa en PostgreSQL

- **Estado:** `Implemented`
- **Migración:** `db/migrations/0010_tenant_integrations.sql`
- **Módulos:** `iam` (`tenantsRepository.ts`, `app.ts`), `controllers/v1/tenantsController.ts`, `routes/v1/tenantsRouter.ts`

## 1. Propósito

Persistir en PostgreSQL/Supabase (`iam.tenant_integrations` con RLS multi-tenant) la configuración de **SMTP**, **Telegram**, **Mercado Libre API** y **Mapa/Geofencing** de cada empresa, protegiendo las credenciales secretas con cifrado AES-256-GCM y sin exponer secretos en las respuestas `GET`.

## 2. Requisitos Funcionales

- **RF-01 (`GET /api/v1/tenants/:id/integrations`):** Devuelve la configuración de la empresa y banderas booleanas (`smtpPassConfigured`, `telegramTokenConfigured`, `mlSecretConfigured`).
- **RF-02 (`PUT /api/v1/tenants/:id/integrations`):** Valida con Zod y persiste por `tenant_id`, cifrando secretos opcionales nuevos y auditando el cambio.
- **RF-03 (SoD):** `master` / `superadmin` pueden consultar/editar cualquier empresa; `administrador` solo su propia empresa.
