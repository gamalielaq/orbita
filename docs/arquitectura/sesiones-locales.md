# Sesiones locales y catálogo de workspaces

## Ciclo de vida

La identidad estable de un marco es el par de identificadores de workspace y ventana. El título usa el primer número libre de ese espacio, sin modificar otros marcos. Los agentes conservan su etiqueta. Seleccionar una tarjeta existente recupera el espacio. Crear otro espacio desde la misma carpeta genera una identidad nueva.

El shell mantiene montados los espacios visitados y oculta los inactivos. Antes, destruir una vista cerraba también su PTY. El cambio normal de tarjeta no implicaba necesariamente esa destrucción. Ahora `WorkspaceTerminals` mantiene una vista de aplicación por clave. `TerminalSlot` enlaza el host al marco y solo lo desacopla al desaparecer. La misma instancia de xterm conserva historial, selección, desplazamiento y divisor. Al volver se recupera el foco de la ventana seleccionada tras renderizar. El cierre explícito, la reparación de una configuración fallida y la eliminación confirmada liberan las vistas correspondientes.

Main sigue comprobando propiedad y unicidad de marco. Core mantiene los procesos y el cwd en memoria. El flujo de salida permanece suscrito en segundo plano, con confirmación por secuencia después de procesar la salida y pausa del productor por presión de cola. Continúan los límites de 16 sesiones simultáneas, historial configurable y cierre de protección ante desbordamiento de la cola de 512 Ki unidades de texto. Minimizar no cierra sesiones. Al salir se drenan las escrituras y ConPTY. Reiniciar crea procesos nuevos para perfiles integrados y requiere acción explícita para perfiles personalizados y agentes.

## Almacenamiento

Main serializa operaciones mediante el puente de catálogo existente. El renderer no recibe SQL, rutas de base ni conexiones. Core usa `node:sqlite` incluido en Node de Electron, sin addon adicional. `userData/orbita.sqlite` contiene una fila por workspace con ID, orden, selección y configuración JSON validada. Incluye cámara, geometría, foco, títulos, referencias a perfiles y proyectos, directorios y panel. Los registros de proyectos, perfiles y ajustes globales conservan su persistencia separada. No se guardan procesos, historial, conversaciones, variables ni credenciales.

Sin base, se consulta primero `workspaces.json` y luego el layout v1 con las reglas de recuperación existentes. La primera modificación real materializa el catálogo completo en una base temporal y comprueba nuevamente el origen. Se publica mediante enlace físico exclusivo en el mismo directorio (requiere soporte, por ejemplo NTFS). Los JSON permanecen intactos. Desde ese momento la base es la autoridad. Volver a una versión antigua leería datos anteriores.

El esquema usa `PRAGMA user_version` independiente del contrato IPC v2. La migración 0→1 crea tabla e índice dentro de una transacción. Para ampliar, añadir pasos secuenciales, validar cada versión, actualizar la versión dentro de la misma transacción y rechazar esquemas desconocidos. Los guardados comparan el catálogo leído bajo `BEGIN IMMEDIATE` con la última versión conocida. Un error revierte la operación. Ante corrupción o versión futura, conservar la base y detener las escrituras. Respaldar todo el directorio con Órbita cerrada antes de intervenir.

## Validación pendiente

Se prepararon regresiones de migración, reapertura, versión futura, concurrencia y reutilización de números. La prueba de escritorio también abarca dos espacios, salida prolongada en segundo plano, geometría y sesión original. Por solicitud expresa no se ejecutaron compilación, pruebas ni empaquetado. Pendiente comprobar en Windows las rutas de sesión, cierre individual, reinicio y consumo del módulo integrado desde el ejecutable empaquetado.
