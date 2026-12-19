# Sesiones locales y catálogo de workspaces

## Ciclo de vida

La identidad estable de un marco es el par de identificadores de workspace y ventana. El título usa el primer número libre de ese espacio, sin modificar otros marcos. Los agentes conservan su etiqueta. Seleccionar una tarjeta existente recupera el espacio. Crear otro espacio desde la misma carpeta genera una identidad nueva.

El shell mantiene montados los espacios visitados y oculta los inactivos. Antes, destruir una vista cerraba también su PTY. El cambio normal de tarjeta no implicaba necesariamente esa destrucción. Ahora `WorkspaceTerminals` mantiene una vista de aplicación por clave. `TerminalSlot` enlaza el host al marco y solo lo desacopla al desaparecer. La misma instancia de xterm conserva historial, selección, desplazamiento y divisor. Al volver se recupera el foco de la ventana seleccionada tras renderizar. El cierre explícito, la reparación de una configuración fallida y la eliminación confirmada liberan las vistas correspondientes.

Main sigue comprobando propiedad y unicidad de marco. Core mantiene los procesos y el cwd en memoria. El flujo de salida permanece suscrito en segundo plano, con confirmación por secuencia después de procesar la salida y pausa del productor por presión de cola. Continúan los límites de 16 sesiones simultáneas, historial configurable y cierre de protección ante desbordamiento de la cola de 512 Ki unidades de texto. Minimizar no cierra sesiones. Al salir se drenan las escrituras y ConPTY. Reiniciar crea procesos nuevos para perfiles integrados y requiere acción explícita para perfiles personalizados y agentes.

## Almacenamiento

Main serializa operaciones mediante el puente de catálogo existente. El renderer no recibe SQL, rutas de base ni conexiones. Core usa `node:sqlite` incluido en Node de Electron, sin addon adicional. `userData/orbita.sqlite` contiene una fila por workspace con ID, orden, selección y configuración JSON validada. Incluye cámara, geometría, foco, títulos, referencias a perfiles y proyectos, directorios y panel. Los registros de proyectos, perfiles y ajustes globales conservan su persistencia separada. No se guardan procesos, historial, conversaciones, variables ni credenciales.

Sin base, se consulta primero `workspaces.json` y luego el layout v1 con las reglas de recuperación existentes. La primera modificación real materializa el catálogo completo en una base temporal y comprueba nuevamente el origen. Se publica mediante enlace físico exclusivo en el mismo directorio (requiere soporte, por ejemplo NTFS). Los JSON permanecen intactos. Desde ese momento la base es la autoridad. Volver a una versión antigua leería datos anteriores.

El esquema usa `PRAGMA user_version` independiente del contrato IPC v2. La migración 0→1 crea tabla e índice dentro de una transacción. Para ampliar, añadir pasos secuenciales, validar cada versión, actualizar la versión dentro de la misma transacción y rechazar esquemas desconocidos. Los guardados comparan el catálogo leído bajo `BEGIN IMMEDIATE` con la última versión conocida. Un error revierte la operación. Ante corrupción o versión futura, conservar la base y detener las escrituras. Respaldar todo el directorio con Órbita cerrada antes de intervenir.

### Navegación del selector de espacios

La configuración JSON de cada entrada admite opcionalmente `navigation: { favorite: boolean, lastOpenedAt: number | null }`. Los catálogos anteriores sin ese objeto siguen siendo válidos; ausencia no se convierte en fecha histórica inventada. Se registra una fecha real al abrir el espacio de inicio, crear o seleccionar otro espacio, conservando `favorite`. El selector no permite marcar/desmarcar: esa gestión está en «Administrar espacios» y actualiza solo el favorito. Es metadato de navegación, no un identificador de sesión o proceso.

La extensión se guarda mediante los mismos canales y transacciones del catálogo, sin alterar tablas ni `user_version`. Core rechaza campos/tipos no admitidos y timestamps fuera de rango. Siguen vigentes los bloqueos de escritura por corrupción, versión futura, modo de solo lectura y cambios externos. No se promete compatibilidad inversa con validadores antiguos que rechacen el nuevo campo opcional.

El selector presenta Favoritos, los dos Recientes no favoritos y el resto A–Z sin duplicar tarjetas. «Activos» se deriva exclusivamente de las sesiones vivas en memoria. El marcado/desmarcado de favoritos y la eliminación se realizan únicamente en «Administrar espacios». La eliminación reutiliza la baja confirmada existente, conserva al menos un espacio y cierra solo las sesiones del eliminado. [Comportamiento y pendientes](../especificaciones/fase-15.md#administrador-de-espacios).

### Edición desde el administrador

El nombre guardado `layout.name` pasa a ser el nombre visible del espacio aunque tenga un proyecto asociado, por aprobación expresa. No se duplica un nombre en metadatos nuevos ni se cambian nombres/rutas del proyecto. Nombre y favorito se guardan mediante la cola existente, esperando el resultado del catálogo y conservando snapshots de terminales recibidos durante el IPC.

La opción de inicio reutiliza el único `Settings.workspace.startupId` existente. Guardado de catálogo y preferencias no es atómico: el administrador muestra fallos parciales y conserva la preferencia pendiente para reintentar. El borrador no guardado es local a la UI. Al eliminar el espacio de inicio se intenta limpiar su preferencia; si esa escritura falla se informa, y el catálogo ignora un startupId inexistente al abrirse. Icono y cambio de ruta permanecen pendientes y no añaden datos persistidos.

## Validación pendiente

Se prepararon regresiones de migración, reapertura, versión futura, concurrencia y reutilización de números. La prueba de escritorio también abarca dos espacios, salida prolongada en segundo plano, geometría y sesión original. Por solicitud expresa no se ejecutaron compilación, pruebas ni empaquetado. Pendiente comprobar en Windows las rutas de sesión, cierre individual, reinicio y consumo del módulo integrado desde el ejecutable empaquetado.

La ampliación de favoritos y última apertura también se entrega sin ejecutar pruebas, compilaciones ni validaciones automatizadas, conforme a la instrucción recibida para ese ajuste. Requiere comprobación posterior de persistencia, lectura de entradas antiguas y navegación de teclado.

La incorporación posterior del administrador mantiene esa restricción: sin compilación, pruebas, validaciones automatizadas ni empaquetado. Quedan pendientes los recorridos de borrador/guardado, resultado parcial de preferencias, baja confirmada y continuidad de sesiones.
