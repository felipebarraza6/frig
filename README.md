# Frig

## Qué es

Frig es el punto de venta gastronómico de Ginnung: caja, cocina, mesas, inventario, recetas y finanzas, multi-sucursal y white-label. Corre en el navegador y habla con la API Yggdra. No tiene backend propio.

## A quién sirve

Locales de comida y grupos con varias sucursales que venden en mostrador, mesa o delivery, y el equipo que administra catálogo, caja y compras. Sitios actuales del mismo build: [frig.yggdra.cl](https://frig.yggdra.cl), www.frig.yggdra.cl e intranet.macanuobowl.cl.

## Stack

Next.js 16 (App Router, export estático), React 19, TypeScript, Tailwind CSS 4, TanStack Query, Zustand, Framer Motion. El CI instala con npm y `package-lock.json` (Node 24). También hay `bun.lock` en el repo; el pipeline no lo usa.

## Cómo correr en local

Requisito: Node 24, el mismo del CI (Next 16 pide al menos 20.9), y la API Ginnung en el puerto 8000 si vas a pegarle en local.

```bash
npm ci
npm run dev
```

La app queda en http://localhost:3000. Sin `NEXT_PUBLIC_YGGDRA_API_BASE`, el cliente de desarrollo apunta a `http://localhost:8000/api`.


## Variables de entorno

Solo nombres. Copia el ejemplo a un archivo local y completa los valores ahí. No los commitees ni los pegues en un issue.

| Nombre | Uso |
|--------|-----|
| `NEXT_PUBLIC_YGGDRA_API_BASE` | Base de la API, con `/api` |
| `NEXT_PUBLIC_APP_BUILD` | Identificador de build que muestra la app |
| `NEXT_PUBLIC_BASE_PATH` | Prefijo del export. Staging lo fija en `/frig` |
| `NEXT_PUBLIC_STAGING_URL` | URL pública del staging, para la landing |
| `YGGDRA_SCHEMA_YML` | Freeze local para `npm run sync-contract` |
| `YGGDRA_SCHEMA_URL` | URL alternativa del schema, solo el script de sync |
| `YGGDRA_INFRA_GITHUB_TOKEN` | Token opcional del script de sync para leer el repo de la API. No lo documentes con valor |
| `YGGDRA_INFRA_REF` | Ref del freeze en GitHub, solo el script de sync |

No hay `.env.example` en la rama por defecto. En CI y en el deploy de producción el workflow inyecta `NEXT_PUBLIC_YGGDRA_API_BASE` apuntando a `https://api.yggdra.cl/api`.


## Scripts

| Comando | Qué hace |
|---------|----------|
| `npm run dev` | Next en desarrollo |
| `npm run build` | Export estático |
| `npm run lint` | ESLint |
| `npm run type-check` | `tsc --noEmit` |
| `npm test` | Vitest |
| `npm run test:watch` | Vitest en watch |
| `npm run sync-contract` | Regenera `src/lib/api/types/yggdra.d.ts` y `src/lib/api/contract-sha.ts` |
| `npm run audit:api` | Cruza el cliente con el OpenAPI |
| `npm run verify:chunks` | Revisa que `out/` traiga cada chunk referenciado |

`scripts/post-export.mjs` escribe `out/_headers` y `out/.htaccess` después del export, y `npm run verify:chunks` revisa que el export traiga cada chunk que referencia. Los dos los llama el deploy; no hace falta correrlos para desarrollar.


## Deploy

`production` es lo publicado. Merge a `production` = deploy. El detalle está en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md) y las reglas de ramas en [CONTRIBUTING.md](CONTRIBUTING.md).

| Evento | Workflow | Qué hace |
|--------|----------|----------|
| Push a `production`, o dispatch desde `production` | `deploy.yml` | Lint, tipos, tests, build y publicación en Cloudflare Workers: frig.yggdra.cl, www.frig.yggdra.cl e intranet.macanuobowl.cl |
| PR y push a `production` | `ci.yml` | Lint, tipos, tests y build. No publica. Se salta los PR que solo tocan Markdown o `docs/**` |
| Push a `staging` | `staging.yml` | Export con prefijo `/frig` en GitHub Pages del repo |
| Push a cualquier rama | `contract.yml` | Compara el `schema_sha256` de la API en producción con `src/lib/api/contract-sha.ts` |
| Todos los días, 07:00 de Chile | `nightly-smoke.yml` | Playwright contra producción (`e2e/smoke.spec.ts`) |
| Lunes y cada push a `production` | `unpublished-branches.yml` | Mantiene un issue con las ramas que tienen cambios sin publicar |
| CI o deploy en rojo | `ci-failure-issue.yml` | Abre o comenta un issue |

No hagas `wrangler deploy` desde tu PC: el próximo deploy lo pisa.

## Relación con la API Ginnung

La sucursal activa viaja en `X-Branch-ID`. La sesión depende del dominio:

- **Mismo sitio que la API** (frig.yggdra.cl ↔ api.yggdra.cl): cookie HttpOnly `auth_token` y `X-CSRFToken` en las escrituras. El navegador no expone la sesión a JavaScript.
- **Otro dominio** (intranets de clientes, staging en github.io): `Authorization: Token`, con el token en `localStorage`, porque el navegador no manda la cookie entre sitios.

La regla vive en `src/lib/api/auth-mode.ts`. El smoke nocturno falla si en producción la sesión queda legible en `localStorage`.

Módulos de la API que usa el cliente: accounts, branches, recipes, inventory, sales, finance, customers, suppliers, plan-checkout, tables, promotions, shared, public-catalog, public, external-apps, analytics y printing (firma de QZ Tray).

`npm run sync-contract` lee el freeze local (`YGGDRA_SCHEMA_YML` o `../yggdra_infra/api/schema/openapi.yaml`) o, si no está, intenta la API. Si el schema no se puede bajar, el script puede actualizar solo el sha.

Id de consumidor y etiqueta de issues de backend: `front:frig`.

El chequeo completo de contrato (sync de tipos y `tsc`) corre en `yggdra_infra`. Este repo solo compara el sha en `contract.yml`.

## Documentación

Índice completo en [docs/README.md](docs/README.md). Lo más usado:

| Documento | Para quién |
|-----------|------------|
| [Uso de la app](docs/USO.md) | Equipo del local |
| [Roles y permisos](docs/ROLES-Y-PERMISOS.md) | Dueños y administradores |
| [Impresión térmica con QZ Tray](docs/IMPRESION-QZ.md) | Quien instala la caja |
| [Atajos de teclado](docs/ATAJOS.md) | Todos |
| [Accesibilidad](docs/ACCESIBILIDAD.md) | Desarrollo |
| [Despliegue](docs/DESPLIEGUE.md) | Desarrollo |
| [Arquitectura](docs/ARQUITECTURA.md) | Desarrollo |

## Enlaces

- Índice de documentación: [docs/README.md](docs/README.md)
- Arquitectura: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)
- Mapa de API del cliente: [docs/api-map.md](docs/api-map.md)
- API Ginnung: https://github.com/felipebarraza6/yggdra_infra
- Chequeo de contrato: https://github.com/felipebarraza6/yggdra_infra/blob/main/docs/CONTRACT_CHECK.md
- Consumidores: https://github.com/felipebarraza6/yggdra_infra/blob/main/docs/CONSUMERS.md
- Producción: https://frig.yggdra.cl
