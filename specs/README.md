# Spec-Driven Development (SDD) · StockAgent Web

Este directorio es la **fuente de verdad funcional y arquitectónica** de **StockAgent Web**.
Toda funcionalidad nueva o cambio estructural sigue las 5 fases SDD antes de considerarse terminado.

## Flujo de Trabajo

| Fase | Artefacto | Propósito |
| :--- | :--- | :--- |
| **1. Especificar** | `specs/features/NNN-<slug>/spec.md` | Qué se construye, roles SoD, requisitos `RF-XX` y criterios Given/When/Then. |
| **2. Planificar** | `specs/features/NNN-<slug>/plan.md` (+ ADR) | Diseño técnico modular validado contra `constitution.md` y contratos `/api/v1/`. |
| **3. Desglosar** | `specs/features/NNN-<slug>/tasks.md` | Tareas atómicas trazadas a `RF-XX`, pruebas y refactorización post-verde. |
| **4. Implementar** | Código modular en `packages/`, `services/`, `apps/` + tests | Ejecución en orden con pase obligatorio de refactorización al pasar pruebas. |
| **5. Verificar** | Estado `Implemented` + `AGENTS.md` + `MEMORY.md` | Validar `typecheck`, `build` y `test`, reflejar la spec en `AGENTS.md` y actualizar `MEMORY.md`. |

## Estructura

```text
specs/
├── README.md
├── constitution.md
├── templates/
│   ├── spec.template.md
│   ├── plan.template.md
│   ├── tasks.template.md
│   └── adr.template.md
├── adrs/
│   └── README.md
└── features/
    └── README.md
```
