# ADR-0002 · IAM Propio (8 Roles SoD) y Defensa en Profundidad con RLS

- **Estado:** Aprobado (IAM propio confirmado por el usuario el 2026-12-24)
- **Fecha:** 2026-12-24
- **Contexto:** StockAgent Web (`StockAgent-Web`).

## Contexto y Problema

El sistema de escritorio implementa un modelo propio de autenticación y Segregación de Funciones (SoD) con 8 roles oficiales (`master`, `administrador`, `logistica`, `operador`, `picker`, `despachador`, `cadete`, `consulta`), hashing `PBKDF2-HMAC-SHA256` a `600_000` iteraciones, bloqueo por fuerza bruta (5 intentos / 15 minutos), sesiones API con hash SHA-256 y API keys granulares (`src/auth/`).

Al migrar a Supabase, existe la alternativa de usar Supabase Auth (`auth.users` + JWT de Supabase) frente a mantener el IAM propio en el schema `iam`.

## Decisión

1. **IAM propio en la etapa inicial (`iam` schema):**
   - Mantener `iam.users`, `iam.login_attempts`, `iam.api_sessions` e `iam.api_keys` con el mismo algoritmo `PBKDF2-HMAC-SHA256` (`600_000` iteraciones) y verificación en tiempo constante (`hmac.compare_digest`), permitiendo migrar usuarios existentes desde `usuarios.sqlite3` sin forzar restablecimiento masivo de contraseñas.
   - Conservar exactamente los 8 roles y sus invariantes SoD de `specs/constitution.md`, `ADR-0001` y `ADR-0002` del escritorio:
     - `master` (`Auditoria`): IAM, auditoría forense, backups/infraestructura; nunca opera pedidos ni altera stock.
     - `administrador`: supervisión operativa y usuarios operativos; sin acceso a auditoría exclusiva de `master` ni mutación de reparto.
     - `logistica`: único rol que asigna/reasigna/desasigna `Domicilio`/`Transporte` a `cadete`, edita direcciones/geocodifica y registra demoras.
     - `despachador`: entregas locales (`Centro de distribución`, `Comisionista`, `Mabel`, `Canje`); `403` en `Domicilio`/`Transporte`.
     - `cadete`: reparto externo (`Domicilio`/`Transporte`) solo sobre pedidos asignados a su cuenta, con geofencing auditado.
     - `operador`, `picker`, `consulta`: funciones operativas, picking/planes y consulta respectivamente.

2. **Segregación en API Gateway / Servicios + RLS como defensa en profundidad:**
   - La autorización SoD se valida obligatoriamente en el API Gateway y en cada microservicio (nunca solo en frontend).
   - Los schemas `iam`, `inventory`, `orders`, `chat` y `audit` quedan revocados para `public`, `anon` y `authenticated` en Supabase (no expuestos por PostgREST).
   - Cada microservicio se conecta con su rol Postgres dedicado (`svc_iam`, `svc_inventory`, `svc_orders`, `svc_chat`, `svc_audit`). Como segunda capa, se habilitará Row-Level Security (RLS) usando variables de sesión (`SET LOCAL app.current_user`, `SET LOCAL app.current_role`) en tablas sensibles.

## Consecuencias

- **Positivas:** Paridad 100 % con las reglas SoD del escritorio, portabilidad directa de hashes de contraseña y control total de sesiones/bloqueos sin acoplarse a proveedores externos.
- **Negativas / A considerar:** El servicio `iam` debe emitir, rotar y revocar sus propios tokens de sesión/JWT; si en el futuro se adopta Supabase Auth (SSO/OAuth), requerirá una fase de migración dedicada.
