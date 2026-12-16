# Accesibilidad

Frig se usa con mouse, pantalla táctil y teclado, a veces en cajas con poca luz y apuro. Esta página dice qué está resuelto, qué revisar cuando cambias la interfaz y qué falta.

> Las mejoras de foco visible, salto al contenido y etiquetas automáticas en `Field` llegan con el PR #178. La paleta accesible llega con el PR #177.

## Qué está resuelto

- **Foco visible**: todo control enfocable con teclado muestra un contorno con el color `--color-ring` (`globals.css`, capa `base`).
- **Saltar al contenido**: el primer Tab muestra un enlace que lleva al contenido principal (`<main id="contenido-principal">`).
- **Movimiento reducido**: con *reducir movimiento* activo en el sistema, Framer Motion no anima (`MotionConfig reducedMotion="user"`) y las transiciones CSS se cortan, salvo los spinners de carga.
- **Formularios**: `Field` (`src/components/ui/field.tsx`) asocia la etiqueta con su control y agrega `aria-describedby` para la ayuda y el error, `aria-invalid` y `aria-required`.
- **Botones de solo ícono**: los de cerrar llevan `aria-label` y el ícono va con `aria-hidden`.
- **Paleta de comandos**: patrón combobox + listbox de WAI-ARIA, anuncia la cantidad de resultados, guarda el foco dentro mientras está abierta y lo devuelve al cerrar. Ver [ATAJOS.md](ATAJOS.md).
- **Ventanas**: `Modal` cierra con Esc y mantiene el foco dentro mientras está abierto.

## Checklist para cada cambio de interfaz

1. Usa elementos nativos: `<button>` para acciones, `<a href>` para navegar. Un `div` con `onClick` no llega por teclado.
2. Todo botón con solo ícono lleva `aria-label` en español, y el ícono `aria-hidden`.
3. Todo campo tiene etiqueta. Con `Field`, pon el control como único hijo. Si escribes `<label>` a mano, usa `htmlFor` e `id`.
4. No quites el contorno de foco (`outline-none`) sin poner otro (`focus-visible:ring-2 focus-visible:ring-ring`).
5. El texto debe tener contraste de al menos 4,5:1 (3:1 si es grande o un ícono). Ojo con `text-muted-foreground/60` y `/70`: no alcanzan en tema claro. Usa `text-muted-foreground` sin opacidad para texto que hay que leer.
6. Mensajes que cambian solos (guardado, error, cantidad de resultados) van en una región con `role="status"` o `aria-live="polite"`.
7. Una ventana nueva usa `Modal`, que ya maneja Esc y el foco. Si haces una propia, lleva el foco adentro al abrir y devuélvelo al cerrar.
8. Si agregas un atajo, sigue [ATAJOS.md](ATAJOS.md).
9. Prueba a mano: recorre la pantalla solo con Tab, Shift+Tab, Enter, espacio y Esc.

## Pendientes conocidos

| Tema | Detalle |
|------|---------|
| Color de marca | El naranjo por defecto (`#c67d52`) con texto blanco da 3,25:1, bajo el 4,5:1 para texto normal. Cada marca define su color, así que la solución es de diseño: oscurecer el tono o usar texto oscuro sobre él |
| Etiquetas sueltas | Quedan cerca de 110 `<label>` que no envuelven su campo ni usan `htmlFor`. Se arreglan pantalla por pantalla al tocarlas, o pasándolas a `Field` |
| Texto atenuado | Hay textos con `text-muted-foreground/60` o `/70` que no alcanzan contraste en tema claro |
| Salón 3D | La vista de salón no es navegable con lector de pantalla. La lista de mesas cubre la misma información |
| Gráficos de informes | Los gráficos no tienen alternativa en tabla para lector de pantalla |

No se ha probado de punta a punta con lector de pantalla (VoiceOver o NVDA) en una sesión real. Es la siguiente revisión que conviene hacer.
