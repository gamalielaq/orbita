# Arquitectura inicial

## Responsabilidades y dependencias

| Capa | Responsabilidad | Puede depender de |
| --- | --- | --- |
| Renderer | Shell visual Angular, cámara, marcos, foco y emulador xterm.js | APIs web, Angular, contratos compartidos y adaptador del puente |
| Preload | Exponer funciones y suscripciones concretas mediante `contextBridge`; devolver funciones para cancelar suscripciones | Subconjunto de APIs de Electron disponible en sandbox y contratos compartidos |
| Main | Ciclo de vida, única ventana nativa, origen de la UI, handlers IPC y composición del Core | Electron, Core y contratos compartidos |
| Core | Crear, registrar y liberar PTY, seleccionar perfil local, mantener sesión y gestionar almacenamiento | Node.js, `node-pty` y contratos compartidos |
| Shared Contracts | DTO serializables, códigos de error y tipos del puente; validadores portables solo si se necesitan compartir | TypeScript y primitivas de JavaScript; no Angular, Electron ni Node.js |

Core empieza como módulo dentro del proceso principal, con una sola instancia gestora. No es un proceso aparte. Los identificadores de sesión se crean en Core y son distintos de los identificadores persistentes de ventana.

## Espacio y contenido

- La cámara transforma coordenadas de mundo a píxeles CSS: `pantalla = mundo × escala + traslación`, relativo al viewport. Para el zoom se calcula primero el punto de mundo bajo el cursor y se reajusta la traslación usando la nueva escala para que ese punto permanezca debajo del cursor.
- El motor espacial contiene las transformaciones y la cámara. El gestor de ventanas aplica posición, tamaño, foco y orden de apilamiento en coordenadas de mundo. `SpatialWorkspace` resuelve el componente de contenido según su tipo; las pruebas del gestor usan contenido neutro.
- Los gestos existentes se aplican al fondo del lienzo: arrastre, botón central o Espacio + arrastre para pan, y rueda para zoom. Los eventos del contenido se respetan para la futura integración de xterm.js.
- El zoom transforma la vista, sin recalcular filas y columnas de la PTY. Un cambio de tamaño real del marco sí ajusta la cuadrícula a las dimensiones de contenido sin escala. Validar esta distinción con distintos niveles de zoom y DPI.

## Límites de IPC y ciclo de vida

- API conceptual: crear sesión de un perfil permitido, enviar entrada a una sesión propia, ajustar filas/columnas, cerrar sesión, suscribirse a salida/fin, leer y guardar layout. Main verifica `webContents`, frame principal y origen previsto, propiedad de sesión y esquema/tamaño de los datos; no confía en los tipos del renderer. El renderer no elige ejecutables, argumentos arbitrarios, entornos ni rutas de guardado mediante IPC.
- xterm.js gestiona la vista y `node-pty` el proceso interactivo. Una PTY por sesión; eventos etiquetados y enviados solo al renderer propietario. Pan, zoom y salir del viewport conservan la vista montada en el MVP y nunca alteran la vida de la sesión. Cerrar una terminal solicita terminar su PTY; la salida del shell libera recursos y deja un estado visible. Al destruir el renderer propietario o salir de la app, Main/Core limpia sus sesiones. No se promete recuperar el estado tras un fallo de renderer ni controlar procesos que el usuario desacople deliberadamente.
- Tratar texto, títulos y enlaces del terminal como datos no confiables. No abrir enlaces automáticamente ni volcar contenido al registro. Usar IPC local, colas acotadas y control de flujo medido; el sandbox aísla el renderer, pero no restringe las capacidades de un shell que el usuario controla deliberadamente.
- Persistencia: un JSON versionado en `app.getPath('userData')`, ruta que Main entrega a Core. Guarda cámara y marcos (ID, tipo, rectángulo, orden), sin información de sesiones. Validar tanto en lectura como en escritura; serializar escrituras con temporal en el mismo directorio y reemplazo, sin truncar la última copia válida ante error. Probar semántica de reemplazo en Windows. Un layout ausente o inválido abre un workspace utilizable; preservar un archivo inválido o de versión futura antes de permitir sobrescribirlo. Propuesta de instancia única para evitar escritores concurrentes.

## Organización del renderer desde la Fase 04.1

| Ubicación bajo `src/renderer/app` | Responsabilidad |
| --- | --- |
| `app.ts`, `app.html`, `app.scss`, `app.config.ts` | `App` es la raíz de composición. Aloja el layout y define junto a `app.config.ts` el punto de inicialización de Angular. |
| `layout/application-shell/` | `ApplicationShell` reúne las barras y monta el área de trabajo. |
| `workspace/` | `SpatialWorkspace` coordina el espacio. `viewport/`, `spatial/` y `windows/` contienen la infraestructura espacial. |
| `features/` | Dominio futuro para funcionalidades del producto. La interfaz de terminal se ubicará en `features/terminal/` cuando corresponda. |
| `core/` | Dominio futuro para servicios transversales del renderer Angular. No es la futura capa de ejecución de procesos del sistema operativo. |
| `shared/` | Dominio futuro para piezas reutilizables por varios dominios de Angular. Los contratos entre procesos siguen en `src/shared/`. |

Crear carpetas cuando haya código con esa responsabilidad. Mantener `src/main/` y `src/preload/` fuera del renderer y los builds separados por entorno. Consulta el [inventario real](estructura-del-proyecto.md) para ver el árbol completo y los componentes actuales.
