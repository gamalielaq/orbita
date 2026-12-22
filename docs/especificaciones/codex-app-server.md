# Codex App Server — prueba inicial de integración

## Estado y alcance

Validación técnica autorizada el **2026-12-21**, desde Electron main en Windows x64. **Conexión local, handshake, autenticación existente, modelos y conversación efímera confirmados. Inferencia y streaming reales bloqueados por `usageLimitExceeded`.** No se declara completada la prueba extremo a extremo.

**Ampliación posterior autorizada:** el [selector ya consulta los modelos reales de Codex](#catálogo-real-de-codex-en-el-selector--ampliación-autorizada). Se limita a metadatos; el envío permanece simulado y no se reintentó inferencia durante esta ampliación.

La prueba se ejecuta explícitamente con:

```powershell
npm run test:codex  # fixtures locales; no requiere cuenta ni red
npm run codex:probe # Codex instalado + autenticación/configuración local + una solicitud real
npm run codex:probe -- --check-only # política, cuenta y modelos; sin crear thread ni enviar mensaje
```

Los comandos compilan Main/preload. `codex:probe` utiliza la dependencia Electron existente, crea su propio perfil temporal absoluto y un cwd vacío, y muestra un informe JSON proyectado en consola. No se arranca automáticamente al abrir Órbita. La prueba real puede consumir cuota de la cuenta/proveedor configurado. `--check-only` devuelve `status:checked` si pasan las comprobaciones previas; eso no equivale a `status:passed` de inferencia.

La prueba técnica original no implementó chat, historial, almacenamiento de conversaciones, nuevas cuentas, login, otros agentes ni coordinación. El compositor conservó entonces sus datos de demostración, sin añadir IPC/preload. La ampliación de catálogo descrita al final incorpora únicamente una capacidad específica de lectura de modelos.

## Análisis previo y arquitectura

Se consultaron índice, roadmap, decisiones, arquitectura inicial, estructura real, plan F13–19, F17 y especificación del compositor. Se inspeccionaron Main, permisos/orígenes, preload, lanzador CLI, resolución Windows/npm, procesos Git y composición Angular.

| Área actual | Resultado del análisis |
| --- | --- |
| Angular | Standalone y Signals; `App` compone `ApplicationShell`, que mantiene las instancias por espacio. La cámara, geometría y sesiones siguen en sus dominios. |
| Asistente | `AssistantComposer` recibe catálogo/selección y emite intenciones tipadas. `assistant-composer.demo.ts` contiene modelos simulados; Shell confirma envíos simulados. No hay transporte real que reutilizar. |
| IPC | Preload expone operaciones específicas en `window.desktop`. Main verifica ventana, frame, origen/URL, generación y propiedad según operación. Un JSON-RPC genérico en preload ampliaría innecesariamente el alcance. |
| Procesos | `SessionManager` posee PTY/ConPTY con drenaje coordinado. Git utiliza `execFile` con argv separado y límites. `resolveAgentInvocation` reconoce npm sin ejecutar wrappers. No existe un gestor general de agentes App Server. |
| Integración elegida | Adaptador específico y privado en `src/core/codex`, invocado dentro de una entrada de diagnóstico Electron main. Sin Angular/Electron en Core, sin framework de proveedores ni dependencias nuevas. |

El working tree ya contenía cambios de workspaces, preferencias, cierre y UI al comenzar. Se conservaron. `src/main/index.cts`, terminales, workspaces, contratos IPC, preload y renderer no fueron editados por esta integración.

### Archivos

| Archivo | Responsabilidad |
| --- | --- |
| `src/core/codex/installation.cts` | Detección Windows, resolución del payload nativo npm, versión y comprobación de App Server. |
| `src/core/codex/stdio-client.cts` | Proceso hijo directo, JSONL bidireccional, correlación RPC, notificaciones, límites, errores y cierre. |
| `src/core/codex/probe.cts` | Secuencia fija de autenticación/modelos/thread/turn, políticas restrictivas y proyección de resultados. |
| `src/main/codex-probe.cts` | Entrada Electron separada, perfil/cwd de prueba, plazo global, cancelación y salida después del drenaje del proceso propio. |
| `scripts/run-codex-probe.cjs` | Runner aislado, timeout externo, verificación del informe y del exit de Electron; limpieza o conservación explícita ante incertidumbre. |
| `tests/codex-app-server.test.cts`, `tests/fixtures/codex-app-server.cjs` | Pruebas de protocolo y lifecycle con procesos locales; sin conexión a proveedores. |
| `package.json` | Comandos `test:codex` y `codex:probe`. Se conserva el cambio local previo de `pack:ui`. |
| `.gitignore` | Excepción acotada para versionar este documento. |
| `README.md`, `docs/README.md`, roadmap y decisiones | Acceso al diagnóstico, alcance, resultado y bloqueo. |

No se cambian dependencias; el lockfile no requiere actualización por estos scripts.

## Protocolo y compatibilidad

Fuentes oficiales consultadas:

- [Implementación App Server](https://github.com/openai/codex/tree/main/codex-rs/app-server).
- [Documentación de App Server](https://developers.openai.com/codex/app-server).
- [Esquema de configuración de la versión local](https://github.com/openai/codex/blob/rust-v0.166.0/codex-rs/core/config.schema.json).
- Bindings generados por **la propia instalación 0.166.0** mediante `codex app-server generate-ts --experimental --out <directorio-temporal-absoluto>`. No se incorporan sus cientos de archivos al producto.

El protocolo usa mensajes JSON-RPC sin campo `jsonrpc`, delimitados por LF sobre stdin/stdout; no usa PTY ni `Content-Length`. El binario local anuncia `--listen stdio://` y se comprobó el handshake `initialize` → `initialized`.

La admisión inicial es deliberadamente **0.166.x**, con validación desde `unknown` de los campos consumidos y de las políticas efectivas. Una versión fuera de esa serie informa `UNSUPPORTED_VERSION`, sin iniciar inferencia. No se presume compatibilidad con todas las versiones de Codex. La documentación de `main` ya incluye campos distintos de los generados localmente; por eso no se copió su contrato sin contrastarlo.

### Detección Windows

- Reutiliza `resolveAgentInvocation('codex')` con entradas absolutas de PATH; añade `%APPDATA%\npm` como ubicación de respaldo.
- Admite `codex.exe` y layouts npm reconocidos. Para npm resuelve metadatos del paquete opcional Windows y su `vendor/<target>/bin/codex.exe`, con alternativa al layout vendor antiguo.
- Si el PATH de una aplicación GUI carece de Node, puede localizar el payload nativo en los paquetes npm de esas ubicaciones. No ejecuta `.cmd`, `.ps1`, su contenido ni la entrada JavaScript.
- Comprueba archivos canónicos locales, manifiestos acotados, arquitectura y versión. `--version` y `app-server --help` tienen timeout y salida acotada.
- Distingue ausencia de instalación, binario inaccesible/incompleto, App Server no disponible y versión no admitida. No instala ni actualiza Codex.

### Secuencia y restricciones

1. Inicia el binario nativo como hijo directo de main con pipes, `shell:false`, argv separado y sin ventana de consola.
2. Consulta `config/read {includeLayers:false}` por el protocolo oficial. Solo inspecciona flags de habilitación, nombres MCP y la ausencia del comando de notificación; no accede a campos de credenciales, headers, variables de entorno ni proveedor del objeto recibido. Si hay MCP habilitados, cierra y drena ese App Server, inicia uno nuevo con `-c mcp_servers.<nombre-validado>.enabled=false` por cada servidor y verifica de nuevo la política efectiva antes de crear threads. No imprime ni guarda nombres o configuración MCP. Este aislamiento temporal fue consultado y **autorizado expresamente** durante la tarea; no modifica el `config.toml` del usuario. Si no puede confirmar el aislamiento, falla antes del thread.
3. Hereda el entorno, home, proveedor y configuración de autenticación de Codex; Órbita no abre `auth.json`, copia credenciales, modifica configuración ni proporciona tokens. `account/read {refreshToken:false}` proyecta solo presencia y tipo de cuenta. No llama a login/logout.
4. Recorre `model/list` con cursores y límites; elige el modelo marcado `isDefault`, o el primero si no hay default. No contiene nombres de modelos predeterminados ni cambia de proveedor/cuenta. En `--check-only` termina aquí con salida 0 si los procesos cerraron limpiamente.
5. Crea `thread/start` con `ephemeral:true`, `approvalPolicy:"never"`, `sandbox:"read-only"`, sin entornos de ejecución seleccionados y con instrucciones de respuesta textual. Exige `thread.ephemeral:true`, `path:null`, sandbox `readOnly`, red de herramientas deshabilitada y política `never` en la respuesta antes de enviar texto.
6. Envía únicamente `Responde únicamente con: Conexión con Órbita establecida`. Correlaciona thread, turn e item en memoria; valida `item/agentMessage/delta`, mensaje final y `turn/completed`.
7. Deniega solicitudes de permisos/herramientas/auth del servidor. Si aparece un item de herramienta, falla e intenta `turn/interrupt`. Los permisos no se elevan ante errores.
8. Cierra stdin (EOF oficial), espera terminación y drenaje de pipes. Tras cinco segundos permite terminar exclusivamente el proceso nativo que creó, lo marca `forced` y considera fallida la prueba. `close` confirma que no quedan pipes pendientes; salida distinta de 0 o cierre incierto impiden éxito.

Los overrides solo afectan al proceso de prueba: historial CLI y notificador deshabilitados, herramientas shell/unified exec y snapshots desactivados, hooks/apps/plugins/JS REPL/agentes/memorias/búsqueda desactivados y MCP deshabilitados individualmente tras la inspección. Una tabla `mcp_servers={}` **no** vacía las entradas heredadas en 0.166.0; se verificó este comportamiento con un home artificial sin credenciales y se retiró esa suposición del código. Se conserva el proveedor configurado para comprobar el entorno real del usuario. La conexión de red necesaria al proveedor no es el acceso de red de herramientas del sandbox.

Límites: seis RPC pendientes, timeout de 15 s por solicitud, 90 s por turno, 150 s de plazo de main y 180 s del runner; 2 MiB por línea, 16 MiB de stdout total, 1 MiB de stderr descartado y respuesta de prueba acotada. El informe omite contenido de stderr, errores libres del proveedor, cuenta/email/plan, IDs runtime, prompts y respuesta libre. Expone únicamente códigos oficiales allowlisted y HTTP status válido cuando el protocolo lo proporciona. No guarda un transcript.

## Evidencia real — 2026-12-21

Windows x64; Node host **24.18.0**, npm **11.10.0**, Electron **45.7.0**, Node embebido **24.23.0**. npm host está por debajo del mínimo declarado 11.16.0; los comandos usados funcionaron sin instalar ni actualizar herramientas. No se generó instalador ni se probó Windows limpio, ARM64 o la aplicación empaquetada.

**Versión:** `codex-cli 0.166.0`.

**Entrada npm:**

```text
C:\Users\ACER\AppData\Roaming\npm\node_modules\@openai\codex\bin\codex.js
```

**Ejecutable efectivamente lanzado:**

```text
C:\Users\ACER\AppData\Roaming\npm\node_modules\@openai\codex\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe
```

| Comprobación real | Resultado |
| --- | --- |
| Detección / versión / ayuda App Server | Correctas. |
| Proceso desde Electron main / stdio / inicialización | Correctos, `initialized:true`. |
| Autenticación existente | `status:present`, `type:chatgpt`; sin nuevo login. La presencia no certifica cuota ni acceso operativo a inferencia. |
| Modelos visibles | 9 entradas; se seleccionó el default del catálogo, `gpt-6.3-astra`. |
| Thread | Creado; efímero y sin ruta de historial, políticas read-only/never confirmadas. |
| Mensaje / respuesta real | Se inició el turno; el servidor notificó **`usageLimitExceeded`**, `willRetry:false`. No hubo respuesta del modelo. |
| Streaming real | **Pendiente:** cero deltas debido al rechazo por cuota. El streaming con fixture local sí se validó; no equivale a generación real. |
| Solicitudes de permisos | Cero. |
| Directorio de trabajo | Permaneció vacío; `cwdUnchanged:true`. |
| Cierre App Server | `code:0`, `signal:null`, `forced:false`, `closed:true`. |
| Informe de la prueba | `status:failed`, fase `turn`, `failure.code:TURN_ERROR`, `upstreamError.code:usageLimitExceeded`. |
| Exit de Electron / runner, último intento de generación | 1 / 1, reflejando el fallo de inferencia aunque el hijo Codex cerrase correctamente. |
| Comprobación posterior sin generación | `status:checked`, política efectiva confirmada, **2 MCP** deshabilitados temporalmente, reinicialización correcta, sesión ChatGPT y los mismos 9 modelos. Ambos App Server y Electron salieron con 0; cwd vacío y sin terminación forzada. |

Modelos devueltos: `gpt-6.3-astra`, `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-luna`. Es el catálogo observado, no una garantía de cuota o disponibilidad efectiva para todas las cuentas.

Se hicieron inicialmente **dos intentos de generación real**: el primero confirmó la conexión y registró un error de turno sanitizado; el segundo, después de mejorar la proyección de diagnóstico, identificó el código oficial de cuota. Ambos cerraron Codex con salida 0, sin forzar ni crear archivos en el cwd. La revisión posterior descubrió que las tablas MCP vacías se fusionan: se comprobó con un home artificial y se hicieron dos comprobaciones locales `--check-only` que se detuvieron por MCP habilitados, sin consultar cuenta/modelos ni crear threads. Tras la autorización, la comprobación sin generación aisló los dos MCP y confirmó de nuevo cuenta/modelos con salida 0. No se cambió de modelo/cuenta para eludir el límite.

Al retomar el asistente por indicación del usuario se ejecutó un **tercer intento de generación**, ya con el aislamiento temporal definitivo. `npm run codex:probe` confirmó política efectiva, dos MCP deshabilitados, sesión ChatGPT, nueve modelos y thread efímero read-only/never. El resultado siguió siendo `usageLimitExceeded`, sin respuesta ni deltas. Los dos App Server cerraron con código 0, sin forzar; Electron/runner devolvieron 1 por el fallo de inferencia. El cwd permaneció vacío. No se avanzó a la integración visual del asistente.

## Verificaciones locales e incidencias

| Comando | Resultado |
| --- | --- |
| `npm run build:desktop`, baseline previo | Correcto. |
| `npm run test:codex`, primera ejecución | 7/8; una notificación de herramienta anterior al ACK del turno se presentaba como timeout. Corregido haciendo que el fallo de notificación interrumpa la espera del ACK. |
| `npm run test:codex`, tras la corrección | 8/8. Se añadió después un caso específico de cuota agotada. |
| `npm run build` | Correcto: librería, renderer con plantillas estrictas, Main y preload. |
| `npm run test:codex`, con aislamiento y comprobación sin generación | **11/11**. |
| `node --test dist/desktop/tests/codex-app-server.test.cjs dist/desktop/tests/agent-launcher.test.cjs dist/desktop/tests/terminal-profiles.test.cjs dist/desktop/tests/spatial.test.cjs` | **24/24**, incluidos 11 casos de Codex. Sin skips, cancelaciones ni fallos. |

Los fixtures cubren handshake, paginación/default, mensajes Unicode, notificaciones antes del ACK, respuesta/stream correlacionados, presencia/ausencia de autenticación, proveedor que no exige cuenta OpenAI, versión incompatible, políticas débiles, datos malformados, RPC fallido, cuota, turno/IDs incorrectos, herramienta/aprobación denegada, salida temprana, línea excesiva, EOF parcial, timeout, cancelación, cierre limpio/forzado, comprobación sin generación, aislamiento temporal MCP y rechazo si el servidor no lo aplica.

Se corrigió también que `app.quit()` dejaba exit 0 en la entrada de diagnóstico aunque `process.exitCode` fuese 1. Esta entrada ahora finaliza con el código explícito **después** de esperar la limpieza propia. No inicializa PTY/ConPTY, SQLite ni el cierre de la aplicación normal; no sustituye ni salta su cierre coordinado. El runner comprueba ambos códigos y conserva el perfil si el cierre queda incierto.

## Siguiente paso, sujeto a nueva ejecución explícita

1. Cuando la cuenta tenga cuota disponible, repetir `npm run codex:probe`. No es necesario cambiar credenciales ni incorporar formularios de login en Órbita.
2. Exigir `status:passed`, respuesta literal confirmada y exit 0 de Codex/Electron. Para certificar respuesta progresiva, comprobar varios deltas, `beforeCompletion:true` y `matchesFinal:true`.
3. Antes de admitir otra versión, contrastar sus bindings y repetir pruebas de errores/cierre/permisos. Antes de distribuir, probar el entorno PATH de un proceso GUI instalado y la limpieza en Windows limpio.
4. Solo después de validar inferencia y con un alcance aprobado nuevo, definir capacidades IPC de dominio para modelos/estado/envío/cancelación y suscripciones por propietario/generación. Mantener Codex en su adaptador y mapear datos al contrato de UI; incorporar otro agente únicamente cuando esté autorizado.

La cuota es un bloqueo externo, no se sustituye por fixtures ni se declara operativo el asistente real. Esta entrega no avanza automáticamente a otra fase.

## Catálogo real de Codex en el selector — ampliación autorizada

Por indicación «sí vamos con lo primero», se conectan **solo los modelos reales al selector existente**, sin integrar generación, chat, cuentas o un panel de estado independiente. Codex conserva la autenticación local. El último error de cuota de la prueba de inferencia es histórico: consultar modelos no certifica ni vuelve a medir la cuota.

### Uso

1. Iniciar el código actual con `npm run dev`, o `npm start` si ya está compilado.
2. Abrir la pill de agente/modelo del compositor «Pregúntale a Órbita».
3. Explorar **Codex** con hover, foco o clic. La primera acción consulta el catálogo; no se inicia Codex al arrancar la app, al escribir un borrador o al cambiar de espacio.
4. Buscar y elegir un modelo; el texto del borrador y el foco se conservan. **Actualizar** vuelve a consultar respetando la caché de Main.

Los modelos de Claude Code/OpenCode/Pi y las altas locales continúan como demostración, ahora identificada. Los antiguos modelos ficticios de Codex se retiraron; si falta Codex, autenticación o catálogo, se informa sin fallback ficticio y sin iniciar login.

### Contrato y ciclo de vida

- `src/shared/assistant-api.ts`: `AssistantApi.listCodexModels()` sin argumentos. Respuesta discriminada: metadatos `{id, model, name, description, isDefault}` o código/mensaje estático de error. Validación/proyección desde `unknown` en Main y en el adaptador Angular; sin paths, cuenta, email, tokens, stdout/stderr o errores libres.
- `src/core/codex/model-catalog.cts`: reutiliza el camino `checkOnly` del adaptador probado, con cwd temporal propio, política restrictiva, aislamiento MCP, `account/read` y `model/list`, y espera el cierre antes de devolver datos. No llama a `thread/start` ni `turn/start`. Elimina su cwd tras cierre confirmado y lo conserva si el cierre es incierto.
- `src/main/assistant-ipc.cts`: único canal `assistant:list-codex-models`. Valida ventana propietaria, frame principal, origen/URL exactos, cero argumentos y generación antes/después del trabajo. Un máximo de seis invocaciones esperan una sola consulta compartida; no crea seis procesos. La caché por documento dura 30 s para metadatos y 3 s para fallos. Navegación, caída o destrucción invalidan resultados y cancelan el trabajo.
- Main añade `assistant.shutdown()` al cierre coordinado existente, junto al drenaje de PTY/SQLite. Cancelación con plazo de 45 s y los límites del transporte previo; los procesos no dependen del montaje del selector o del espacio activo.
- Preload expone únicamente `desktop.assistant.listCodexModels`; no existe un puente genérico a JSON-RPC, archivos, ejecutables, herramientas o mensajes.
- `CodexModelCatalogService` usa Signals y carga bajo demanda, compartida en memoria. Un error elimina modelos anteriores y requiere Actualizar para reintentar; no hay polling. Destruir el consumidor descarta respuestas tardías.
- `AssistantComposer` conserva presentación, búsqueda, Popover, selección, texto y envío simulado; recibe estados/mensajes por datos y emite intenciones de consulta. No se modificó Orbita UI, CSP ni dependencias.

### Archivos de esta ampliación

Nuevos: `src/shared/assistant-api.ts`, `src/core/codex/model-catalog.cts`, `src/main/assistant-ipc.cts`, `src/renderer/app/features/assistant/codex-model-catalog.service.ts`, `tests/assistant-model-catalog.test.cts`, `tests/assistant-models-ipc.cts`, `tests/assistant-models-desktop.cjs`, `tests/fixtures/assistant-ipc-preload.cjs` y `scripts/run-assistant-ipc.cjs`.

Actualizados: proyección/descripciones de modelos en `core/codex/probe.cts`, contrato `desktop-api.ts`, preload, composición/cierre de `main/index.cts`, Shell y compositor/fixtures de asistente; fixture Codex, scripts de pruebas en `package.json` y documentación. Se preservaron cambios locales anteriores, incluido el drenaje de terminales y el icono azul; no se completó el empaquetado interrumpido ni se instaló nada.

### Comprobación — Windows x64, Electron 45.7.0

| Comando / recorrido | Resultado |
| --- | --- |
| `npm run build` | Librería, Angular/plantillas estrictas, Main y preload correctos. |
| `npm run test:assistant` | Core/protocolo local. Incluye catálogo sin threads, proyección de datos, errores y cancelación. |
| `node --test dist/desktop/tests/assistant-model-catalog.test.cjs dist/desktop/tests/codex-app-server.test.cjs dist/desktop/tests/agent-launcher.test.cjs dist/desktop/tests/spatial.test.cjs` | **28/28**, sin fallos ni skips; incluye 17 casos de catálogo/protocolo, catálogo vacío y cancelación durante una RPC con limpieza del cwd. |
| `node scripts/run-assistant-ipc.cjs` | IPC real en Electron: ventana y URL, argumentos extra, seis solicitudes/un solo trabajo, caché, errores sanitizados, cancelación al navegar y drenaje al cerrar. Exit 0. |
| `node tests/assistant-models-desktop.cjs` | Aplicación real con la instalación local: **9 modelos** en el selector, nombres/descripciones iguales al puente, búsqueda/selección, cierre por Escape, actualización, foco y nodo/borrador conservados. Envío simulado verificado; misma PTY, filas/columnas y cámara; cierre de la aplicación con **exit 0**. |

Se observó inicialmente una advertencia de Electron al leer `senderFrame` después de navegar; se corrigió capturándolo en la admisión y comprobando primero la generación. El recorrido IPC posterior terminó sin esa advertencia. Los datos y procesos de pruebas son propios y aislados; la prueba real de catálogo no envió prompts ni creó conversaciones en Codex.

Evidencia generada: `dist/assistant-models/ipc.json`, `desktop.json` y `codex-selector.png`. La captura muestra el selector original con las descripciones reales. No se certifican aquí DPI físicos, todos los estados negativos visuales o validación prolongada; los errores y cancelaciones sí se cubren en Core/IPC. Inferencia/streaming siguen pendientes de cuota y alcance posterior.
