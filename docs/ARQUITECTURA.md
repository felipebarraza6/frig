# Arquitectura — Frig

Cliente Next.js con export estático. La sesión, la sucursal y el catálogo viven en el navegador y se refrescan contra la API Ginnung.

## Estructura

```
src/app            rutas (App Router): operación, auth, checkout, menú público, políticas
src/components     POS, cocina (KDS), mesas, sucursales, landing, UI
src/lib            cliente HTTP, sesión, stores
src/content        textos de la landing
public/brand       marca
scripts            sync de contrato, post-export, auditoría de API
```

## Flujo de una venta

```mermaid
flowchart LR
  operador[Operador] --> pos[POS en el navegador]
  pos --> api[API Yggdra]
  api --> caja[Caja y pagos]
  api --> stock[Inventario y recetas]
  api --> kds[Comandas de cocina]
```

Cada llamada de negocio manda `X-Branch-ID`. La sesión va en la cookie HttpOnly `auth_token` (con `X-CSRFToken` en las escrituras) cuando la página y la API son del mismo sitio, y en `Authorization: Token` en los demás dominios. La regla está en `src/lib/api/auth-mode.ts`. La sucursal activa y el tema white-label se resuelven al entrar y se guardan en el cliente. Un mismo build sirve varias marcas: el dominio elige la sucursal en la API.

## Contrato

`scripts/sync-contract.mjs` escribe los tipos en `src/lib/api/types/` y el sha en `src/lib/api/contract-sha.ts`. `contract.yml` compara ese sha con el de la API en producción en cada push. El chequeo completo (sync y `tsc`) corre en `yggdra_infra`.

## Permisos en el cliente

El rol de la sucursal activa (`branch_assignments[].role_code`) decide qué rutas y acciones muestra la app. Los hooks están en `src/lib/store/session.ts` y el menú lateral (`src/components/app-sidebar/`) filtra con ellos. Ocultar en el cliente es comodidad: la API valida cada permiso. Detalle en [ROLES-Y-PERMISOS.md](ROLES-Y-PERMISOS.md).

## Impresión térmica

`src/lib/printing/qz-pos.ts` habla con QZ Tray en el PC de la caja y arma el ticket ESC/POS. La API firma cada pedido de QZ (`/printing/qz/certificate` y `/printing/qz/sign`). La configuración es por estación y se guarda en la configuración del módulo POS. Guía en [IMPRESION-QZ.md](IMPRESION-QZ.md).

## Publicación

`production` compila sin prefijo y `deploy.yml` lo publica en Cloudflare Workers para los tres dominios. `scripts/post-export.mjs` genera `out/_headers` (cabeceras de seguridad y caché) y `out/.htaccess` por si se sirve en Apache. Las rutas del SPA en Workers las resuelve `workers/asset-rewrites.js`. `staging` compila con `NEXT_PUBLIC_BASE_PATH=/frig` y sube a GitHub Pages. Detalle en [DESPLIEGUE.md](DESPLIEGUE.md).
