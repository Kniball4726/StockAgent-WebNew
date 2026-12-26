export function buildOpenApiSpec(serverUrl = "/"): Record<string, unknown> {
  const bearerOrKey = [{ BearerAuth: [] }, { ApiKeyAuth: [] }];

  return {
    openapi: "3.0.3",
    info: {
      title: "StockAgent API v1",
      version: "1.0.0",
      description:
        "API REST agnóstica al cliente (React, Flutter, Python, integraciones B2B) con segregación de funciones (SoD) y aislamiento multi-tenant.",
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        BearerAuth: { type: "http", scheme: "bearer" },
        ApiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key" },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          properties: {
            code: { type: "string" },
            message: { type: "string" },
            context: { type: "object" },
          },
          required: ["code", "message"],
        },
      },
    },
    paths: {
      "/api/v1/sistema/health": {
        get: { summary: "Estado de salud del Gateway", tags: ["Sistema"], responses: { "200": { description: "OK" } } },
      },
      "/api/v1/auth/login": {
        post: { summary: "Autenticación de usuario (IAM propio)", tags: ["Auth"], responses: { "200": { description: "Token y usuario" }, "401": { description: "Credenciales inválidas" }, "403": { description: "Empresa suspendida" }, "429": { description: "Rate limit o cuenta bloqueada" } } },
      },
      "/api/v1/auth/logout": {
        post: { summary: "Cerrar sesión", tags: ["Auth"], security: bearerOrKey, responses: { "204": { description: "Sesión revocada" } } },
      },
      "/api/v1/auth/change-password": {
        post: { summary: "Cambiar contraseña propia", tags: ["Auth"], security: bearerOrKey, responses: { "204": { description: "Contraseña actualizada" } } },
      },
      "/api/v1/auth/me": {
        get: { summary: "Perfil autenticado actual", tags: ["Auth"], security: bearerOrKey, responses: { "200": { description: "Principal" } } },
      },
      "/api/v1/auth/users": {
        get: { summary: "Listar usuarios del tenant (master/administrador)", tags: ["Auth"], security: bearerOrKey, responses: { "200": { description: "Lista de usuarios" } } },
        post: { summary: "Crear usuario en tenant (master/administrador)", tags: ["Auth"], security: bearerOrKey, responses: { "201": { description: "Usuario creado" } } },
      },
      "/api/v1/auth/users/{id}": {
        patch: { summary: "Modificar usuario (master/administrador)", tags: ["Auth"], security: bearerOrKey, responses: { "200": { description: "Usuario modificado" } } },
        delete: { summary: "Eliminar usuario (master/administrador)", tags: ["Auth"], security: bearerOrKey, responses: { "200": { description: "Usuario eliminado" } } },
      },
      "/api/v1/auth/users/{id}/status": {
        patch: { summary: "Activar/desactivar usuario con SoD", tags: ["Auth"], security: bearerOrKey, responses: { "200": { description: "Usuario actualizado" } } },
      },
      "/api/v1/tenants/public": {
        get: { summary: "Listar empresas activas para selector de login", tags: ["Tenants"], responses: { "200": { description: "Empresas activas" } } },
      },
      "/api/v1/tenants": {
        get: { summary: "Listar empresas (superadmin / master)", tags: ["Tenants"], security: bearerOrKey, responses: { "200": { description: "Empresas" } } },
        post: { summary: "Crear empresa y usuario inicial (superadmin / master)", tags: ["Tenants"], security: bearerOrKey, responses: { "201": { description: "Empresa creada" } } },
      },
      "/api/v1/tenants/{id}": {
        patch: { summary: "Actualizar nombre de empresa (superadmin / master)", tags: ["Tenants"], security: bearerOrKey, responses: { "200": { description: "Empresa actualizada" } } },
      },
      "/api/v1/tenants/{id}/status": {
        patch: { summary: "Habilitar o suspender empresa (superadmin / master)", tags: ["Tenants"], security: bearerOrKey, responses: { "200": { description: "Estado actualizado" } } },
      },
      "/api/v1/tenants/{id}/integrations": {
        get: { summary: "Consultar integraciones de la empresa", tags: ["Tenants"], security: bearerOrKey, responses: { "200": { description: "Configuración de integraciones" } } },
        put: { summary: "Guardar integraciones por empresa (SMTP, Telegram, Mercado Libre, Geofencing)", tags: ["Tenants"], security: bearerOrKey, responses: { "200": { description: "Integraciones guardadas" } } },
      },
      "/api/v1/auditoria": {
        get: { summary: "Consultar bitácora forense (exclusivo master)", tags: ["Auditoría"], security: bearerOrKey, responses: { "200": { description: "Eventos" } } },
      },
      "/api/v1/inventario/productos": {
        get: { summary: "Listar productos con disponible neto", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Catálogo paginado" } } },
        post: { summary: "Crear nuevo producto en catálogo", tags: ["Inventario"], security: bearerOrKey, responses: { "201": { description: "Producto creado" } } },
      },
      "/api/v1/inventario/formas-ingreso": {
        get: { summary: "Listar formas de ingreso configuradas", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Formas de ingreso" } } },
        post: { summary: "Crear o actualizar forma de ingreso (administrador)", tags: ["Inventario"], security: bearerOrKey, responses: { "201": { description: "Forma guardada" } } },
      },
      "/api/v1/inventario/formas-ingreso/{id}/status": {
        patch: { summary: "Habilitar o deshabilitar forma de ingreso (administrador)", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Estado actualizado" } } },
      },
      "/api/v1/inventario/productos/{code}": {
        get: { summary: "Detalle de producto, ubicaciones y lotes", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Detalle" } } },
      },
      "/api/v1/inventario/movimientos": {
        get: { summary: "Historial de movimientos de stock", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Movimientos" } } },
      },
      "/api/v1/inventario/ajustes": {
        post: { summary: "Ajuste atómico de stock (FOR UPDATE)", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Stock actualizado" } } },
      },
      "/api/v1/inventario/reservas": {
        post: { summary: "Reservar stock de forma atómica", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Reserva creada" } } },
      },
      "/api/v1/inventario/reservas/liberar": {
        post: { summary: "Liberar reserva activa", tags: ["Inventario"], security: bearerOrKey, responses: { "200": { description: "Reserva liberada" } } },
      },
      "/api/v1/almacen/ubicaciones": {
        get: { summary: "Listar ubicaciones de stock por SKU o depósito", tags: ["Almacén"], security: bearerOrKey, responses: { "200": { description: "Ubicaciones" } } },
        post: { summary: "Crear o actualizar ubicación de producto", tags: ["Almacén"], security: bearerOrKey, responses: { "201": { description: "Ubicación guardada" } } },
      },
      "/api/v1/almacen/ubicaciones/transferir": {
        post: { summary: "Transferencia atómica bin-a-bin (FOR UPDATE)", tags: ["Almacén"], security: bearerOrKey, responses: { "200": { description: "Transferencia completada" } } },
      },
      "/api/v1/almacen/lotes": {
        get: { summary: "Listar lotes ordenados por FEFO", tags: ["Almacén"], security: bearerOrKey, responses: { "200": { description: "Lotes FEFO" } } },
        post: { summary: "Registrar o sumar stock a un lote", tags: ["Almacén"], security: bearerOrKey, responses: { "201": { description: "Lote registrado" } } },
      },
      "/api/v1/almacen/lotes/consumir": {
        post: { summary: "Consumir stock de lotes en orden FEFO", tags: ["Almacén"], security: bearerOrKey, responses: { "200": { description: "Consumo FEFO aplicado" } } },
      },
      "/api/v1/planes/full": {
        get: { summary: "Listar planes Mercado Envíos Full", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Planes Full" } } },
        post: { summary: "Crear plan Mercado Envíos Full", tags: ["Planes"], security: bearerOrKey, responses: { "201": { description: "Plan creado" } } },
      },
      "/api/v1/planes/full/{id}": {
        get: { summary: "Detalle de plan Mercado Envíos Full", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Detalle del plan" } } },
      },
      "/api/v1/planes/full/{id}/items/{itemId}": {
        patch: { summary: "Registrar avance de picking en plan Full", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Avance registrado" } } },
      },
      "/api/v1/planes/full/{id}/cierre": {
        post: { summary: "Registrar cierre parcial o final de plan Full", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Cierre registrado" } } },
      },
      "/api/v1/planes/fabrica": {
        get: { summary: "Listar planes de ingreso de fábrica", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Planes de fábrica" } } },
        post: { summary: "Crear plan de ingreso de fábrica", tags: ["Planes"], security: bearerOrKey, responses: { "201": { description: "Plan creado" } } },
      },
      "/api/v1/planes/fabrica/{id}": {
        get: { summary: "Detalle de plan de ingreso de fábrica", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Detalle del plan" } } },
      },
      "/api/v1/planes/fabrica/{id}/items/{itemId}": {
        patch: { summary: "Registrar avance de control/ingreso en plan de fábrica", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Avance registrado" } } },
      },
      "/api/v1/planes/fabrica/{id}/cierre": {
        post: { summary: "Registrar cierre parcial o final de plan de fábrica", tags: ["Planes"], security: bearerOrKey, responses: { "200": { description: "Cierre registrado" } } },
      },
      "/api/v1/pedidos": {
        get: { summary: "Listar pedidos OMS", tags: ["Pedidos"], security: bearerOrKey, responses: { "200": { description: "Pedidos" } } },
        post: { summary: "Crear pedido con Saga de reserva", tags: ["Pedidos"], security: bearerOrKey, responses: { "201": { description: "Pedido creado" } } },
      },
      "/api/v1/pedidos/{id}": {
        get: { summary: "Detalle de pedido, ítems y eventos", tags: ["Pedidos"], security: bearerOrKey, responses: { "200": { description: "Detalle" } } },
      },
      "/api/v1/pedidos/{id}/estado": {
        post: { summary: "Transición de estado OMS", tags: ["Pedidos"], security: bearerOrKey, responses: { "200": { description: "Estado actualizado" } } },
      },
      "/api/v1/pedidos/{id}/envios": {
        get: { summary: "Listar envíos parciales", tags: ["Pedidos"], security: bearerOrKey, responses: { "200": { description: "Envíos" } } },
        post: { summary: "Crear envío parcial (Split Shipment)", tags: ["Pedidos"], security: bearerOrKey, responses: { "201": { description: "Envío creado" } } },
      },
      "/api/v1/pedidos/{id}/rma": {
        get: { summary: "Listar inspecciones RMA", tags: ["Pedidos"], security: bearerOrKey, responses: { "200": { description: "Inspecciones" } } },
        post: { summary: "Registrar RMA (exclusivo administrador)", tags: ["Pedidos"], security: bearerOrKey, responses: { "201": { description: "RMA registrada" } } },
      },
      "/api/v1/pedidos/clientes": {
        get: { summary: "Listar clientes", tags: ["Clientes"], security: bearerOrKey, responses: { "200": { description: "Clientes" } } },
        post: { summary: "Crear cliente", tags: ["Clientes"], security: bearerOrKey, responses: { "201": { description: "Cliente creado" } } },
      },
      "/api/v1/backorders": {
        get: { summary: "Listar cola de backorders FIFO", tags: ["Backorders"], security: bearerOrKey, responses: { "200": { description: "Backorders" } } },
        post: { summary: "Registrar backorder", tags: ["Backorders"], security: bearerOrKey, responses: { "201": { description: "Registrado" } } },
      },
      "/api/v1/backorders/asignar-fifo": {
        post: { summary: "Asignación automática FIFO de backorders", tags: ["Backorders"], security: bearerOrKey, responses: { "200": { description: "Asignaciones" } } },
      },
      "/api/v1/despacho/local": {
        get: { summary: "Pedidos locales pendientes de despacho", tags: ["Despacho"], security: bearerOrKey, responses: { "200": { description: "Pedidos locales" } } },
      },
      "/api/v1/despacho/{id}/scan-bulto": {
        post: { summary: "Registrar escaneo de bulto", tags: ["Despacho"], security: bearerOrKey, responses: { "200": { description: "Progreso de bultos" } } },
      },
      "/api/v1/despacho/{id}/confirmar": {
        post: { summary: "Confirmar despacho/entrega local", tags: ["Despacho"], security: bearerOrKey, responses: { "200": { description: "Confirmado" } } },
      },
      "/api/v1/reparto/pedidos": {
        get: { summary: "Pedidos de reparto externo", tags: ["Reparto"], security: bearerOrKey, responses: { "200": { description: "Pedidos de reparto" } } },
      },
      "/api/v1/reparto/asignar": {
        post: { summary: "Asignar reparto a cadete (exclusivo logistica)", tags: ["Reparto"], security: bearerOrKey, responses: { "200": { description: "Asignado" } } },
      },
      "/api/v1/reparto/{id}/aceptar": {
        post: { summary: "Aceptar reparto asignado (exclusivo cadete)", tags: ["Reparto"], security: bearerOrKey, responses: { "200": { description: "Aceptado" } } },
      },
      "/api/v1/reparto/{id}/entregar": {
        post: { summary: "Confirmar entrega con geofencing Haversine", tags: ["Reparto"], security: bearerOrKey, responses: { "200": { description: "Entregado" } } },
      },
      "/api/v1/reparto/ubicacion": {
        post: { summary: "Reportar GPS en vivo (exclusivo cadete)", tags: ["Reparto"], security: bearerOrKey, responses: { "200": { description: "OK" } } },
      },
      "/api/v1/reparto/ubicaciones": {
        get: { summary: "Consultar GPS en vivo (logistica/administrador)", tags: ["Reparto"], security: bearerOrKey, responses: { "200": { description: "Ubicaciones" } } },
      },
      "/api/v1/mapa/datos": {
        get: { summary: "Datos del mapa de clientes y GPS", tags: ["Mapa"], security: bearerOrKey, responses: { "200": { description: "Depósito, clientes y GPS" } } },
      },
      "/api/v1/mapa/clientes/{id}/geocode": {
        patch: { summary: "Actualizar dirección y coordenadas de cliente", tags: ["Mapa"], security: bearerOrKey, responses: { "200": { description: "Cliente geocodificado" } } },
      },
      "/api/v1/chat/mensajes": {
        get: { summary: "Listar mensajes de equipo", tags: ["Chat"], security: bearerOrKey, responses: { "200": { description: "Mensajes" } } },
        post: { summary: "Enviar mensaje de equipo", tags: ["Chat"], security: bearerOrKey, responses: { "201": { description: "Enviado" } } },
      },
      "/api/v1/chat/no-leidos": {
        get: { summary: "Contar mensajes no leídos", tags: ["Chat"], security: bearerOrKey, responses: { "200": { description: "Total" } } },
      },
      "/api/v1/chat/marcar-leidos": {
        post: { summary: "Marcar mensajes como leídos", tags: ["Chat"], security: bearerOrKey, responses: { "204": { description: "Marcados" } } },
      },
      "/api/v1/chat/bot": {
        post: { summary: "Consultar al Chatbot SoD", tags: ["Chat"], security: bearerOrKey, responses: { "200": { description: "Respuesta del bot" } } },
      },
      "/api/v1/chat/bot/{id}/feedback": {
        post: { summary: "Registrar feedback de respuesta del bot", tags: ["Chat"], security: bearerOrKey, responses: { "204": { description: "Registrado" } } },
      },
    },
  };
}
