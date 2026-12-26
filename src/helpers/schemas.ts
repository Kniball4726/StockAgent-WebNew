import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().trim().min(1, "El usuario es obligatorio."),
  password: z.string().min(1, "La contraseña es obligatoria."),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "La contraseña actual es obligatoria."),
  newPassword: z.string().min(10, "La nueva contraseña debe tener al menos 10 caracteres."),
});

export const createUserSchema = z.object({
  username: z.string().trim().min(2, "username debe tener al menos 2 caracteres."),
  password: z.string().min(10, "password debe tener al menos 10 caracteres."),
  role: z.string().trim().min(1, "role es obligatorio."),
  tenantId: z.number().int().positive("tenantId debe ser un entero positivo.").optional(),
  nombre: z.string().trim().optional(),
  email: z.string().trim().email("email inválido.").optional().or(z.literal("")),
});

export const updateUserSchema = z.object({
  nombre: z.string().trim().optional(),
  email: z.string().trim().email("email inválido.").optional().or(z.literal("")),
  password: z.string().min(10, "password debe tener al menos 10 caracteres.").optional(),
  role: z.string().trim().optional(),
  tenantId: z.number().int().positive("tenantId debe ser un entero positivo.").optional(),
});

export const upsertLocationSchema = z.object({
  productCode: z.string().trim().min(1, "productCode es obligatorio."),
  ubicacion: z.string().trim().min(1, "ubicacion es obligatoria."),
  tipoZona: z.enum(["picking", "pulmon", "pallet", "recepcion", "cuarentena"]).optional(),
  stock: z.number().int().min(0).optional(),
  capacidadMax: z.number().int().min(0).optional(),
  esPrincipal: z.boolean().optional(),
});

export const transferLocationSchema = z.object({
  productCode: z.string().trim().min(1, "productCode es obligatorio."),
  origenUbicacion: z.string().trim().min(1, "origenUbicacion es obligatorio."),
  destinoUbicacion: z.string().trim().min(1, "destinoUbicacion es obligatorio."),
  cantidad: z.number().int().positive("cantidad debe ser un entero positivo."),
});

export const createLotSchema = z.object({
  productCode: z.string().trim().min(1, "productCode es obligatorio."),
  lote: z.string().trim().min(1, "lote es obligatorio."),
  ubicacion: z.string().trim().optional(),
  fechaVencimiento: z.string().nullable().optional(),
  stock: z.number().int().positive("stock debe ser un entero positivo."),
  notas: z.string().optional(),
});

export const consumeFefoSchema = z.object({
  productCode: z.string().trim().min(1, "productCode es obligatorio."),
  cantidad: z.number().int().positive("cantidad debe ser un entero positivo."),
  ubicacion: z.string().trim().optional(),
});

export const createFullPlanSchema = z.object({
  nombreEnvio: z.string().trim().min(1, "nombreEnvio es obligatorio."),
  archivoExcel: z.string().optional(),
  pickerAsignado: z.string().optional(),
  items: z
    .array(
      z.object({
        codigo: z.string().trim().min(1),
        descripcion: z.string().optional(),
        cantidadSolicitada: z.number().int().positive(),
      })
    )
    .min(1, "Debe incluir al menos un ítem."),
});

export const createFactoryPlanSchema = z.object({
  nombreRemito: z.string().trim().min(1, "nombreRemito es obligatorio."),
  archivoRemito: z.string().optional(),
  pickerAsignado: z.string().optional(),
  items: z
    .array(
      z.object({
        codigo: z.string().trim().min(1),
        descripcion: z.string().optional(),
        cantidadEsperada: z.number().int().positive(),
      })
    )
    .min(1, "Debe incluir al menos un ítem."),
});

export const closePlanSchema = z.object({
  tipo: z.enum(["parcial", "final"]).optional(),
  detalleItems: z.record(z.string(), z.unknown()).optional(),
});

export const adjustStockSchema = z.object({
  code: z.string().trim().min(1, "code es obligatorio."),
  delta: z.number().int().refine((n) => n !== 0, "delta no puede ser cero."),
  movementType: z.string().optional(),
  detalle: z.string().optional(),
});

export const reserveStockSchema = z.object({
  referenciaTipo: z.string().trim().min(1).optional(),
  referenciaId: z.string().trim().min(1, "referenciaId es obligatorio."),
  items: z
    .array(z.object({ code: z.string().trim().min(1), cantidad: z.number().int().positive() }).passthrough())
    .min(1, "items debe contener al menos un producto."),
  nota: z.string().optional(),
});

export const releaseReservationSchema = z.object({
  referenciaTipo: z.string().trim().min(1).optional(),
  referenciaId: z.string().trim().min(1, "referenciaId es obligatorio."),
});

export const createClientSchema = z
  .object({
    nombre: z.string().trim().min(1, "nombre es obligatorio."),
    codigo: z.string().optional(),
    direccion: z.string().optional(),
  })
  .passthrough();

export const createOrderSchema = z
  .object({
    items: z
      .array(z.object({ productCode: z.string().trim().min(1), cantidad: z.number().int().positive() }).passthrough())
      .min(1, "Debe incluir al menos un ítem."),
  })
  .passthrough();

export const transitionOrderSchema = z
  .object({
    estadoNuevo: z.string().trim().min(1, "estadoNuevo es obligatorio."),
    motivo: z.string().optional(),
  })
  .passthrough();

export const createShipmentSchema = z
  .object({
    items: z.array(z.object({}).passthrough()).min(1, "items es obligatorio."),
  })
  .passthrough();

export const createRmaSchema = z
  .object({
    motivo: z.string().trim().min(1, "motivo es obligatorio."),
    lineas: z.array(z.object({}).passthrough()).min(1, "lineas es obligatorio."),
  })
  .passthrough();

export const registerBackorderSchema = z
  .object({
    productCode: z.string().trim().min(1, "productCode es obligatorio."),
    cantidadPendiente: z.number().int().positive("cantidadPendiente debe ser > 0."),
  })
  .passthrough();

export const allocateFifoSchema = z.object({
  productCode: z.string().trim().min(1, "productCode es obligatorio."),
  cantidadDisponible: z.number().int().positive("cantidadDisponible debe ser > 0."),
});

export const scanBultoSchema = z
  .object({
    bultosEscaneados: z.number().int().positive().optional(),
    codigoBulto: z.string().optional(),
  })
  .passthrough();

export const assignRepartoSchema = z
  .object({
    pedidoId: z.number().int().positive("pedidoId es obligatorio."),
    cadeteUsername: z.string().trim().min(1, "cadeteUsername es obligatorio."),
  })
  .passthrough();

export const coordinatesSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  .passthrough();

export const chatMessageSchema = z.object({
  destinatario: z.string().trim().optional(),
  mensaje: z.string().trim().min(1, "mensaje no puede estar vacío."),
});

export const chatbotAskSchema = z.object({
  pregunta: z.string().trim().min(1, "pregunta es obligatoria."),
});

export const chatbotFeedbackSchema = z.object({
  util: z.boolean(),
});

export const createTenantSchema = z
  .object({
    slug: z.string().trim().min(2, "slug es obligatorio."),
    nombre: z.string().trim().min(2, "nombre es obligatorio."),
    adminUsername: z.string().trim().min(2, "adminUsername es obligatorio."),
    adminPassword: z.string().min(10, "adminPassword debe tener al menos 10 caracteres."),
  })
  .passthrough();

export const updateTenantSchema = z
  .object({
    nombre: z.string().trim().min(2, "nombre es obligatorio."),
  })
  .passthrough();

export const upsertTenantIntegrationsSchema = z.object({
  smtpHost: z.string().trim().optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpUser: z.string().trim().optional(),
  smtpFrom: z.string().trim().optional(),
  smtpPass: z.string().optional(),
  telegramChatId: z.string().trim().optional(),
  telegramBotToken: z.string().optional(),
  mlSellerId: z.string().trim().optional(),
  mlClientId: z.string().trim().optional(),
  mlClientSecret: z.string().optional(),
  depositoLat: z.number().min(-90).max(90).optional(),
  depositoLng: z.number().min(-180).max(180).optional(),
  geofenceMetros: z.number().int().min(10).max(50000).optional(),
});

export const setStatusSchema = z.object({
  activo: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const createProductSchema = z.object({
  code: z.string().trim().min(1, "code es obligatorio."),
  name: z.string().trim().min(1, "name es obligatorio."),
  stock: z.number().int().min(0).optional(),
  stockMinimo: z.number().int().min(0).optional(),
  stockMaximo: z.number().int().min(0).optional(),
  codBarras: z.string().trim().optional(),
  ubicacion: z.string().trim().optional(),
});

export const upsertFormaIngresoSchema = z.object({
  codigo: z.string().trim().min(2, "codigo es obligatorio."),
  nombre: z.string().trim().min(2, "nombre es obligatorio."),
  tipoFlujo: z.enum(["fabrica", "compra_proveedor", "devolucion", "ajuste_positivo"]),
  requiereLote: z.boolean().optional(),
});

export const formaIngresoStatusSchema = z.object({
  activo: z.boolean(),
});
