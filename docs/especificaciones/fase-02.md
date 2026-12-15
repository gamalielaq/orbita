# Fase 02 — Application Shell

## Entrega

| Zona | Responsabilidad actual |
| --- | --- |
| Title Bar | Identifica la aplicación en el renderer. Electron conserva el marco y los controles nativos de la ventana. |
| Workspace Tabs | Identifica el único espacio, **Principal**. La pestaña representa todo el espacio de trabajo y es informativa. |
| Activity Bar | Reserva una columna compacta para herramientas y muestra el contexto actual. No muestra botones de funcionalidades futuras. |
| Workspace Viewport | Componente standalone con estado vacío y fondo punteado; ocupa el área central, recorta visualmente su contenido y es accesible con Tab y foco visible. Es el punto de integración para los eventos y el contenido espacial de la Fase 03. |
| Status Bar | Muestra el espacio actual y la versión real obtenida por el puente existente; también informa si no se puede consultar. |

## Decisiones

- El shell usa CSS Grid de áreas nombradas y pistas flexibles con tamaño mínimo cero. Las barras conservan su dimensión y el viewport absorbe los cambios de tamaño sin provocar scroll del documento.
- Dos componentes standalone son suficientes: el shell compone las zonas informativas y el viewport define un límite separado para el futuro lienzo. Sin estado compartido adicional por ahora.
- Los parciales SCSS están junto a su código y se compilan desde una hoja externa para respetar la CSP. Los colores, espaciados, fuentes y dimensiones se declaran como variables CSS. Se reutilizó el soporte de Sass del builder existente, sin nuevas dependencias.
- Se retiró el `<base>` innecesario del documento para evitar una infracción de `base-uri 'none'` detectada por la prueba. Se conservó la política de Electron: mismo sandbox, aislamiento, protocolo, CSP e IPC.

## Archivos

Las rutas siguientes corresponden a esta fase. Consulta el [inventario actual](../arquitectura/estructura-del-proyecto.md) para las ubicaciones posteriores a la reorganización de F04.1.

- **Nuevos:** `src/renderer/app/shell/{application-shell.ts,application-shell.html,_shell.scss}` y `src/renderer/app/workspace-viewport/{workspace-viewport.ts,_workspace-viewport.scss}`.
- **Actualizados:** `src/renderer/main.ts`, `src/renderer/index.html`, `angular.json`, `tests/desktop-smoke.cts`. `src/renderer/styles.css` pasó a `src/renderer/styles.scss`.
- **Documentación:** este registro, `docs/especificaciones/roadmap.md`, `docs/README.md` y `README.md`.

## Verificación

En Windows 10 x64, con Electron 45.7.0:

- `npm.cmd run build` pasó antes y después de los cambios.
- `npm.cmd run test:desktop` pasó con la red desactivada en la sesión. Comprobó las cinco zonas, que el shell ocupa el área disponible sin scroll global y que el viewport permanece entre las barras en tamaño inicial, con un área de contenido de 420 × 280 y al maximizar. Tab enfocó el viewport con indicador visible. El renderer no registró errores de consola y se mantuvieron las pruebas de IPC, ausencia de acceso directo a Node/IPC y bloqueo de popups.

**Límites:** se verificó en Windows x64; no se comprobó macOS, Linux ni escalados de pantalla alternativos. El fondo es decorativo y no se mueve. Los gestos y el zoom se decidirán en la Fase 03 después de su aprobación.
