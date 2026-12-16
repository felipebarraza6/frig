# Cómo contribuir

## Ramas

**`production` es la única fuente de verdad.** Lo que está ahí es lo que está publicado en frig.yggdra.cl, intranet.macanuobowl.cl y www.frig.yggdra.cl: cada push a `production` corre `deploy.yml` (Cloudflare Workers).

| Rama | Rol |
|------|-----|
| `production` | Publicado. Solo cambia por PR con el CI en verde. Merge = deploy. |
| Ramas de trabajo (`feat/…`, `fix/…`) | Salen de `production` y vuelven por PR a `production`. |
| `dev`, `staging`, `main` | Históricas. No partas trabajo desde ellas: están atrasadas. |

Reglas para que nada quede perdido:

1. Toda rama nueva sale de `production` actualizado (`git fetch && git switch -c fix/algo origin/production`).
2. Nada se publica fuera del workflow. No hagas `wrangler deploy` desde tu PC: lo que subas así lo borra el próximo deploy, y si ese cambio vivía solo en una rama, se pierde. `deploy.yml` solo publica `production`, aunque lo lances a mano desde otra rama.
3. No uses `[skip ci]` en commits que van a `production`: también salta el deploy.
4. Si una rama ya no sirve, bórrala. Si sirve, abre su PR (puede quedar en borrador).
5. El workflow **Ramas sin publicar** (`.github/workflows/unpublished-branches.yml`) mantiene abierto un issue con las ramas que tienen cambios que no están en `production`. Revísalo antes de cada deploy grande.

El CI (`.github/workflows/ci.yml`) corre en pull requests y en push a `production` (y a las ramas históricas). Ignora PRs que solo tocan Markdown o `docs/**`.

La rama de documentación de este estándar es `docs/estandar`. No se mergea sola.

## Pull requests

1. Crea la rama desde `production` (en la API `yggdra_arq` sigue su propio flujo).
2. Un PR, un tema. Si tocas el producto y la documentación, que se note en el título.
3. Completa `.github/PULL_REQUEST_TEMPLATE.md`.
4. No subas secretos, `.env` con valores, ni dumps de base.
5. No cambies workflows de deploy, variables de producción ni secretos de Actions en un PR de documentación.

## Issues

- Bug o mejora de **este** cliente: ábrela en este repo, con las plantillas de `.github/ISSUE_TEMPLATE`.
- Bug o cambio de la **API Ginnung** (endpoints, permisos, contrato, datos de sucursal): ábrelo en [felipebarraza6/yggdra_infra](https://github.com/felipebarraza6/yggdra_infra/issues/new/choose) y pide la etiqueta `front:frig`.
- Si conoces la sucursal, escribe en el cuerpo `Sucursal: <id>`. Así el etiquetado automático de `yggdra_infra` puede mapearla (`docs/ISSUE_FRONT_LABELS.md` y `docs/BRANCH_FRONTS.yaml`).

## Estilo

Documentación en español de Chile, con tuteo o impersonal. Sin voseo.

Los nombres de variables de entorno se documentan solos. Los valores viven en el gestor de secretos o en un `.env` local que no se commitea.
