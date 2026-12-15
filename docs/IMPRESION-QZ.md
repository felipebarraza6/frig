# Impresión térmica con QZ Tray

Frig imprime boletas y comandas en impresoras térmicas (ESC/POS) a través de **QZ Tray**, un programa que se instala en el PC de la caja y deja que el navegador hable con la impresora. Cada estación del punto de venta tiene su propia configuración.

## Para quien instala la caja

Se hace una vez por PC. Necesitas permiso de administrador en el equipo.

1. Instala QZ Tray desde [qz.io/download](https://qz.io/download/) y déjalo abierto (queda como ícono junto al reloj).
2. En Frig, entra al **Punto de venta**, abre la estación y pulsa **Ajustes** (arriba a la derecha). En la pestaña **Impresión**, abre **¿Primera vez en esta PC?** y pulsa **Descargar override.crt**.
3. Copia ese archivo, con el nombre exacto `override.crt`, en la carpeta de QZ Tray:
   - Windows: `C:\Program Files\QZ Tray\` (pedirá permiso de administrador).
   - Mac: `/Applications/QZ Tray.app/Contents/Resources/`
4. Cierra QZ Tray (clic derecho en el ícono → *Exit*) y vuelve a abrirlo.
5. Si antes bloqueaste Frig en QZ Tray: abre *Advanced → Site Manager* y borra la fila bloqueada de Frig.
6. En **Ajustes → Impresión**, activa la impresión térmica, elige la impresora y pulsa **Probar impresión**.

Con el certificado en su lugar, QZ Tray reconoce a Frig y no vuelve a pedir permiso. Si lo pide, revisa el nombre del archivo y la carpeta del paso 3.

### Opciones de la estación

| Opción | Qué hace |
|--------|----------|
| Impresora | Nombre de la impresora tal como la ve el equipo |
| Venta / Pedido | Formato del ticket de venta y de la comanda: Completa o Simple |
| Ancho | Papel de 80 mm o 58 mm |
| Caracteres por línea | Auto o un valor fijo (32, 42, 44, 48…). La POS-80C usa 48 |
| Imprimir automáticamente al cobrar | Imprime sin preguntar al terminar el cobro |
| Cerrar la ventana al imprimir | Cierra el resumen de la venta cuando sale el ticket |

Solo OWNER y ADMIN_LOCAL ven el botón **Ajustes** de la estación.

### Si no imprime

- **No conecta**: revisa que QZ Tray esté abierto en ese PC. Frig no puede iniciarlo.
- **Pide permiso cada vez**: falta `override.crt` en la carpeta correcta, o QZ Tray no se reinició después de copiarlo.
- **Frig aparece bloqueado**: bórralo en *Site Manager* (paso 5).
- **Sale texto cortado o desalineado**: ajusta *Caracteres por línea* al ancho de tu impresora.
- **No aparece la impresora**: instálala primero en el sistema operativo y pulsa **Reconectar**. Si sigue sin aparecer, escribe su nombre exacto.

## Para desarrollo

- Servicio: `src/lib/printing/qz-pos.ts` (conexión, firma, armado ESC/POS, corte).
- Configuración por estación: `src/components/pos/thermal-printer-settings.tsx`, guardada en la configuración del módulo POS de la estación.
- Seguridad: QZ Tray pide un certificado y la firma de cada mensaje. El front los pide a la API en `/printing/qz/certificate` y `/printing/qz/sign`. La llave privada vive solo en la API; nunca la pongas en el repo ni en el front.
- El certificado público vigente es propio de Frig y vale hasta 2036. Cuando se renueve, cada PC necesita el `override.crt` nuevo.
- Material histórico del piloto (validador HTML, demo, prototipo): `docs/qz-printing/`. No es la implementación vigente.
