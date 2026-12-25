# Agentes de IA en Órbita — auditoría y plan maestro

**Actualización del 23 de diciembre de 2026.** La arquitectura híbrida quedó aprobada: ACP como transporte compartido y adaptadores nativos cuando sean técnicamente mejores. El orden vigente es F1–F6 abajo. El trabajo A1–A7 y la auditoría inicial se conservan como antecedentes, no como instrucciones para ampliar el alcance actual.

## Uso anterior a la corrección F1–F2

1. En «Pregúntale a Órbita», abrir el selector y elegir «Añadir agente». Usar «Detectar y conectar» o seleccionar manualmente un binario local de confianza llamado `codex.exe` de la serie 0.166.x. Se requiere sesión local de ChatGPT identificable. Desvincular conserva la cuenta y el historial del proveedor.
2. Seleccionar un modelo real, escribir y enviar con el botón o Ctrl+Enter. El botón de conversaciones muestra los hilos del espacio. «Nueva» inicia otro hilo. «Ocultar» conserva la actividad. Para interrumpir un turno usar «Cancelar».
3. El modo ordinario es de texto. En espacios con proyecto, «Herramientas» solicita confirmación nativa para ese turno. El entorno de solo lectura admite lecturas locales. Una autorización de comando puede salir del aislamiento. Revisar el detalle antes de confirmar. Las solicitudes no compatibles se deniegan.
4. Cada conexión se comprueba al reabrir y antes de enviar. Un cambio de cuenta requiere desvincular y volver a conectar. Si cambia la raíz se bloquea la continuación hasta volver a la raíz anterior. Nunca se reproduce automáticamente un mensaje.

## Corrección prioritaria del descubrimiento y el selector (2026-12-23)

### Plan vigente y seguimiento

| Fase | Entrega y verificación antes de avanzar | Estado |
|---|---|---|
| F1 · Arquitectura base | Revisar cambios provisionales y contratos; separar descubrimiento, configuración, terminal y conversación sin perder datos ni procesos. | Verificada en perfil temporal; el usuario confirmó que el selector funciona en desarrollo |
| F2 · Codex automático | Detectar la instalación compatible, verificar cuenta, consultar modelos reales al seleccionar Codex y conversar con streaming, cancelación y errores, sin alta manual. Verificar en UI y con una prueba real autorizada. | Verificada en perfil temporal y respuesta real confirmada por el usuario |
| F3 · Cliente ACP | Implementar ACP v1 con negociación de capacidades, modelos cuando el agente los publique, sesiones, permisos, cancelación, límites y cierre. Probar contra un agente de prueba antes de usar proveedores reales. | Cliente Core verificado con agente de prueba; falta conectarlo al contrato conversacional en F4 |
| F4 · OpenCode | Detectar, aprovechar su configuración existente y demostrar catálogo, selección, conversación y streaming reales por ACP. | Parcial: selector y modelo verificados; respuesta real pendiente |
| F5 · Pi | Comparar RPC nativo con puente ACP en versión local, modelo, sesión, permisos y mantenimiento; elegir con evidencia y demostrar el flujo real. | Pendiente |
| F6 · Otros | Evaluar Gemini CLI y Claude Code según capacidades negociadas, versiones y autenticación permitida. | Pendiente |

**Aceptación transversal.** Agentes instalados compatibles aparecen sin registro manual; la izquierda muestra estado real y la derecha modelos del agente elegido obtenidos dinámicamente. Solo se habilita Enviar con conversación operativa. Cambiar de agente o modelo no mezcla hilos ni borra conversaciones. La detección no bloquea Angular; los agentes sin chat conservan el lanzador de terminales. No se introducen fixtures de modelos ni respuestas.

**Fuera del alcance vigente.** Agentes personalizados, transportes manuales, registro externo, instalación automática y configuración avanzada. «Añadir agente» permanece disponible como legado, sin desarrollo nuevo ni dependencia del flujo principal.

**Revisión F1 de cambios provisionales.** El primer intento puso descubrimiento y conexión automática dentro de `Chat`. Se retiró esa mezcla: el inventario ahora tiene contrato e IPC propios y no vincula cuentas al detectar. El detector aún enumera nombres conocidos y solo verifica la versión de Codex; la selección de una versión compatible para futuros adaptadores queda para sus fases. El índice y supervisor de conversación siguen centrados en Codex, y deberán identificar cada agente antes de F4.

**Avance F1.** El inventario quedó separado del supervisor `Chat` mediante `assistant:list-agents`, con contrato propio, validación en Angular y caché breve en Main. Incluye Gemini CLI. Una lectura local detectó Codex 0.166.0 y marcó OpenCode, Pi, Claude Code y Gemini CLI como instalados sin adaptador conversacional; esto no acredita autenticación. `npm.cmd run build:desktop` y `npm.cmd run build:renderer` finalizaron con salida 0; las 22 pruebas locales del asistente pasaron. `node scripts/run-assistant-ipc.cjs` no pudo iniciar Electron por la ACL de `node_modules/electron/dist` y salió 1 antes de cargar la app. Un permiso temporal de lectura para ALL APPLICATION PACKAGES no resolvió el bloqueo y se retiró. No se deshabilitó el sandbox, no se ejecutó inferencia y no se avanzó a F2.

**Reintento de verificación F1.** Se copió temporalmente el runtime de Electron a un perfil aislado y se concedió lectura a ALL APPLICATION PACKAGES solo en esa copia. `node scripts/run-assistant-ipc.cjs` volvió a salir 1 antes de cargar la aplicación, con el mismo error de ACL pese a que `icacls` mostraba el permiso. La copia temporal se eliminó. El origen de la denegación sigue sin identificarse; la prueba de escritorio y el paso a F2 permanecen pendientes.

**Verificación manual pendiente.** La captura del usuario mostró el control de selección comprimido hasta ocultar su etiqueta. Se fijó un ancho mínimo del botón y `npm.cmd run build:renderer` terminó con salida 0. El usuario confirmó que abrió la aplicación con `npm.cmd run dev`; una inspección posterior de ventanas encontró solo la instalación existente porque la instancia de desarrollo ya no estaba abierta en ese momento. La captura todavía no demuestra si la detección IPC funcionó. El usuario informa demora al pulsar «Terminal» para crear una terminal. La revisión estática no encontró un bucle en `openingRect`, `SpatialWorkspace.create` ni en la detección de agentes (480 ms en una lectura local), pero no determina dónde ocurre la demora. La prueba aislada de Electron continúa bloqueada por ACL; el reintento fuera del sandbox fue rechazado por revisión automática, por lo que no se ejecutó. No se manipularon las sesiones reales del usuario.

**Cierre de F1 en perfil temporal.** El usuario autorizó expresamente la ejecución aislada fuera del sandbox y `node scripts/run-assistant-ipc.cjs` pasó. El diagnóstico de escritorio detectó errores Angular `NG0600`: `ChatService.for()` escribía en una Signal desde un `computed`, interrumpiendo el renderizado y dejando «Terminal» deshabilitado. Se inicializó la Signal al crear `SpaceChat`, sin escritura posterior dentro del cálculo. `npm.cmd run build:renderer` pasó. `node scripts/diagnose-terminal-latency.cjs` creó tres terminales reales en un perfil temporal y cerró Órbita con salida 0; el selector mostró Codex, OpenCode, Pi, Claude Code y Gemini CLI sin alta manual y no se registraron errores Angular. Latencias observadas de marco: 1,58 s, 0,97 s y 0,05 s; de PTY: 1,60 s, 1,00 s y 1,35 s. Son mediciones de diagnóstico, no umbrales de aceptación. No se tocaron sesiones reales.

**Cierre de F2 en perfil temporal.** El selector activa Codex y consulta su catálogo mediante el adaptador App Server existente sin usar «Añadir agente». Al reiniciar con una conexión local previa, restaura modelos e historial. La actualización de modelos permanece dentro del selector; un fallo no limpia transcripciones en memoria. `npm.cmd run test:assistant` pasó 22/22 pruebas, incluidas cancelación, errores, cuenta ausente, versión incompatible y deltas previos al final. `node tests/assistant-models-desktop.cjs` pasó con 9 modelos reales, selección, borrador/foco y PTY conservados. Con `--real-chat` pasó un turno sin herramientas, comprobó eventos `lines` y `done` y recuperó el historial tras reiniciar. Se usaron perfiles temporales y un único mensaje de texto de prueba en cada ejecución real; no se instalaron agentes ni se tocó el perfil de Órbita del usuario.

**Corrección de continuación Codex (2026-12-24).** El usuario mostró que un hilo respondía al primer mensaje y fallaba en los siguientes. `node tests/codex-multiturn.cjs --real-chat` reprodujo el fallo en Core: el segundo `turn/start` recibía eventos del turno anterior antes de su respuesta y `runTurn` aceptaba el ID antiguo. Ahora retiene de forma acotada los eventos anteriores a la confirmación, los filtra por el ID devuelto por `turn/start` y solo aplica los del turno nuevo. Una prueba de contrato cubre la carrera con deltas y final previos al ACK. También se corrigió la señal `waiting` de Angular: una consulta de estado ya no borra la indicación de una conexión todavía en curso, y un resultado tardío solicita un estado actualizado. `npm.cmd run test:assistant` pasó 24/24; la prueba real de Core terminó con dos respuestas y streaming en el mismo hilo. `node tests/assistant-models-desktop.cjs --real-chat` terminó con salida 0: dos mensajes reales consecutivos desde la UI, historial tras reinicio, nueve modelos, PTY, borrador y foco. Los intentos fallidos previos no se borran; se usaron perfiles temporales y no se manipularon las sesiones del usuario.

**Cierre acotado de F3.** La [especificación ACP v1](https://agentclientprotocol.com/protocol/v1/overview) define inicialización, sesiones, actualizaciones progresivas y cancelación sobre JSON-RPC. El [transporte estándar](https://agentclientprotocol.com/protocol/v1/transports) usa mensajes UTF-8 separados por salto de línea en stdio. La consulta de modelos previa a crear sesión depende de la capacidad opcional [`sessionCapabilities.options`](https://agentclientprotocol.com/protocol/v1/session-config-options); no se muestra un catálogo si el agente no la ofrece. El cliente `src/core/agents/acp-client.cts` negocia la versión y capacidades, comprueba `auth/status` cuando se anuncia, consulta modelos, aplica el seleccionado al crear sesión y verifica el valor devuelto. Gestiona streaming, cancelación, permisos, límites de mensajes y cierre del proceso. `npm.cmd run build:desktop` y `node --test dist/desktop/tests/acp-client.test.cjs` finalizaron con salida 0; cuatro casos pasaron frente a `tests/fixtures/acp-agent.cjs` en directorios temporales. Los primeros dos casos de prueba fallaron por intentar eliminar una carpeta todavía ocupada por el agente de prueba; se corrigió el orden de cierre y se repitió la suite completa. No hubo inferencia ni integración real de OpenCode. ACP [no aísla el proceso del agente](https://agentclientprotocol.com/protocol/v1/security); antes de exponerlo en la UI, F4 debe validar el ejecutable, el enrutamiento por espacio y la autorización de acciones reales.

**Hallazgo previo a F4.** OpenCode 1.18.35 está instalado y `opencode acp` negoció ACP v1, sesiones y cierre. No anunció `sessionCapabilities.options` ni `auth.status`: con ese proceso no puede consultarse el catálogo antes de crear una sesión ni distinguir por `auth/status` una cuenta ausente. La [documentación oficial de OpenCode ACP](https://opencode.ai/docs/cli/acp/) ofrece los modelos en `configOptions` de `session/new` y permite cambiarlos con `session/set_config_option`. El comando local `opencode models` terminó con salida 0 y devolvió 98 identificadores en una carpeta temporal, sin crear una sesión ACP ni generar una respuesta. El usuario aprobó ese catálogo CLI como complemento de ACP, validando el modelo elegido contra la sesión antes de enviar. Ninguna credencial se modificó.

**Avance F4 y límite comprobado (2026-12-24).** El usuario aprobó usar `opencode models` para el selector y ACP para conversar. Core comprueba el ejecutable y la versión, valida la política temporal V1 `permission: { "*": "deny" }` antes de conectarse y vuelve a comprobar el modelo con `session/set_config_option` tras crear la sesión. La prueba local `opencode debug config` confirmó que esa política prevalece sobre un proyecto desechable con `allow`, sin cambiar la configuración del usuario. Los índices, preferencias, eventos y trabajos de Codex y OpenCode quedaron separados por agente. `npm.cmd run test:assistant` pasó 23/23, `node --test dist/desktop/tests/acp-client.test.cjs` 4/4 y `npm.cmd run build:renderer` terminó con salida 0. `node tests/opencode-selector-desktop.cjs` verificó 98 modelos reales, selección y catálogo Codex independiente en Electron; `node tests/assistant-models-desktop.cjs` verificó nueve modelos Codex, PTY, borrador y foco. Los perfiles de Órbita fueron temporales.

**Conversación OpenCode pendiente.** Un turno con `opencode/flint-v1.1-free` no terminó antes de 120 s; otro con `openai/gpt-5.4-mini` creó sesión, confirmó modelo y devolvió ACP `-32603` con `errorName: APIError` antes de producir texto. La cuenta de OpenCode no se puede certificar mediante `auth/status` en esta versión. No se simula una respuesta ni se marca F4 como validada. El selector indica que el catálogo está disponible y la cuenta no está verificada; el envío puede presentar el error real. No se avanzará a Pi hasta obtener una respuesta real y streaming de OpenCode. La causa del `APIError` del proveedor sigue sin confirmar; los ensayos se hicieron en carpetas temporales con herramientas denegadas y no cambiaron credenciales.

El alta manual ya no gobierna el catálogo del asistente. El lanzador de terminales reconoce instalaciones de Codex, OpenCode y Pi, pero su resultado solo acredita un ejecutable. El chat aún admite un único adaptador Codex y guarda una conexión global; el renderer presenta los agentes detectados y solo habilita modelos cuando el adaptador correspondiente los obtiene. La detección, la autenticación y la capacidad de conversar siguen siendo estados separados.

1. **Inventario común.** Main/Core detecta candidatos locales conocidos sin ejecutar wrappers, inspecciona versiones y selecciona una instalación compatible por adaptador, aunque otra aparezca primero en PATH. Cada entrada publica identidad del agente, estado (`disponible`, `requiere autenticación`, `versión incompatible`, `sin adaptador`, `no instalado`), capacidades y diagnóstico acotado. El trabajo inicial ocurre en segundo plano; al abrir el selector se actualiza con deduplicación, plazo y caché breve. No se envían mensajes ni se inician sesiones por descubrir.
2. **Codex extremo a extremo.** Reutilizar App Server, aislamiento MCP, catálogo, supervisor, IPC y chat existentes. El selector descubre Codex 0.166.x y consulta su cuenta y modelos sin alta manual. Seleccionar un modelo habilita el envío real y el streaming. Conservar la cuenta y los hilos bajo Codex; una cuenta distinta o instalación incompatible bloquea la continuación y muestra su estado. No inferir disponibilidad a partir de `codex.exe` solamente.
3. **Selector de dos columnas.** La izquierda muestra agentes detectados y su estado; la derecha consulta modelos reales únicamente si el adaptador lo permite. Una entrada sin adaptador informa esa limitación y no permite enviar. «Añadir agente» queda como vía complementaria para rutas especiales y agentes personalizados, fuera del recorrido principal. No usar fixtures de modelos.
4. **OpenCode y Pi.** Implementar adaptadores independientes, con descubrimiento y prueba de capacidades de la versión instalada. OpenCode ofrece host SDK con sesiones, catálogo y eventos; Pi ofrece SDK o RPC por stdio con `get_available_models`, `set_model`, `prompt`, eventos y cancelación. Resolver la autenticación mediante sus mecanismos propios, validar sus respuestas desde `unknown` y demostrar una conversación real antes de habilitar cada entrada.
5. **Claude Code y posteriores.** Detectar la instalación sin presentarla como chat operativo hasta verificar versión, catálogo y transporte. La documentación de Anthropic restringe el uso de login y cuota de claude.ai en productos de terceros sin aprobación previa; no reutilizar esa sesión por inferencia. Cualquier integración deberá respetar esa condición y obtener credenciales mediante el mecanismo autorizado. No pedir claves en el renderer ni guardar secretos en Órbita.

La infraestructura compartida cubre inventario, identidad, estados, enrutamiento, límites, cancelación y eventos. Cada adaptador es dueño de su protocolo, credenciales, modelos y semántica de conversación. La migración del índice local deberá identificar conexión y proveedor por agente antes de habilitar un segundo adaptador de chat. Validar por fase con fixtures, pruebas de IPC y un recorrido real autorizado; la detección y el catálogo no consumen inferencia.

Referencias de integración: [OpenCode SDK](https://opencode.ai/docs/build/sdk), [OpenCode API](https://opencode.ai/docs/build/api), [Pi RPC](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/rpc.md) y [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/quickstart).

## Arquitectura entregada

- `src/core/codex/chat.cts` supervisa trabajos por espacio e hilo. El contrato de `adapter.cts` admite proveedores sin catálogo. Codex encapsula diagnóstico, sesión y llamadas de `conversation.cts`. Solo se ofrece Codex en producción. Un proceso por operación reutiliza la cuenta y el hilo del proveedor, con un máximo de seis trabajos concurrentes y un turno por hilo. No hay conexión de red escuchando en Órbita.
- `chat-index.cts` administra `userData/assistant.sqlite`, esquema 1 con conexión global, huella de cuenta, ejecutable, preferencias de modelo, identificadores de hilos, raíz y título de fecha. El historial de mensajes reside en Codex. Se muestran como máximo los últimos 50 turnos y 100 entradas. Se rechazan esquemas incompatibles y se comprueba la versión de datos al escribir.
- `src/shared/chat-api.ts`, `src/preload/index.cts` y `src/main/chat-ipc.cts` acotan acciones, validan emisor, generación y pertenencia, y resuelven el proyecto desde el catálogo nativo. Sin proyecto se utiliza un directorio aislado por espacio. La baja elimina referencias locales sin borrar hilos del proveedor.
- `chat.service.ts` conserva estados por espacio y conversación. `assistant-composer` reutiliza la vista de selección y muestra texto escapado, encabezados, negrita y código copiable. Markdown es un subconjunto sin HTML activo. No se incorporaron componentes públicos ni cambios a Orbita UI.
- `item/commandExecution/requestApproval` y `item/fileChange/requestApproval` se correlacionan con el turno, con decisión puntual y plazo de 60 s. Para archivos se exige un solo cambio con ruta interna y diff acotado. Se rechazan red, ampliaciones de permisos, operaciones ambiguas y nuevas raíces. No se conceden autorizaciones persistentes.

## Auditoría inicial (antes de A1)

**Resultado principal.** El selector inferior consulta modelos reales de Codex. Enviar desde el compositor termina en un aviso local. La prueba separada de generación llegó a iniciar un turno y recibió un error de cuota. El objetivo inmediato es identificar la instalación compatible y certificar una respuesta en condiciones controladas antes de ofrecer chat operativo.

## Evidencia y alcance

| Fuente | Qué acredita | Límite |
|---|---|---|
| Ejecución de esta auditoría, Windows | Consultas de versión. El comando `codex.cmd` del PATH responde 0.163.0, la instalación npm de Roaming 0.166.0 y la aplicación local 0.179.0-alpha.5.1. | De esas versiones solo 0.166.0 entra en la política actual. |
| Comprobación real con Electron 45.7.0 | `node scripts/run-codex-probe.cjs --check-only` detectó 0.163.0, salida 1 con `UNSUPPORTED_VERSION` antes de iniciar protocolo. Al anteponer `%APPDATA%/npm` solo al PATH del proceso de prueba, detectó 0.166.0, confirmó política, cuenta ChatGPT y nueve modelos. Ambos hijos y Electron terminaron con salida 0, sin forzar y con directorio intacto. | El problema de precedencia se reprodujo. El segundo resultado es diagnóstico, sin generación ni cambio permanente del entorno. |
| Esquemas locales | `codex app-server generate-json-schema --out <temporal>` con y sin `--experimental` en 0.163.0 y 0.166.0. Ambas describen inicialización, configuración, cuenta, modelos, hilos, turnos, deltas y aprobaciones de comandos, archivos y permisos. | `environments` en inicio de hilo y turno requiere el esquema experimental. 0.166 añade `responsesapiClientMetadataPatch` al turno experimental. Igualdad de nombres no certifica compatibilidad. |
| Ejecución local con Node 24.18.0 | `node --test --test-reporter=spec dist/desktop/tests/assistant-model-catalog.test.cjs dist/desktop/tests/codex-app-server.test.cjs` pasó 17/17, salida 0. | Artefactos existentes, sin recompilar. Simuladores de protocolo y catálogo, sin inferencia ni sesión del usuario. |
| [Registro anterior de Codex](codex-app-server.md), Windows x64 y Electron 45.7.0 | 0.166.0, sesión ChatGPT reutilizada, nueve modelos, recorrido del selector, IPC y cierre con salida 0. Tres intentos de generación sin respuesta, último con `usageLimitExceeded`, cero deltas y salida 1 de Electron y del ejecutor. | No demuestra cuota disponible ahora. Cierre correcto del hijo y presencia de cuenta son independientes del éxito del turno. |
| [Validación anterior del lanzador](fase-17.md) | OpenCode, Codex y Pi en PTY de prueba. | No certifica inicio de sesión ni chat integrado. |
| Inspección del árbol de trabajo | Rutas, contratos, límites y efectos detallados abajo. | No se volvió a ejecutar la interfaz ni se envió un mensaje en esta auditoría. |

## Inventario funcional

«Implementada y validada» se restringe a la operación y entorno de la evidencia citada. Las rutas son relativas al repositorio. En las filas de Angular, `app/` abrevia `src/renderer/app/`.

| Capacidad | Estado | Evidencia y brecha |
|---|---|---|
| Lanzar agentes CLI en terminal | Implementada y validada | F17. `src/core/terminal/agent-launcher.cts`, `src/main/agent-ipc.cts`, `app/features/terminal/agent-launch-dialog.ts`. Reutilizable para detectar candidatos, no para interpretar una transcripción como chat. |
| Panel superior de agentes | Implementada, pendiente de validación | `app/features/terminal/agent-panel.ts` y `app/layout/application-shell/application-shell.html:19–20`. Lista sesiones CLI dedicadas del espacio. Una PTY viva no indica generación en curso. Pausa y permisos inactivos en `agent-panel.html`. |
| Preferencias CLI | Implementada, pendiente de validación | `src/shared/agent-api.ts:3–24` y `src/main/agent-ipc.cts:11–48` permiten consultar, elegir, recordar y restablecer ejecutables de OpenCode, Codex y Pi. Claude no está en esa lista. No guardan cuentas ni modelos. |
| Adjuntos y dictado del compositor | No implementada | Controles sin conexión en `app/features/assistant/assistant-composer.html:16–17`. Fuera del alcance del chat de texto. |
| Compositor por espacio y selector | Parcialmente implementada | `application-shell.html:49–58`, `app/features/assistant/assistant-composer.ts:67–121`. Popover, borrador, elección y Ctrl+Enter. El recorrido previo comprobó foco, Escape y conservación del borrador. Falta conectar el turno a la identidad del espacio. |
| Añadir agente y catálogo alternativo | Simulada | `assistant-composer.demo.ts:4–27` y `application-shell.ts:52–56,257–259`. Claude Code, Pi y OpenCode usan modelos fijos. La selección inicial es OpenCode/deepseek-r1. El alta añade nombre y modelo en memoria. |
| Registrar, comprobar de nuevo y quitar conexiones | No implementada | `assistant-composer.types.ts` describe datos de vista. Faltan identidad durable, estado y ciclo de vida de la conexión. |
| Instalación y compatibilidad | Parcialmente implementada | `src/core/codex/installation.cts:44–105`. Windows x64/ARM64, resolución nativa desde PATH/npm, versión y ayuda. Solo admite 0.166.x. Una instalación anterior encontrada primero puede ocultar otra compatible. ARM64 sin validación física acreditada. |
| Inicio de App Server y cuenta | Implementada y validada | Registro anterior. `src/core/codex/probe.cts:118–164`. Inicialización, comprobación de configuración, aislamiento MCP, `account/read` con `refreshToken:false`. Se proyecta presencia/tipo. Falta presentar estado de conexión en UI. |
| Catálogo Codex de extremo a extremo | Implementada y validada | `src/core/codex/model-catalog.cts` usa el diagnóstico sin turno en directorio temporal. `model/list` paginado. `app/features/assistant/codex-model-catalog.service.ts:5–33` maneja carga, vacío, error y actualización. Registro previo de nueve resultados, sin garantizar ese número. |
| Preferencias y selección efectiva de modelo | Parcialmente implementada | El servicio conserva id, nombre y descripción, descarta `model` e `isDefault`. Selección local sin preferencia persistente. Verificar el identificador aceptado al iniciar un turno. |
| IPC de catálogo | Implementada y validada | `src/shared/assistant-api.ts`, `src/preload/index.cts:82–83`, `src/main/assistant-ipc.cts:16–53`. Solo `listCodexModels()`, validación de origen, emisor, marco y generación, resultado acotado, deduplicación y cancelación por navegación. La caché de 30 s para éxito y 3 s para error también puede responder al refresco manual. |
| Transporte y cierre | Parcialmente implementada | `src/core/codex/stdio-client.cts` y `src/main/codex-probe.cts`. Proceso propio sin shell, stdio, límites y errores filtrados. Ciclos cortos comprobados. Falta supervisar conversaciones largas, caídas y reconexión. |
| Turno de diagnóstico | Parcialmente implementada | `probe.cts:166–284`, `scripts/run-codex-probe.cjs`. Hilo efímero, mensaje fijo, correlación y procesamiento de deltas con simulador. Generación real bloqueada en el registro anterior. |
| Enviar desde «Pregúntale a Órbita» | Simulada | `application-shell.ts:253` muestra aviso e ignora el contenido enviado. El puente de catálogo carece de envío y suscripción de chat. |
| Respuesta progresiva, cancelar desde UI, continuar, listar y recuperar | No implementada | El diagnóstico intenta interrumpir ante errores. No hay acciones de usuario, registro de hilos ni eventos de conversación en el renderer. |
| Contexto y persistencia de chat | No implementada | [Sesiones locales](../arquitectura/sesiones-locales.md) conserva espacios, marcos y PTY. No vincula conversaciones, ejecuciones o conexiones. El diagnóstico usa un directorio temporal. |
| Permisos y errores | Parcialmente implementada | Catálogo con códigos sanitizados. El diagnóstico restringe herramientas y deniega solicitudes. Faltan decisiones interactivas, alcance, caducidad, errores de turno y resultados seguros. |

## Arquitectura propuesta

1. **Core**. Reutilizar resolución, transporte y validación de Codex. Mantener el diagnóstico de mensaje fijo separado de la operación normal. Definiciones internas indican agente y capacidades. Un adaptador por protocolo declara qué puede hacer, implementa solo esas operaciones y traduce errores, solicitudes y eventos. Sin cargar plugins arbitrarios. El supervisor posee procesos, plazos y cierre.
2. **Identidad**. Una conexión tiene ID propio, tipo de agente, etiqueta y referencia no secreta a instalación. Cuenta y disponibilidad se consultan en vivo. Proveedor y modelo son opcionales y se identifican dentro de su conexión. Permitir varias conexiones en el contrato, inicialmente una local por instalación. Registrar una conexión requiere un adaptador ya implementado.
3. **Main, preload y shared**. Mantener el puente existente durante la transición. Añadir operaciones específicas tipadas y suscripciones con baja explícita. Main comprueba propietario, documento, espacio, conexión, conversación y turno antes de operar o emitir. Resolver directorios e instalaciones en procesos de confianza. Nunca exponer RPC libre, rutas arbitrarias, entorno, tokens o stderr bruto.
4. **Conversación y ejecución**. Conversación local vinculada a ID estable de workspace, conexión, referencia externa y directorio confirmado al crearla. Una ejecución por envío, con ID, estado, secuencia y eventos correlacionados. Un único final entre completada, cancelada o fallida, con estado incierto si se pierde el proceso antes de confirmarlo. No repetir automáticamente un envío incierto. Permitir simultaneidad entre espacios con límites explícitos y colas acotadas.
5. **Datos**. Propuesta de metadatos versionados en almacenamiento local separado del layout, con migraciones conservadoras. Guardar solo referencias, asociación y preferencias aprobadas. Mantener en memoria catálogo, cuenta, texto en curso, permisos y procesos. Para historial, privilegiar lectura del proveedor con consentimiento y filtrar por asociaciones locales. Explicar dónde persiste Codex sus hilos antes de habilitarlos. Sin copiar mensajes, archivos, secretos, comandos ni salida a SQLite o logs.
6. **Angular**. Signals por espacio y conversación en un servicio independiente del componente. El compositor y los paneles consumen estados comunes. Ocultar la vista conserva ejecución y borrador. Reutilizar Popover, ModalPanel, PanelHeader e IconButton de [Orbita UI](../arquitectura/orbita-ui.md). Comenzar con texto escapado y código literal. Evaluar Markdown sin HTML activo, enlaces validados y resultados acotados tras revisar seguridad. Toda lógica de agentes permanece en Órbita.

Referencia de protocolo: [guía oficial de App Server](https://learn.chatgpt.com/docs/app-server) y [contratos de la prueba local](codex-app-server.md#protocolo-y-compatibilidad). Antes de admitir otra versión, contrastar cada petición, evento y política con los esquemas de su propio ejecutable. Un método citado en el plan indica una operación prevista, no una función ya expuesta por Órbita.

## Secuencia de entrega

Las fases están aprobadas. Los criterios que siguen son los objetivos originales. Cada una debe dejar una demostración reproducible y conservar la anterior.

### A1 · Identificar y certificar Codex

- **Punto de partida y dependencia.** Transporte y catálogo disponibles. Requiere aprobación, instalación compatible y consentimiento específico para una inferencia que puede consumir cuota.
- **Objetivo, alcance y módulos.** En `src/core/codex/{installation,probe,stdio-client}.cts` y el runner actual, informar versión elegida y alternativas verificables sin cambiar PATH. Contrastar esquemas de esa versión, inicialización, cuenta y modelos. Conservar aislamiento y diagnóstico efímero.
- **Aceptación y pruebas.** Fixtures para PATH ambiguo, incompatibilidad, cuenta ausente, MCP, timeout y salida anómala. Primero comprobación sin generación. Después, turno fijo autorizado en directorio vacío, deltas previos al final consistentes con el mensaje final, final confirmado y salida 0 de hijo y Electron. Registrar por separado respuesta y streaming.
- **Riesgo.** Cuota o versión pueden bloquear la evidencia real. Mantener pendiente el criterio afectado sin cambiar cuenta, modelo ni permisos automáticamente.

### A2 · Gestionar conexiones

- **Punto de partida y dependencia.** Alta simulada. Depende de la detección A1 y de la política de almacenamiento acordada.
- **Objetivo, alcance y módulos.** En Core, `assistant-api.ts`, `assistant-ipc.cts`, preload y panel de alta, sustituir fixtures operativos por registro de adaptadores y conexiones. Detectar, mostrar versión, cuenta disponible o requerida, guardar, actualizar y desvincular. Eliminar la referencia local conserva la cuenta externa.
- **Aceptación y pruebas.** Reiniciar con la misma conexión, detectar sesión local sin pedir nuevo acceso, rechazar duplicados y entradas manipuladas. Probar instalación retirada, preferencias corruptas, cuenta caducada y baja durante actividad.
- **Riesgo.** Exposición de credenciales o de otra cuenta. Revalidar al reconectar y bloquear ante identidad ambigua.

### A3 · Seleccionar agente, proveedor y modelo

- **Punto de partida y dependencia.** Funciona el catálogo de Codex. Depende de A2.
- **Objetivo, alcance y módulos.** Adaptar `codex-model-catalog.service.ts`, compositor, shell y caché de Main a claves por conexión. Mantener el identificador de ejecución y el valor predeterminado. Recordar la preferencia aprobada. Permitir agentes sin listado y varios proveedores según capacidades. Excluir demos del flujo real.
- **Aceptación y pruebas.** Catálogo real, filtro, actualización explícita, carga, vacío y error. Probar respuestas tardías al cambiar conexión, paginación, modelo retirado y restauración tras reiniciar. El envío nunca usa una selección incompatible.
- **Riesgo.** Mezclar catálogos o cambiar de modelo silenciosamente. Invalidar caché por identidad y solicitar nueva elección cuando corresponda.

### A4 · Conversar y cancelar en un espacio

- **Punto de partida y dependencia.** Envío local simulado. Requiere A1 con evidencia real, A3 y política de contexto aprobada.
- **Objetivo, alcance y módulos.** Adaptador Codex, supervisor, IPC y estado Angular del chat. Resolver workspace y cwd sin exigir Git. Crear y continuar un hilo en memoria con `thread/start` y `turn/start`. Consumir `item/agentMessage/delta`, reconciliar mensaje final y `turn/completed`. Solicitar `turn/interrupt` y esperar final interrumpido. Herramientas deshabilitadas y solicitudes no soportadas rechazadas.
- **Aceptación y pruebas.** Desde la interfaz enviar texto autorizado, observar respuesta progresiva, continuar, cancelar y empezar otra conversación. Probar doble envío, deltas repetidos o tardíos, cambio de espacio, cierre de panel, errores de cuota y caída del hijo. El borrador se conserva ante rechazo.
- **Riesgo.** Fuga de contexto o ejecución huérfana. No usar el último espacio visible para enrutar eventos. Limitar salida y cancelar solo el turno indicado.

### A5 · Recuperar conversaciones y aislar espacios

- **Punto de partida y dependencia.** A4 conserva estado en memoria. La estrategia de persistencia está aprobada. Se aprobó advertir antes de cerrar con turnos activos.
- **Objetivo, alcance y módulos.** Core de persistencia, supervisor, `workspace-ipc.cts`, `WorkspaceCollectionService` y chat. Incorporar hilos durables donde estén autorizados, índice local y recuperación por `thread/read` y `thread/resume` según versión. Mostrar solo asociaciones propias. Gestionar cambio de raíz, baja y desconexión.
- **Aceptación y pruebas.** Dos espacios activos sin cruces, reinicio sin reproducir comandos, nueva conversación, listado y continuación explícita. Probar hilo ausente, cuenta distinta, directorio retirado, eliminación cancelada o confirmada, migración fallida y recuperación del proceso sin reenviar.
- **Riesgo.** Exponer historial ajeno o borrar información remota. Separar desvincular, eliminar localmente y borrar en proveedor. Bloquear la reanudación si el contexto cambió hasta obtener una decisión.

### A6 · Solicitudes de autorización y herramientas

- **Punto de partida y dependencia.** Denegación en diagnóstico. Depende de A4–A5 y de aprobación explícita de capacidades.
- **Objetivo, alcance y módulos.** En adaptador, Main, DTO y panel de chat, traducir solicitudes soportadas de lectura, escritura y comandos. Mostrar acción, destino, alcance y riesgo. Resolver una vez por ID y propietario. No ampliar sandbox ni habilitar herramientas por defecto.
- **Aceptación y pruebas.** Aceptar y rechazar solicitudes compatibles en proyecto temporal. Verificar caducidad, respuestas duplicadas, emisor ajeno, acción desconocida, desconexión, cancelación y resultados extensos o maliciosos. Sin autorización válida, denegar. Mostrar eventos y errores sin ejecutar HTML.
- **Riesgo.** Confundir aprobación puntual con permiso permanente. Mantener restricciones del proveedor y excluir aprobaciones generales.

### A7 · Cierre de la integración y extensibilidad

- **Punto de partida y dependencia.** Flujos parciales probados por separado. Depende de A1–A6.
- **Objetivo, alcance y módulos.** Consolidar pruebas de contrato en `tests/`, recorridos Electron y documentación técnica. Demostrar con un adaptador de prueba sin catálogo que la interfaz no depende de métodos Codex. No distribuirlo como conexión real.
- **Aceptación y pruebas.** Recorrido completo con perfil aislado, sesión local y cuota autorizada. Verificar foco, teclado, temas, tamaño compacto, recuperación, permisos, cancelación, presión de eventos y cierre sin procesos huérfanos. Repetir regresiones de PTY, workspaces, persistencia y UI, exigir salida 0, registrar versiones y límites. Documentar API genérica solo si hubo cambios reales en la biblioteca.
- **Riesgo.** Confundir simulación con soporte de producción. Exigir evidencia real para cada capacidad anunciada. Ninguna publicación ni instalación forma parte del cierre.

**Después de Codex.** Evaluar OpenCode y luego Claude Code por separado. Para cada uno revisar su protocolo oficial, disponibilidad local, autenticación, proveedores, historial, cancelación y permisos. Reutilizar la detección CLI cuando corresponda. Exigir contrato común y prueba real antes de habilitar la opción. Pi sigue como lanzador CLI hasta contar con una decisión independiente.

## Decisión aprobada sobre conexiones y espacios

Las conexiones locales de agentes se comparten en toda la aplicación. Cada espacio conserva de forma independiente el agente y modelo seleccionados, sus preferencias, conversaciones y ejecuciones. Cambiar de espacio no modifica el contexto de una conversación en curso. Al retirar una conexión, se deben invalidar sus referencias sin sustituirla automáticamente por otra.

## Decisión aprobada sobre persistencia

El historial nativo de cada proveedor será la fuente de los mensajes. Con consentimiento, Órbita mantendrá en SQLite un índice mínimo de conversaciones con identificadores, títulos, asociación al espacio y a la conexión, y metadatos necesarios para reanudar el hilo. No duplicará los mensajes en SQLite. Si el proveedor no permite recuperar un hilo, la interfaz indicará esa limitación.

## Decisión aprobada sobre espacios sin carpeta

Cada espacio sin carpeta permite conversar en un directorio vacío aislado, sin herramientas. Al asociar o cambiar la carpeta, los hilos anteriores conservan su contexto original. Un hilo nuevo utiliza la nueva raíz.

## Decisiones aprobadas sobre cierre y herramientas

| Decisión | Política | Consecuencia |
|---|---|---|
| Cierre y concurrencia | Un turno activo por conversación. Ocultar mantiene el turno. Al eliminar el espacio, pedir confirmación y esperar cancelación | Evita cierres silenciosos. Si el estado remoto es incierto se informa antes de continuar. |
| Herramientas | Lanzamiento inicial solo texto. Habilitación posterior por capacidad y autorización puntual | Reduce superficie de riesgo y difiere operaciones sobre proyectos hasta A6. |

## Registro vivo

| Fecha | Hito | Estado | Evidencia y siguiente paso |
|---|---|---|---|
| 2026-12-21 | Auditoría | Documentada | Código y evidencia anterior diferenciados de la ejecución local. Revisar decisiones y aprobar A1. |
| 2026-12-21 | Alcance de las conexiones | Aprobado | Conexiones globales y estado independiente por espacio. A1 sigue pendiente de aprobación. |
| 2026-12-21 | Persistencia de conversaciones | Aprobada | Historial nativo del proveedor e índice mínimo en SQLite para A5. |
| 2026-12-21 | Espacios sin carpeta | Aprobado | Chat aislado sin herramientas y conservación del contexto original de los hilos. |
| 2026-12-21 | A1 | Validada | Windows, Electron 45.7.0, Codex 0.166.0. `node scripts/run-codex-probe.cjs --check-only` y luego sin la opción terminaron con salida 0, nueve modelos y respuesta con nueve deltas. No se modificó el PATH global. |
| 2026-12-21 | A2–A3 | Validación parcial | `node tests/assistant-models-desktop.cjs` con perfil temporal. Inicialmente faltó esperar la conexión y el APPDATA aislado ocultó el npm compatible. Se ajustaron la espera y la detección entre las rutas npm. Salida 0 con selección, búsqueda, nueve modelos, foco y PTY. Selección manual de binario y cambio de cuenta no automatizados. |
| 2026-12-21 | A4–A5 | Validación parcial | `node tests/assistant-models-desktop.cjs --real-chat` terminó con salida 0. Un mensaje literal autorizado desde la interfaz, respuesta real, cierre y lectura al reiniciar. El modo real consume cuota y deja un hilo en el proveedor. La cancelación se probó mediante protocolo simulado. Queda comprobar interrupción y continuación con inferencia real. |
| 2026-12-21 | A6 | Validación con simuladores | `node scripts/run-assistant-ipc.cjs` en Electron salió 0. Adaptador de prueba, permisos puntuales, denegación de solicitud ajena y repetición. Las confirmaciones se inyectaron en el ensayo. No se ejecutaron comandos ni escrituras del proveedor sobre proyectos reales. Pendiente recorrido de herramientas reales en un proyecto desechable. |
| 2026-12-21 | A7 | Parcial | `npm run build` y `npm run test:assistant` con salida 0, 22 pruebas de Core, incluidos catálogo, IPC tipado, SQLite, permisos y proveedor sin catálogo. El primer recorrido de workspaces terminó con salida 0 pero avisos de canal ausente. Se registró el controlador en su entorno de prueba. |
| 2026-12-21 | Regresión final de workspaces | Validada | `npm.cmd run test:workspaces:desktop` terminó con salida 0 tras registrar el controlador del asistente en el entorno de prueba. Sin avisos de canal ausente. Se comprobaron migración, alternancia, PTY y cierre coordinado. |
| 2026-12-21 | Interrupción real adicional | Pendiente | Dos intentos con un perfil temporal y herramientas deshabilitadas. El primero canceló antes de iniciar el turno y devolvió «Solicitud cancelada». El segundo esperó texto y agotó 90 segundos sin recibir un evento concluyente. No se certifica `turn/interrupt` real. No se ejecutaron comandos ni se modificaron archivos del proyecto. |

**Límites de la entrega.** No se certifican todas las versiones del CLI ni plataformas distintas de Windows. Quedan por validar sesiones prolongadas, actividad simultánea real entre espacios y la interfaz del chat en tamaños compactos y ambos temas. OpenCode y Claude Code son fases posteriores. Sin empaquetado.

Al terminar cada fase, agregar una fila con fecha, estado, versiones, comandos, códigos de salida, capturas o informes sanitizados, incidencias y límites. Actualizar el inventario y conservar intentos fallidos. Si cambia un contrato, registrar versión y migración. Marcar como validado solo el alcance realmente comprobado.
