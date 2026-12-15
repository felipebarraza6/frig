# Documentación de Frig

## Vigente

### Para el equipo del local

| Documento | Contenido |
|-----------|-----------|
| [USO.md](USO.md) | Entrar, moverse por la app y tareas por rol |
| [ROLES-Y-PERMISOS.md](ROLES-Y-PERMISOS.md) | Qué ve y puede hacer cada rol |
| [IMPRESION-QZ.md](IMPRESION-QZ.md) | Instalar QZ Tray y configurar la impresora térmica |
| [ATAJOS.md](ATAJOS.md) | Paleta de comandos (⌘K / Ctrl+K) y atajos de teclado |

Las guías detalladas viven en la app, en **Ayuda → Guías** (`src/lib/help/guides.ts`).

### Para desarrollo

| Documento | Contenido |
|-----------|-----------|
| [../README.md](../README.md) | Stack, cómo correr en local, variables y scripts |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | Ramas, PR e issues |
| [ARQUITECTURA.md](ARQUITECTURA.md) | Estructura, sesión, contrato, permisos e impresión |
| [DESPLIEGUE.md](DESPLIEGUE.md) | Workflows, producción, staging y cómo volver atrás |
| [ACCESIBILIDAD.md](ACCESIBILIDAD.md) | Qué está resuelto, checklist y pendientes |
| [api-map.md](api-map.md) | Endpoints que usa el cliente |

## Histórico

Auditorías, planes y requerimientos de fechas pasadas. Sirven de contexto, pero pueden no describir el estado actual: si chocan con un documento vigente, manda el vigente.

- Auditorías: `auditoria-*.md`
- Planes: `plan-*.md` (por ejemplo `plan-deploy-ftps-sftp.md` describe el deploy por FTP que ya no se usa)
- Requerimientos al backend: `requerimientos-backend-*.md`, `checkout-requerimientos-backend.md`, `landing-config-requerimientos-backend.md`, `api/`
- Validaciones: `validacion-*.md`, `evidencia/`
- Piloto de impresión: `qz-printing/`
- Otros: `backend-cierre-produccion.md`, `fase1-gtm-frontend-2026-10-17.md`, `gaps-crm-pendientes.md`, `tasks/`
