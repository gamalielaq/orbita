# Visión y alcance — MVP 01

Aplicación de escritorio para desarrolladores que organizan herramientas en un espacio bidimensional. El usuario puede distribuir tareas de terminal en ventanas que permanecen donde las dejó y desplazarse entre ellas sin interrumpir el trabajo en curso. En el futuro, ese mismo espacio podrá alojar agentes, conversaciones, documentos o tareas.

## Recorrido mínimo

1. Abrir el workspace y crear cuatro ventanas de terminal.
2. Ejecutar trabajos independientes; mover y redimensionar las ventanas para organizarlas.
3. Hacer pan y zoom alrededor del cursor, alejarse de las ventanas y regresar sin perder sus sesiones activas.
4. Cerrar y volver a abrir la app: recuperar la cámara y la distribución. Las terminales restauradas muestran que no hay sesión activa y permiten iniciar una nueva explícitamente.
5. Repetir el recorrido en una instalación Windows x64 obtenida con el instalador del proyecto.

## Límites propuestos para el MVP

- Un workspace local por instalación de usuario y una ventana nativa de Electron. Las ventanas flotantes existen dentro del lienzo.
- Windows x64 es la plataforma de aceptación con instalador. macOS y Linux son objetivos de portabilidad; versión mínima, arquitecturas, pruebas e instaladores de esas plataformas quedan fuera del compromiso de esta entrega.
- Sin integración con agentes, sesiones remotas, sincronización, cuentas, plugins, colaboración ni restauración de procesos después del cierre. Los comandos que el usuario escriba en su shell siguen siendo responsabilidad de su entorno local.
- «Lienzo infinito» significa ausencia de bordes en el recorrido habitual. La implementación usará coordenadas finitas y un intervalo de zoom; no promete aritmética de precisión ilimitada.

La lista de [requisitos](../especificaciones/requisitos-mvp.md) detalla cómo se verificará el recorrido.
