# Atajos de teclado

> La paleta global con acciones y la guía que abre `?` llegan con el PR #177. Hasta que se publique, `⌘K` / `Ctrl+K` abre la búsqueda del menú lateral y `?` no hace nada.

En Mac usa **⌘** (Cmd). En Windows y Linux usa **Ctrl**. En la tabla, *Mod* es la que corresponda.

## En toda la app

| Atajo | Qué hace |
|-------|----------|
| Mod + K | Abre o cierra la paleta de comandos |
| ? | Abre la guía de atajos, si no estás escribiendo en un campo |
| Esc | Cierra la ventana, panel o menú abierto |
| Tab / Shift + Tab | Siguiente o anterior control |

## Paleta de comandos

La paleta busca pantallas y acciones con lo que escribes, sin importar tildes ni mayúsculas, y entiende sinónimos: "stock" encuentra Inventario y "cobrar" encuentra el Punto de venta. Solo muestra lo que tu rol y tus módulos permiten. Arriba aparecen las últimas que usaste en ese navegador.

Acciones disponibles: ver atajos, cambiar de sucursal (si tienes más de una) y cerrar sesión.

| Atajo | Qué hace |
|-------|----------|
| ↑ / ↓ | Moverse entre resultados |
| Enter | Abrir la pantalla o ejecutar la acción |
| Mod + 1 a 5 | Abrir directo uno de los primeros cinco resultados |

## Punto de venta

| Atajo | Qué hace |
|-------|----------|
| Enter | En el buscador del catálogo, agrega el producto encontrado |
| Mod + Enter | Guarda la nota de un ítem del carrito |
| F2 | Cobra la cuenta: abre la pantalla de cobro |
| / | Va al buscador del catálogo, si no estás escribiendo en un campo |

## Salón 3D (vista de salón del terminal)

| Atajo | Qué hace |
|-------|----------|
| G | Vista general |
| P | Vista a la altura de una persona |
| V | Alterna entre las dos vistas |
| Esc | Sale de pantalla completa o cancela la edición |

## Para desarrollo

La lista vive en `src/lib/keyboard.ts` (`KEYBOARD_SHORTCUTS`) y la guía de la app y esta página salen de ahí. Al agregar un atajo:

1. Implementa el atajo y no lo dispares mientras se escribe: usa `isTypingTarget(event.target)`.
2. No uses combinaciones que el navegador o el sistema ya ocupan (Mod+W, Mod+T, Mod+L, Mod+R…).
3. Agrégalo a `KEYBOARD_SHORTCUTS` con su grupo y alcance, y a esta página.
4. Si el atajo es de un botón, ponle `aria-keyshortcuts` (`shortcutAriaKeys` arma el texto).
5. Para que una pantalla aparezca bien en la paleta, agrega sinónimos en `ROUTE_KEYWORDS` (`src/components/command-palette/palette-items.ts`).
