# Demo: impresión directa Frig POS + QZ Tray

Esta demo muestra que Frig puede imprimir directo a la impresora térmica usando QZ Tray (sin cambiar la impresora predeterminada de Windows y sin afectar Fudo).

## 1) Requisitos
- Windows con la impresora térmica instalada (ej. `POS-80C`).
- QZ Tray instalado y abierto (ícono en bandeja).
- Navegador Chrome o Edge.

## 2) Instalar QZ Tray
1. Descarga QZ Tray: https://qz.io/download/
2. Instálalo con opciones por defecto.
3. Ábrelo y verifica que aparezca en la bandeja del sistema.

## 3) Probar impresión directa (prueba rápida)
1. Abre el archivo `Frig - Validar Impresion Termica QZ.html`.
2. Clic en **1) Conectar QZ** y acepta el permiso de QZ Tray.
3. Clic en **2) Ver impresoras** y confirma que aparece `POS-80C`.
4. Clic en **3) Imprimir prueba en POS-80C**.
5. Debe salir un ticket de prueba y cortar al final.

## 4) Probar en Frig
1. Abre Frig POS y realiza una venta normal.
2. Al confirmar el pago, en el modal post-venta verás **Impresión directa térmica**.
3. Escribe el nombre exacto de la impresora, por ejemplo `POS-80C`.
4. Clic en **Imprimir en térmica (QZ)**.
5. Opcional: marca **Imprimir automáticamente al abrir este modal** para que salga directo al cobrar.

## 5) Si falla
- **No conecta QZ**: verifica que QZ Tray esté abierto en la bandeja.
- **No encuentra impresora**: revisa el nombre exacto en Windows > Impresoras.
- **Corta mal**: ya está configurado con feed+corte ESC/POS; avisar para ajustar.
- **Fallback**: usa “Comprobantes digitales / fallback” para imprimir por diálogo del navegador o descargar PDF/TXT.

## Notas
- La impresión térmica va por QZ Tray desde el frontend; el backend sigue siendo la fuente de verdad de la venta.
- Los PDFs quedan como comprobantes digitales.
- No se cambia la impresora predeterminada de Windows.

