# Changelog — Orbita UI

Versionado independiente del ejecutable Órbita. Sin publicación externa.

## Sin publicar

- `ModalPanelDirective` sobre `<dialog>`: apertura/cierre nativos, descarte por Escape/exterior configurable, eventos, retorno de foco explícito y limpieza del propietario. Sin presentación impuesta ni cambios en paneles existentes.
- `PanelHeader` opcional sobre `<header>`: título/subtítulo, icono y acciones proyectados, cierre ocultable o sustituible por template, con una única intención de cierre. Tres tokens tipográficos neutros adicionales y documentación de composición libre.
- API pública verificada con TestBed, consumidor local APF y recorrido modal de creación de espacios en Electron.
- Popover conectado por servicio o directiva, resultados, foco y anidamiento. Nuevos peers Angular CDK y RxJS. [Uso y compatibilidad](docs/popover.md).

## 0.1.0 — 2026-12-16

- Primera base APF con builder oficial Angular 22 y API pública sin deep imports.
- ContextualPanel no modal: oculto/flotante/anclado, proyección estable, foco y resize horizontal con teclado/puntero.
- IconButton sobre botón nativo, con etiqueta accesible y contenido proyectado.
- Defaults neutros, tokens heredables global/contenedor/instancia y stylesheet neutro opt-in exportado.
- Estilos de componentes embebidos, CSS y documentación incluidos en el paquete local.
- Pruebas TestBed, consumidor de npm pack, Chromium/Electron y watch; primer consumidor Warm Graphite separado del paquete.

## Política

Registrar cambios de API, tokens, slots, foco y compatibilidad aquí y actualizar documentación/tests en el mismo cambio. Durante 0.x, cambios incompatibles requieren minor nueva y guía de migración; fixes compatibles usan patch. No asumir compatibilidad de otros majors de Angular sin validación. Antes de 1.0 definir estabilidad y política de publicación/licencia explícitamente.
