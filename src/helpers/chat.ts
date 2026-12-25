import { USER_ROLES, type UserRole } from "./roles.js";

export interface ChatMessage {
  id: number;
  tenantId: number;
  emisor: string;
  destinatario: string;
  mensaje: string;
  createdAt: string;
}

export interface BotTurnResponse {
  intencion: string;
  confianza: number;
  resultado: "resuelta" | "denegada_sod" | "fallback";
  respuesta: string;
  chips: string[];
  handoffSugerido: boolean;
  eventId?: number;
}

interface IntentRule {
  id: string;
  keywords: readonly string[];
  allowedRoles: readonly UserRole[];
  answer: (query: string, orderRef: string | null) => string;
}

const ROLE_CHIPS: Record<UserRole, readonly string[]> = {
  superadmin: ["Alta de empresa", "Suspender empresa"],
  master: ["Ver auditoría forense", "Gestionar usuarios"],
  administrador: ["Stock disponible", "Estado de pedidos", "Gestionar usuarios"],
  logistica: ["Asignar reparto a cadete", "Ver GPS en vivo"],
  operador: ["Consultar stock", "Crear pedido", "Estado de pedidos"],
  picker: ["Consultar stock", "Pedidos por armar"],
  despachador: ["Despacho local", "Escanear bultos"],
  cadete: ["Mis repartos", "Confirmar entrega GPS"],
  consulta: ["Consultar stock", "Ver pedidos"],
};

const INTENT_RULES: readonly IntentRule[] = [
  {
    id: "auditoria_forense",
    keywords: ["auditoria", "auditoría", "forense", "exportar csv", "logs"],
    allowedRoles: ["master"],
    answer: () =>
      "La bitácora forense está disponible en el módulo 'Auditoría Forense' con filtros por usuario/acción y exportación CSV/JSON.",
  },
  {
    id: "gestion_empresas",
    keywords: ["empresa", "empresas", "tenant", "tenants", "suspender"],
    allowedRoles: ["superadmin"],
    answer: () =>
      "Desde 'Empresas (Tenants)' puedes dar de alta nuevas empresas, crear su usuario inicial y habilitar o suspender su acceso.",
  },
  {
    id: "asignar_reparto",
    keywords: ["asignar", "cadete", "reparto", "gps", "domicilio", "transporte"],
    allowedRoles: ["logistica", "administrador", "cadete"],
    answer: () =>
      "Las entregas Domicilio/Transporte las asigna exclusivamente 'logistica' en 'Reparto y Mapa'. El 'cadete' acepta y confirma entrega con geofencing de 200m.",
  },
  {
    id: "despacho_local",
    keywords: ["despacho", "bulto", "bultos", "comisionista", "mabel", "canje"],
    allowedRoles: ["despachador", "administrador"],
    answer: () =>
      "El despacho local (Centro de distribución, Comisionista, Mabel, Canje) opera desde 'Despacho Local' con escaneo de bultos.",
  },
  {
    id: "consultar_stock",
    keywords: ["stock", "inventario", "sku", "disponible", "ajuste", "quiebre"],
    allowedRoles: ["administrador", "operador", "picker", "consulta"],
    answer: () =>
      "Puedes consultar stock físico, reservado y disponible neto en 'Stock e Inventario'. Los ajustes (+/-) están habilitados para administrador y operador.",
  },
  {
    id: "consultar_pedido",
    keywords: ["pedido", "pedidos", "oms", "ped-", "estado", "cliente"],
    allowedRoles: ["administrador", "operador", "picker", "despachador", "logistica", "consulta"],
    answer: (_q, orderRef) =>
      orderRef
        ? `Para revisar el pedido #${orderRef}, búscalo en 'Pedidos y OMS' por su nota o estado del ciclo.`
        : "Puedes filtrar pedidos por nota, cliente o estado OMS desde el módulo 'Pedidos y OMS'.",
  },
  {
    id: "ayuda_general",
    keywords: ["hola", "ayuda", "menu", "menú", "que puedo hacer", "qué puedo hacer"],
    allowedRoles: USER_ROLES,
    answer: () =>
      "Soy el asistente operativo de StockAgent. Usa los accesos sugeridos según tu rol o escribe tu consulta.",
  },
];

export function getRoleChips(role: UserRole): string[] {
  return [...(ROLE_CHIPS[role] ?? ROLE_CHIPS.consulta)];
}

export function classifyBotIntent(queryRaw: string, role: UserRole): BotTurnResponse {
  const query = queryRaw.trim();
  const normalized = query.toLowerCase();
  const chips = getRoleChips(role);

  if (!normalized) {
    return {
      intencion: "ayuda_general",
      confianza: 1,
      resultado: "resuelta",
      respuesta: "Escribe una consulta sobre tu operación o elige una sugerencia.",
      chips,
      handoffSugerido: false,
    };
  }

  const orderMatch = query.match(/#?(PED-[A-Z0-9-]+)/i);
  const orderRef = orderMatch ? orderMatch[1].toUpperCase() : null;

  for (const rule of INTENT_RULES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      if (!rule.allowedRoles.includes(role)) {
        return {
          intencion: rule.id,
          confianza: 0.9,
          resultado: "denegada_sod",
          respuesta: `Tu rol '${role}' no tiene habilitada la operación '${rule.id}' por segregación de funciones (SoD). Si necesitas asistencia, deriva la consulta al Chat de Equipo.`,
          chips,
          handoffSugerido: true,
        };
      }
      return {
        intencion: rule.id,
        confianza: 0.9,
        resultado: "resuelta",
        respuesta: rule.answer(query, orderRef),
        chips,
        handoffSugerido: false,
      };
    }
  }

  return {
    intencion: "desconocida",
    confianza: 0.2,
    resultado: "fallback",
    respuesta:
      "No identifiqué una acción exacta para esa consulta. Prueba una de las opciones de tu rol o envía el mensaje al Chat de Equipo.",
    chips,
    handoffSugerido: true,
  };
}
