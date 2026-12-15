# [POS] Impresión directa térmica con QZ Tray por punto de venta (sin afectar Fudo)

## Resumen

Agregar impresión directa a impresora térmica desde el POS web (`frig.yggdra.cl` / frontend Frig) usando **QZ Tray + ESC/POS RAW**, configurable por **punto de venta/estación**. Los PDFs actuales quedan como **comprobantes digitales / fallback**, no como vía principal de impresión térmica.

Objetivo: que en cualquier PC el flujo sea simple: **instalar QZ Tray + abrirlo + seleccionar impresora en la config del punto de venta en Frig + cobrar**.

## Contexto / problema actual

- El POS puede generar/descargar PDFs/ticket simple, pero no hay impresión directa ESC/POS confiable a térmica.
- En una caja Windows convive con Fudo; **no se puede cambiar la impresora predeterminada de Windows** ni romper su configuración.
- Se validó localmente con impresora `POS-80C` (USB004) que QZ Tray + ESC/POS RAW funciona bien.
- Parámetros que funcionaron en la prueba real:
  - `encoding: "CP858"`
  - feed antes de corte: `\x1B\x64\x05`
  - corte parcial: `\x1D\x56\x42\x10`

## Decisiones de diseño

- **Backend = fuente de verdad** de la venta/orden/pagos/folio. No generar la impresión desde backend.
- **Frontend = agente de impresión local** mediante QZ Tray. QZ accede a USB local del navegador/PC.
- **ESC/POS RAW**, no PDF a térmica, para evitar problemas de escala, márgenes, corte y compatibilidad.
- **No usar impresora predeterminada de Windows**. Enviar por nombre de impresora configurado.
- **PDF actual se conserva** como comprobante digital, descarga, reimpresión y fallback.
- **Fallback**: si QZ no está disponible o falla, permitir impresión por diálogo del navegador / ticket simple actual.
- **Dos formatos de ticket**: la impresión térmica debe soportar al menos dos plantillas seleccionables.

## Formatos de ticket (requerido)

### 1) Boleta detallada / estilo Frig
Comprobante completo, con la mayor información útil disponible. Ideal para cliente/registro interno.

Contenido sugerido:
- Encabezado: nombre comercial/sucursal, RUT/razón social/dirección si están disponibles.
- Identificación: tipo documento (“Boleta/Ticket”), folio/order_number, fecha/hora, estación/caja, cajero/usuario.
- Contexto: tipo de orden (salón/delivery/retiro), cliente, mesa/dirección si aplica.
- Detalle: items, cantidades, modificadores, notas, precio unitario, subtotal por línea, descuentos.
- Totales: subtotal, descuento, delivery/recargos si aplican, total.
- Pago: medio(s) de pago, monto pagado, vuelto.
- Pie: mensaje/sponsor/leyenda, agradecimiento.

### 2) Comprobante compacto
Ticket operativo, corto y rápido de leer. Ideal para cocina/entrega rápida o cuando se quiere ahorrar papel.

Contenido sugerido:
- Comercio/sucursal corta.
- Orden/folio y fecha/hora.
- Items, cantidades, modificadores y notas.
- Total (opcional según caso; por defecto incluirlo).
- Pie corto.

### Configuración
- Permitir seleccionar formato por estación/POS: `detailed` o `compact`.
- Opcional útil: elegir formato por acción (ej. autoimprimir compacto, reimpresión detallada), pero no bloqueante para MVP.
- La plantilla debe construirse desde los mismos datos confirmados por backend.

## Alcance

### Frontend (Frig)

1. **Servicio de impresión QZ/ESC-POS**
   - Crear `src/lib/printing/qz-pos.ts` (o ruta equivalente).
   - Responsabilidades:
     - conectar/reusar conexión QZ (`qz.websocket.connect`).
     - configurar seguridad/certificado según estrategia elegida (ver "Seguridad QZ").
     - listar impresoras disponibles (opcional pero útil para UI).
     - construir ticket ESC/POS desde datos de orden.
     - soportar plantillas `detailed` y `compact`.
     - imprimir por nombre de impresora configurado.
   - Config por defecto probada:
     - printer default sugerido: `POS-80C` solo como placeholder editable.
     - encoding: `CP858`.
     - init: `\x1B\x40`.
     - corte: `\x1B\x64\x05` + `\x1D\x56\x42\x10`.

2. **Modelo de ticket**
   - Usar datos ya confirmados por backend: `Order` + items/carrito pagado.
   - Campos mínimos comunes: sucursal, nro orden/folio, fecha/hora, items, cantidades, modificadores/notas, total.
   - Campos detallados cuando existan: RUT/dirección sucursal, cajero, estación, cliente, tipo orden, mesa/dirección, descuentos, pagos, vuelto, sponsor.
   - Normalizar texto a caracteres compatibles con CP858; evitar caracteres que salgan mal.
   - Considerar ancho 80mm (32 chars aprox) y versión futura 58mm.

3. **Configuración por punto de venta/estación**
   - Agregar config de impresión térmica por estación POS, no solo localStorage global.
   - Campos sugeridos:
     - `thermal_print_enabled: boolean`
     - `thermal_printer_name: string`
     - `thermal_auto_print: boolean`
     - `thermal_template: "detailed" | "compact"`
     - `thermal_paper_width: "80" | "58"` (opcional, futuro)
   - Persistencia preferida: `configuration_data` del módulo POS/sucursal/estación, alineado con `usePosConfig`.
   - Fallback local: `localStorage` por dispositivo mientras no exista config backend, pero no como única fuente final.
   - UI: en configuración POS/estación (`PosConfigModal` o pantalla equivalente) exponer:
     - Habilitar impresión térmica
     - Nombre impresora QZ
     - Formato de ticket (Detallada / Compacta)
     - Autoimprimir al cobrar
     - Botón "Probar impresión"

4. **Integración en flujo de venta**
   - Punto principal: `PostSaleModal` tras venta confirmada.
   - Acciones:
     - Botón "Imprimir en térmica"
     - Selector rápido de formato o usar el formato configurado por estación
     - Autoimprimir si la estación lo tiene activo.
     - Estado loading/error/success.
   - No bloquear el cierre del modal si la impresión falla; mostrar error claro.
   - Mantener botones existentes: boleta PDF, ticket TXT, imprimir por diálogo.

5. **Reimpresión / puntos secundarios**
   - Evaluar agregar impresión térmica en:
     - listado de órdenes abiertas / historial POS donde hoy se descarga ticket PDF.
     - vista de detalle de orden si aplica.
   - Reimpresión debe usar datos del backend, no datos stale del carrito.
   - En reimpresión permitir elegir detallada o compacta.

6. **Dependencias**
   - Agregar `qz-tray` al frontend.
   - Revisar tipos TS; si hace falta, agregar `@types` o declaración mínima.
   - Asegurar import client-side only/dynamic donde corresponda.

### Arquitectura y seguridad QZ (requisito de integración)

Esto **sí forma parte de la arquitectura del frontend Frig**, con soporte de backend para producción.

#### Frontend (Frig)
- Cargar `qz-tray` **solo en cliente** (Next.js: import dinámico/guardas `window`, evitar SSR).
- Centralizar la inicialización en `src/lib/printing/qz-pos.ts` (o equivalente) y ejecutarla antes de conectar/imprimir.
- Configurar seguridad QZ:
  - `qz.security.setCertificatePromise(...)`: obtener certificado público desde backend.
  - `qz.security.setSignatureAlgorithm("SHA512")`.
  - `qz.security.setSignaturePromise(...)`: enviar el string `toSign` al backend y recibir firma base64.
- **Nunca** incluir la clave privada ni firmar en el navegador.

#### Backend (requerido para producción)
- Endpoint `GET /api/printing/qz/certificate` (o equivalente): devuelve `digital-certificate.txt` público.
- Endpoint `POST /api/printing/qz/sign`: recibe `request/toSign`, firma con clave privada usando SHA512 y devuelve firma base64.
- La clave privada debe vivir en secreto/env/secret manager; no en repo ni frontend.
- Proteger endpoints con autenticación/sesión del POS y controlar abuso/rate limit.

#### Modos de despliegue
- **MVP/demo/local**: puede usarse sin firma confiable; QZ mostrará prompt y el usuario debe aceptar “Remember this decision”. Solo para validación/instalación, no como estado final productivo.
- **Producción recomendada (QZ certificado emitido por QZ)**: certificado confiable para QZ Tray; normalmente no requiere `override.crt` por PC. Es la opción más simple para multi-PC.
- **Producción autogestionada**: usar cert propio/demo instalado como confianza; requiere distribuir `override.crt` a cada PC en `C:\Program Files\QZ Tray\override.crt` (Windows) y reiniciar QZ Tray. Reponer tras reinstalar/actualizar QZ Tray. Operativamente más costosa.

#### Criterio de salida a producción
- No cerrar la integración productiva con prompts QZ recurrentes. Debe quedar definido e implementado el esquema de certificado/firma.

### Backend / API (posible trabajo requerido)

Puede no requerir cambios si la orden ya trae todo lo necesario. Revisar:

1. **Datos de ticket**
   - Confirmar que la respuesta de orden/venta incluye:
     - items, cantidades, modificadores, notas
     - totales, descuentos, pagos, vuelto
     - folio/order_number
     - fecha
     - datos de sucursal/estación/cajero
     - cliente/dirección/tipo orden si aplica
   - Si falta algo, exponer endpoint o incluir campos en respuesta existente.

2. **Config por estación**
   - Si se quiere portable multi-PC real, persistir config de impresora en backend por estación.
   - Opciones:
     - extender `configuration_data` del módulo POS (`pos_stations` o similar).
     - o agregar campos dedicados a `CashRegisterStation`/estación POS.
   - Debe permitir distintas impresoras y formatos por estación/caja.

3. **Permisos/auditoría (opcional)**
   - No obligatorio para MVP.
   - Útil futuro: log de intento de impresión, usuario, estación, formato, resultado.

## Criterios de aceptación

- [ ] En una PC con QZ Tray instalado y abierto, el usuario puede seleccionar la impresora térmica por punto de venta en Frig.
- [ ] Se puede elegir formato de ticket: **boleta detallada** o **comprobante compacto**.
- [ ] Al confirmar una venta, el sistema puede imprimir ticket ESC/POS directo a la impresora configurada.
- [ ] La impresión no cambia la impresora predeterminada de Windows.
- [ ] Fudo u otras apps no se ven afectadas por el flujo.
- [ ] Si QZ Tray no está instalado/abierto o la impresora falla, el usuario ve error claro y puede usar fallback (PDF/ticket simple/diálogo).
- [ ] Los PDFs existentes siguen disponibles como comprobantes digitales.
- [ ] La config queda asociada al punto de venta/estación; otra PC puede tener otra impresora y formato.
- [ ] Ticket detallado incluye datos completos disponibles; ticket compacto es legible y corto.
- [ ] Corte y feed se ven correctamente en impresora 80mm validada.

## Plan de implementación sugerido

1. **MVP rápido**
   - Servicio QZ + ESC/POS.
   - Botón en `PostSaleModal`.
   - Dos plantillas: detallada y compacta.
   - Config local por dispositivo (localStorage).
   - Fallback existente.

2. **Versión sólida**
   - Config por estación persistida en backend.
   - UI en config POS.
   - Botón de prueba de impresión con selección de formato.
   - Reimpresión desde historial POS.

3. **Hardening**
   - Firma/certificado QZ para producción.
   - Observabilidad/errores.
   - Soporte 58mm/80mm.
   - Plantilla configurable por campos/branding.

## QA / casos de prueba

- PC con QZ Tray abierto e impresora `POS-80C` conectada: imprime OK.
- Formato detallado: incluye datos completos y corte correcto.
- Formato compacto: incluye datos mínimos y corte correcto.
- QZ cerrado: mensaje claro + fallback funcional.
- Nombre impresora incorrecto: error claro, no rompe venta.
- Autoimprimir activo: imprime tras venta confirmada una sola vez, con formato configurado.
- Autoimprimir inactivo: solo imprime con botón.
- Venta con modificadores/notas/descuentos/pagos: ticket detallado legible.
- Venta con muchos items: corte/feed correcto.
- Cambiar estación/caja: usa impresora y formato configurados de esa estación.
- Windows con Fudo y otra impresora predeterminada: predeterminada no cambia.

## Notas de implementación / riesgos

- **No imprimir PDF en térmica como default**: mala confiabilidad.
- **No depender de impresora predeterminada**: riesgo para Fudo.
- **QZ security prompts**: resolver para UX de producción.
- **Formato**: CP858 funcionó en prueba; confirmar con caracteres especiales reales.
- **Permisos navegador**: QZ requiere cliente local instalado; no es 100% web puro.
- **Datos faltantes**: si el modal no tiene todo el detalle, traer orden completa desde backend antes de imprimir.
- **Plantilla detallada**: debe degradar bien cuando falten campos (ocultar línea, no imprimir "null").

## Referencia de prueba local validada

- QZ Tray 2.3.0+1 instalado.
- Impresora validada: `POS-80C`, `USB004`.
- Prueba HTML local exitosa con ESC/POS RAW, CP858, feed `\x1B\x64\x05`, corte `\x1D\x56\x42\x10`.
- Archivos locales de referencia (no productivos):
  - `Frig - Validar Impresion Termica QZ.html`
  - servicio prototipo: `src/lib/printing/qz-pos.ts`
  - integración prototipo: `src/components/pos/post-sale-modal.tsx`


