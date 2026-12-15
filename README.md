# Workspace espacial

Órbita es una aplicación de escritorio para organizar herramientas de desarrollo en un lienzo navegable. La Fase 05 añade un motor de terminales reales con un laboratorio independiente.

## Ejecutar en Windows

Requiere Node.js 24 LTS (desde 24.15.0) y npm 11. Desde PowerShell:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Pulsa **+ Ventana** para crear una ventana de prueba. Arrastra su título para moverla o sus bordes para redimensionarla. Arrastra el fondo para desplazarte por el lienzo, usa la rueda sobre el fondo para hacer zoom y pulsa **Encuadrar** para recuperar todas las ventanas. Electron puede descargar su binario en la primera ejecución; una vez disponible, la interfaz compilada funciona sin servidor y sin conexión.

## Verificar

```powershell
npm.cmd run build
npm.cmd run test:spatial
npm.cmd run test:desktop
npm.cmd run test:terminal
npm.cmd run test:terminal:portable
```

Las pruebas verifican la cámara, la geometría de las ventanas, sus gestos y el contenido interactivo, además del arranque y el layout en Electron.

Para probar una terminal real, ejecuta `npm.cmd run start:terminal` después de compilar y pulsa **Abrir terminal**. Consulta la [guía de Fase 05](docs/especificaciones/fase-05.md) para los comandos de validación y el ciclo de vida.

- [Árbol de archivos y catálogo de componentes](docs/arquitectura/estructura-del-proyecto.md)
- [Consolidación de arquitectura — Fase 04.1](docs/especificaciones/fase-04.1.md)
- [Resultados y recorrido manual de Fase 04](docs/especificaciones/fase-04.md)
- [Resultados y recorrido manual de Fase 03](docs/especificaciones/fase-03.md)
- [Resultados de Fase 02](docs/especificaciones/fase-02.md)
- [Resultados de Fase 01](docs/especificaciones/fase-01.md)
- [Índice de la documentación](docs/README.md)
- [Roadmap del MVP](docs/especificaciones/roadmap.md)
