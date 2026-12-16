# Registro de decisiones técnicas iniciales

Base de diseño de Fase 00 y decisiones posteriores. Los estados distinguen el diseño que guía la propuesta de aquello que aún requiere validación o resolución.

| ID | Estado | Decisión y justificación | Consecuencia / revisión |
| --- | --- | --- | --- |
| ADR-001 | Base de diseño | Un paquete npm y cinco límites de código. Angular CLI compila la UI y TypeScript el código de escritorio. Evitar monorepo y herramientas de orquestación para un solo producto. | La separación depende de builds e imports explícitos; revisar solo si alguna capa necesita distribución o ciclo propio. |
| ADR-002 | Base de diseño | Una ventana Electron con preload aislado y UI empaquetada vía protocolo local. IPC estrecho y validado. Mantiene control del origen sin cargar `file://` ni abrir un servidor local para el producto. | Restringir las rutas del protocolo a recursos del build y verificar el puente con sandbox en F01. |
| ADR-003 | Base de diseño | Cámara matemática y ventanas DOM con transformación de vista. Evita reimplementar edición de texto, foco, selección y accesibilidad sobre Canvas 2D/WebGL. | Mantener contenido montado para el MVP; medir coste antes de añadir virtualización o renderizado alternativo. |
| ADR-004 | Base de diseño | Core posee las PTY, inicialmente dentro de Main, sin workers ni servicio externo. Las vistas solo controlan sesiones a través del puente. | Minimiza IPC y ciclo de vida; `node-pty` no es thread-safe. Evaluar un proceso dedicado solo si las mediciones o la necesidad de aislar fallos lo justifican. |
| ADR-005 | Base de diseño | Un JSON local versionado para el layout. No introducir base de datos ni persistencia de sesión para un solo documento espacial. | La validación, la escritura serializada y la recuperación se prueban en F07. Restauración de procesos tras reinicio queda fuera de alcance. |
| ADR-006 | Propuesta por validar | Forge + Squirrel.Windows como primera opción de instalador. Produce un `.exe` por usuario, integra reconstrucción de módulos nativos y evita mantener un script de instalador propio. | No incorporar Forge ni un maker en F00/F01. Validar integración con el build en el empaquetado de F05 y cerrar maker, firma y metadatos en F09. |
| ADR-007 | Propuesta por validar | Angular/CLI 22, TypeScript 6.0.x, Node 24 LTS y Electron estable soportado como base candidata. La matriz publicada encaja con el Node local. | F01 fija parches y lockfile tras confirmar requisitos; la aceptación de `node-pty` requiere pruebas bajo Electron en F05. |
| ADR-008 | Adoptada en F04.1 | Separar la raíz de composición `App`, el layout y la infraestructura de `workspace`. Reservar `features`, `core` y `shared` dentro de Angular para código con responsabilidad concreta. | `SpatialWorkspace` coordina el espacio; la futura UI de terminal pertenece a `features/terminal`. Los contratos IPC siguen en `src/shared/`. Los estilos de composición se compilan en la hoja externa para conservar CSP y proyección. |
| ADR-009 | Adoptada en F05 | Usar `node-pty` con ConPTY empaquetada en Windows. Enviar la salida en lotes confirmados por la vista y restringir las sesiones al documento de laboratorio. | No se necesitó reconstrucción en Windows x64 con Electron 45.7.0. La vista xterm.js y el Core de PTY son independientes del lienzo. |
| ADR-010 | Adoptada en F06 | `SpatialWorkspace` compone `TerminalView` por ID de ventana y captura el cwd al crearla; la vista administra su propia PTY. Main habilita el workspace y el laboratorio por URL exacta. | Zoom y visibilidad no desmontan la vista ni cambian los tamaños lógicos; la CSP permite solo las excepciones de estilo necesarias para xterm.js en los documentos autorizados. |
| ADR-011 | Adoptada en F07 | Guardar el layout versionado bajo `userData`, con una copia anterior y reemplazos por renombrado. Restaurar nuevas PTY con la configuración de arranque. | Una copia recuperada de un principal corrupto se abre sin escritura. Main solicita el último estado antes de cerrar y aplica un plazo de cuatro segundos. |
| ADR-012 | Adoptada en F08 | Negar permisos de Electron por defecto y admitir portapapeles de texto solo en la vista local autorizada. Acotar solicitudes pendientes de PTY y guardado. | Se conserva el puente mínimo. La política y la compatibilidad del binario nativo deben revalidarse al empaquetar. |

## Navegación de directorios — ADR-013

Implementada en [F08.1](../especificaciones/fase-08.1.md), con aceptación manual pendiente. Se conserva la integración PowerShell existente: OSC 9781 para ruta y anclaje visual con APIs públicas de xterm.js; buzón temporal por sesión para cambios literales confirmados en `PowerShell.OnIdle`, con PSReadLine vacío, época de prompt y vencimiento. No se inyectan comandos ni se usa el texto del prompt como autorización. El selector es un overlay dentro de la terminal y no redimensiona la PTY. Sus callbacks tipados permiten futura reutilización sin trasladarlo aún a `shared`. No cambian dependencias, canales IPC, versiones ni persistencia en esta continuación. El cwd visual no reemplaza la configuración inicial guardada. Consulte el documento de fase para compatibilidad, fallos intermitentes observados y pruebas pendientes.

## Decisiones pendientes

| Fase | Decisión pendiente | Evidencia necesaria |
| --- | --- | --- |
| 01 | Versión mínima de Windows aceptada, Windows x64 de referencia y parches exactos de herramientas. | Requisitos de Electron vigente, política de soporte del producto y acceso a un entorno Windows limpio. El host Windows 10 no define por sí solo el mínimo soportado. |
| 02–04 | Gestos definitivos, intervalo de zoom, tamaños mínimos y comportamiento del foco bajo teclado/trackpad. | Pruebas con ventanas neutras, DPI escalado y verificación de no interferencia con la terminal. |
| 05–06 | Perfil inicial de shell por SO, xterm.js y complemento de ajuste si aporta valor, límites de datos y estrategia nativa. | Probar PowerShell disponible en Windows como candidato; medir caudal y validar compatibilidad del módulo, resize, cierre y paquete local. |
| 07–08 | Límites del esquema, frecuencia de guardado y presupuesto de recursos. | Pruebas de escrituras fallidas, tamaño de layout y carga con cuatro sesiones. |
| 09 | Identidad pública, firma, distribución y manejo de SmartScreen. | Requisitos del canal elegido y resultados de instalación limpia. |
