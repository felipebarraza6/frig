# Roles y permisos

Cada persona tiene un rol por sucursal. Lo que ve y puede hacer depende del rol en la **sucursal activa**, de los módulos encendidos y de que el plan esté al día.

La app oculta lo que no corresponde, pero quien decide es la API: si alguien llega a una pantalla sin permiso, la API rechaza la acción.

## Roles

| Rol | Para quién | Pantallas |
|-----|-----------|-----------|
| OWNER | Dueño del local | Todo lo de su sucursal, incluido Sucursales y la gestión del plan |
| ADMIN_LOCAL | Administrador del local | Opera y configura módulos, equipo y sucursales que tiene asignadas |
| MANAGER | Encargado | Opera y administra equipo, inventario, clientes y mesas. No ve Sucursales ni cierra caja |
| CAJERO | Caja | Punto de venta, Caja y Ventas |
| WAITER o MESERO | Garzón | Punto de venta, Mesas y la vista de salón |
| COCINERO o COOK | Cocina | Pantalla de cocina (KDS) y monitor |

Todos ven además Perfil, Ayuda y Soporte.

El superusuario de la plataforma ve todo en cualquier sucursal.

## Acciones que no dependen solo de la pantalla

| Acción | Quién |
|--------|-------|
| Abrir caja y registrar ingresos o retiros | Cualquier persona asignada a la sucursal |
| Cerrar o reabrir caja y anular movimientos | OWNER y ADMIN_LOCAL |
| Ver el histórico de cajas | OWNER, ADMIN_LOCAL y MANAGER. Un cajero con estación asignada ve solo la suya |
| Anular una venta | OWNER y ADMIN_LOCAL. El cajero solo anula las suyas |
| Ajustes de la estación del punto de venta (impresora, etc.) | OWNER y ADMIN_LOCAL |
| Usuarios, inventario, clientes (CRM) y mesas | OWNER, ADMIN_LOCAL y MANAGER |
| Ver sucursales | OWNER y ADMIN_LOCAL |
| Crear y editar sucursales | OWNER |
| Vista de organización | Quien es dueño de la organización |
| Cambiar de sucursal | Quien tiene más de una sucursal asignada |

## Módulos y plan

- Si un módulo está apagado en **Ajustes → Módulos**, sus pantallas desaparecen para todos, aunque el rol las permita.
- Sin plan activo, la app deja solo Perfil, Ayuda y Soporte, para que puedan regularizar.

## Dónde está en el código

- Hooks de permisos: `src/lib/store/session.ts` (`useCanManageUsers`, `useCanManageInventory`, `useCanManageCashMovements`, `canCancelOrder`, etc.).
- Rutas permitidas por rol de piso: `CASHIER_ALLOWED_PATHS`, `WAITER_ALLOWED_PATHS` y `COOK_ALLOWED_PATHS` en el mismo archivo.
- El menú lateral y la paleta de comandos filtran con esas reglas. Si agregas una pantalla, revisa que quede en el grupo y la lista correctos.

La guía corta para el equipo está en la app: **Ayuda → Roles y permisos**.
