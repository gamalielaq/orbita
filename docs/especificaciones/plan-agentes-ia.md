# Agentes de IA en Órbita — auditoría y plan maestro

**Corte del 21 de diciembre de 2026 · Propuesta para revisión.** Solo se ha realizado la auditoría. Las fases A1–A7 requieren aprobación antes de modificar el producto. Los identificadores A distinguen esta propuesta de las fases del [roadmap](roadmap.md).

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

Todas las fases siguientes están **pendientes de aprobación**. Cada una debe dejar una demostración reproducible y conservar la anterior.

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

- **Punto de partida y dependencia.** A4 conserva estado en memoria. La estrategia de persistencia está aprobada. Queda por definir la política de cierre.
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

## Decisiones pendientes de producto

| Decisión | Recomendación para aprobar | Consecuencia |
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

Al terminar cada fase, agregar una fila con fecha, estado, versiones, comandos, códigos de salida, capturas o informes sanitizados, incidencias y límites. Actualizar el inventario y conservar intentos fallidos. Si cambia un contrato, registrar versión y migración. Marcar como validado solo el alcance realmente comprobado.
