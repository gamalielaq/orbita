# Contrato de ejecución autónoma
Ejecutar todas las fases 12–19 en orden, en una sola tarea, sin solicitar aprobación rutinaria entre ellas. No confundir autonomía con ausencia de controles. Leer AGENTS.md, documentación, git status, scripts, versiones y código real. Preservar cambios concurrentes y no hacer reset, clean, stash, checkout destructivo ni sobrescribir trabajo ajeno. No crear commits ni modificar stage salvo autorización expresa.

## Preflight obligatorio
- Inventariar Angular/Electron, main/preload/core/shared/renderer, librería APF, shell, lienzo, PTY, persistencia, protocolos, build y pruebas. Confirmar rutas y versiones reales; el informe anterior indica Orbita UI 0.1.0, Angular 22 y 12 pruebas, no una garantía de estado actual.
- Identificar documentación existente y reconciliar este plan con ella. Registrar divergencias y decisiones. Verificar plantillas Stitch y tokens locales. No descargar fuentes ni dependencias innecesarias.
- Ejecutar baseline reproducible: build librería, renderer, desktop y pruebas relevantes. Registrar comandos, resultados, fallos e intermitencias; no declarar verde por reintentos selectivos.
- Si existe un bloqueo de seguridad, pérdida de datos, incompatibilidad crítica o regresión no aislable, detener la fase dependiente y reportar. Para decisiones reversibles, elegir la opción mínima coherente y documentarla. No pedir aprobación por nombres de archivos o detalles ordinarios.

## Bucle por fase
Leer especificación → contrastar código → actualizar estado a en implementación → implementar verticalmente → pruebas unitarias/integración/Electron pertinentes → revisar diff y dependencias → documentar evidencia → marcar completada solo si cumple aceptación. Continuar automáticamente. Si falta una herramienta externa, probar con fixtures y marcar la prueba real como pendiente, nunca simular éxito. No ocultar fallos preexistentes.

## Límites
No desarrollar Assistant, Connect, Project Intelligence, modelos API, orquestación, automatizaciones, editor o explorador general. No crear infraestructura especulativa. No ampliar Orbita UI salvo necesidad demostrada. No modificar configuración global de Git, shell o autenticación de agentes. No publicar ni firmar con credenciales no autorizadas. No reinstalar sobre la instalación del usuario sin permiso.

## Entrega
Roadmap y registro actualizados, resumen por fase, decisiones, archivos, pruebas exactas, fallos y limitaciones, instrucciones de uso y build, artefactos locales verificables y SHA256. Si el entorno impide empaquetar, entregar lo validado y explicar el bloqueo. No afirmar que todo se completó si alguna aceptación sigue pendiente.
