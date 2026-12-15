# Requisitos verificables — MVP 01

## Funcionales

| ID | Requisito y verificación |
| --- | --- |
| RF-01 | Pan en dos ejes. Recorrer al menos 10 anchos de viewport en cada dirección a escala 1 y regresar sin toparse con un borde del lienzo. |
| RF-02 | Zoom centrado en el cursor dentro de un intervalo finito. Verificar con varios puntos y escalas que el ancla se mantenga a no más de 1 píxel CSS del cursor, incluso al alcanzar un extremo. |
| RF-03 | Crear ventanas flotantes; seleccionarlas y llevarlas al frente; moverlas y redimensionarlas respetando el mínimo. Repetir arrastre y resize con escala menor y mayor que 1. |
| RF-04 | Cuatro terminales locales reales simultáneas, con entrada, salida, resize y cierre. Demostrar cuatro shells independientes mediante PIDs y variables o directorios distintos; cerrar uno no interrumpe los demás. |
| RF-05 | Conservar sesión y salida durante pan, zoom y al quedar fuera del viewport. Iniciar una tarea inocua que emita marcas periódicas, alejarse y regresar; comprobar mismo PID y continuidad de la salida. |
| RF-06 | Restaurar cámara, posición, tamaño, tipo, apilamiento y configuración después de un cierre normal y reapertura. Los marcos de terminal inician sesiones nuevas, sin reanudar procesos ni repetir comandos. |
| RF-07 | Instalar en Windows x64 mediante `Setup.exe`, iniciar desde la instalación, comprobar el flujo con cuatro PTY y desinstalar sin procesos propios activos. Ejecutar la prueba en entorno limpio sin Node ni herramientas de desarrollo preinstalados. |

## No funcionales

| ID | Requisito y verificación |
| --- | --- |
| RNF-01 | Aislamiento y mínimo privilegio: comprobar que no hay primitivas de Node ni IPC genérico en el renderer, que el puente solo expone operaciones previstas y que Main rechaza frame, origen, sesión o payload no autorizados. La app no solicita elevación para instalar ni ejecutar el flujo normal. |
| RNF-02 | Interacción bajo carga: en un Windows x64 de referencia, registrar CPU, RAM, DPI, hardware y versión de la app; ejecutar cuatro terminales con salida concurrente controlada durante 60 s mientras se navega. Meta inicial para F08: p95 del intervalo entre frames ≤33 ms durante la interacción y latencia de eco de entrada p95 ≤200 ms. Publicar el comando o fixture local, tasa de salida y resultados; no considerar válida una prueba que descarte salida silenciosamente. |
| RNF-03 | Recursos acotados: documentar y comprobar límites por sesión de cola y scrollback. Tras 10 ciclos de abrir/cerrar cuatro terminales, verificar que no quedan sesiones registradas, listeners propios duplicados ni shells hijos de la prueba. |
| RNF-04 | Persistencia segura: ante JSON inválido, versión desconocida o escritura fallida, la app permanece utilizable y conserva el archivo original o la última copia válida. Verificar que el layout no contiene comandos, salida, variables de entorno ni identificadores de proceso. |
| RNF-05 | Mantenibilidad y portabilidad: `strict` para todos los builds, pruebas unitarias de la geometría sin Angular/Electron, renderer sin imports privilegiados y diferencias de plataforma confinadas a perfiles, PTY y distribución. Compilación reproducible a partir del lockfile con `npm ci`. |
| RNF-06 | Usabilidad básica: foco visible, controles principales alcanzables por teclado, sin capturar la escritura normal de una terminal; los errores al crear la sesión o guardar el layout se muestran sin incluir datos sensibles. |

Los umbrales de rendimiento y el equipo de referencia son una propuesta de Fase 00. F08 registra una línea base y cualquier cambio de umbral se acuerda y documenta antes de declarar cumplido el criterio.
