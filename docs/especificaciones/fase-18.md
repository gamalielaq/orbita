# Fase 18 — Configuración

## Preferencias disponibles

El icono de **Configuración** en la barra lateral abre las secciones Apariencia, Workspace, Terminal, Agentes y Acerca de. Los cambios de cada sección se aplican al guardar. Apariencia incluye una muestra del tema. Las secciones con preferencias propias se pueden restablecer individualmente con confirmación.

| Sección | Comportamiento |
| --- | --- |
| Apariencia | Tema oscuro, claro o del sistema. Se aplica al shell, los paneles, xterm y los controles nativos del título. |
| Workspace | Cuadrícula visible u oculta; ancho del panel para espacios nuevos; espacio de inicio para la próxima apertura. Si el elegido ya no existe, se abre el último espacio activo. |
| Terminal | Tamaño de texto de 10 a 24 px, historial de 500 a 10.000 líneas y perfil para espacios nuevos. El ajuste de tipografía redimensiona la cuadrícula de la PTY existente. Incluye el editor de perfiles y los atajos de portapapeles. |
| Agentes | Disponibilidad, ruta ejecutable, detección por PATH y agente/perfil preferidos. Reutiliza el catálogo del lanzador. |
| Acerca de | Versión de la aplicación, plataforma y referencia de documentación. |

El ancho y perfil predeterminados no sobrescriben los ajustes de workspaces existentes. El proyecto, el layout y los catálogos de perfiles y agentes conservan sus propios archivos. Quedan fuera la densidad, selección de familia tipográfica, activación de panel por hover y una opción de deshabilitar la restauración de layout.

## Persistencia y seguridad

`settings.json` usa esquema 1, defaults tipados, validación de rangos en Main/Core y escritura serializada con respaldo `.bak`. Un perfil antiguo sin este archivo arranca con los defaults sin migrar ni reescribir sus layouts. Si se recupera un respaldo, las preferencias se abren en solo lectura; una versión desconocida se conserva. Main comprueba ventana, documento y origen antes de leer o modificar preferencias. La CSP existente se conserva. Agentes y perfiles usan sus contratos concretos anteriores.

## Evidencia en Windows x64 de desarrollo

- `npm run build` y `npm run test:settings`: compilación de producción y 2/2 pruebas unitarias de límites, archivos ausentes, recuperación y versiones futuras.
- `npm run test:settings:desktop`: tema claro en panel flotante y anclado, modo sistema, cuadrícula, ajuste de tipografía con el mismo ID de terminal, persistencia tras reinicio, ancho/perfil en un workspace nuevo, espacio inicial preferido y reset de apariencia conservando las demás preferencias y espacios. Se probó rechazo por IPC de un tamaño inválido.
- `npm run test:desktop`, `npm run test:workspaces:desktop` y `npm run test:agents:desktop`: pasaron. El primer smoke detectó la inyección de estilos de un componente de configuración en el documento demo de CSP estricta; la solución fue montar ese componente solo donde se ofrece Configuración.
- La revisión visual manual y la validación del candidato empaquetado pertenecen a F19.
