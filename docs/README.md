# Workspace espacial — Documentación

Fundamentos, especificaciones y resultados del MVP 01 de Órbita. La [Fase 08](especificaciones/fase-08.md) documenta las correcciones, mediciones y validaciones pendientes; la [Fase 08.1](especificaciones/fase-08.1.md), la navegación visual de directorios y sus límites de validación.

Fase 12, proyectos locales: [uso/alcance](especificaciones/fase-12.md) · [arquitectura y componentes](arquitectura/proyectos-locales.md) · [validación y límites](validacion/fase-12/README.md).

Fase 15: [workspaces, migración y validación](especificaciones/fase-15.md) · [selector expandido y Favoritos/Recientes](especificaciones/fase-15.md#selector-expandido-favoritos-y-recientes) · [administrador de espacios, alcance y pendientes](especificaciones/fase-15.md#administrador-de-espacios).

Fase 16: [perfiles de terminal, uso y validación](especificaciones/fase-16.md).

Fase 17: [lanzador CLI y evidencia histórica](especificaciones/fase-17.md) · [panel superior de agentes, alcance y pendientes](especificaciones/fase-17.md#panel-superior-de-agentes).

[Plan maestro de agentes de IA](especificaciones/plan-agentes-ia.md) · Auditoría, decisiones abiertas, integración de Codex y criterios de aceptación por fase. Propuesta pendiente de aprobación.

Fase 18: [configuración, persistencia y validación](especificaciones/fase-18.md).

Asistente: [compositor flotante, selector de agentes/modelos y límites](especificaciones/compositor-asistente.md). Catálogo real de Codex; otros agentes y envío de demostración, sin historial. El recorrido de catálogo está verificado; se conservan los pendientes de aceptación visual completa.

Codex App Server: [prueba inicial desde Electron main](especificaciones/codex-app-server.md) · [catálogo real conectado al selector](especificaciones/codex-app-server.md#catálogo-real-de-codex-en-el-selector--ampliación-autorizada). Nueve modelos reales verificados en la UI; envío simulado. Inferencia y streaming reales siguen pendientes por `usageLimitExceeded` en la última prueba de generación.

Fase 19: **candidato local 0.2.0**, [build, prueba aislada y backup](especificaciones/fase-19.md) · [matriz de pruebas, fallos, artefactos y SHA-256](validacion/release-0.2.0/README.md). No instalado ni publicado.

Orbita UI: [arquitectura y procedimiento de incorporación](arquitectura/orbita-ui.md) · [librería y catálogo](../projects/orbita-ui/README.md) · [validación](validacion/orbita-ui/README.md).

Interfaz Floating: [análisis de las cuatro referencias, responsabilidades, decisiones visuales y validación](arquitectura/estructura-del-proyecto.md#adaptación-visual-floating-2026-12-18).

Instalación local Windows v0.1.0: [Fase 09 y comandos](especificaciones/fase-09.md) · [artefactos, pruebas y limitaciones](validacion/release-0.1.0/README.md).

Ajustes previos al empaquetado: [informe de terminales y limitaciones](especificaciones/ajustes-terminales-finales.md) · [capturas comparativas](validacion/terminal-usability/README.md).

Portapapeles de terminal: [incidencia, corrección y pruebas en Windows instalado](especificaciones/portapapeles-terminal.md).

Separador interno de terminal: [uso, conservación del prompt nativo y validación](especificaciones/ajustes-terminales-finales.md#6-separador-interno-de-terminal-2026-12-18).

| Sección | Documento |
| --- | --- |
| Producto | [Visión y alcance del MVP](producto/mvp-01.md) |
| Arquitectura | [Capas y límites](arquitectura/arquitectura-inicial.md) · [Estructura real y componentes](arquitectura/estructura-del-proyecto.md) · [Entorno, compatibilidad y riesgos](arquitectura/viabilidad.md) |
| Especificaciones | [Requisitos verificables](especificaciones/requisitos-mvp.md) · [Roadmap](especificaciones/roadmap.md) · [Fase 01](especificaciones/fase-01.md) · [Fase 02](especificaciones/fase-02.md) · [Fase 03](especificaciones/fase-03.md) · [Fase 04](especificaciones/fase-04.md) · [Fase 04.1](especificaciones/fase-04.1.md) · [Fase 05](especificaciones/fase-05.md) · [Fase 06](especificaciones/fase-06.md) |
| Decisiones técnicas | [Registro de decisiones iniciales](decisiones/decisiones-iniciales.md) |
| Reglas de trabajo | [AGENTS.md](../AGENTS.md) |

[Sesiones locales y catálogo SQLite](arquitectura/sesiones-locales.md)

[Git contextual por terminal y múltiples repositorios](arquitectura/git-contextual.md)
