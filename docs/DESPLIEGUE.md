# Despliegue

Frig es un export estático de Next.js. No tiene servidor propio: la API Ginnung hace el trabajo y el front se sirve como archivos.

## Regla principal

`production` es lo publicado. Cada push a `production` corre `deploy.yml` y publica. Por eso a `production` solo se llega por PR con el CI en verde (ver [CONTRIBUTING.md](../CONTRIBUTING.md)).

## Producción

`deploy.yml` hace, en orden:

1. `npm ci`, lint, `next typegen`, type-check y tests.
2. `npm run build` con `NEXT_PUBLIC_YGGDRA_API_BASE=https://api.yggdra.cl/api` y `NEXT_PUBLIC_APP_BUILD` igual al número de ejecución.
3. `node scripts/post-export.mjs`: escribe `out/_headers` y `out/.htaccess`.
4. `node scripts/verify-chunks.mjs`: falla si el export referencia un chunk que no trae.
5. `wrangler deploy` con `wrangler.jsonc`. El worker `workers/asset-rewrites.js` sirve los assets y resuelve las rutas del SPA.
6. Purga de caché de la zona, solo si existe el secret `CLOUDFLARE_ZONE_ID`.

Dominios: frig.yggdra.cl, www.frig.yggdra.cl e intranet.macanuobowl.cl. Un mismo build sirve a todas las marcas: el dominio elige la sucursal en la API.

Secrets que usa (solo nombres): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y, opcional, `CLOUDFLARE_ZONE_ID`. Sus valores viven en GitHub Actions.

Lanzar el workflow a mano desde otra rama no publica nada: el job exige `refs/heads/production`.

## Staging

Cada push a `staging` corre `staging.yml`, que compila con `NEXT_PUBLIC_BASE_PATH=/frig` y publica en GitHub Pages del repo. En ese dominio la sesión va por `Authorization: Token`, porque no es el mismo sitio que la API.

## Después de publicar

- **Perfil** muestra la versión (`v` más `NEXT_PUBLIC_APP_BUILD`). Compárala con la ejecución de Actions para saber qué versión ves. El service worker usa ese mismo número para traer la versión nueva.
- `nightly-smoke.yml` corre Playwright contra producción cada día a las 07:00 de Chile y falla con violaciones de CSP o si la sesión queda legible en `localStorage`.
- `unpublished-branches.yml` deja al día un issue con las ramas que tienen cambios sin publicar.
- Si el CI o el deploy fallan, `ci-failure-issue.yml` abre o comenta un issue.

## Volver atrás

Revierte el PR en GitHub (botón *Revert*) y mergea el PR de reversión a `production`. Eso vuelve a publicar la versión anterior por el mismo camino. No publiques a mano con `wrangler`: el próximo deploy lo pisa.

## Qué no hacer

- `wrangler deploy` desde tu PC.
- `[skip ci]` en commits que van a `production`: también salta el deploy.
- Cambiar workflows, variables de producción o secrets en un PR de documentación.
