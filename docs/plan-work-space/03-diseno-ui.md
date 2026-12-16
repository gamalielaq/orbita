# Arquitectura visual y Orbita UI
Referencias Stitch: Default Workspace, Floating Project Navigation, Pinned Project & Git Worktree, Workspace Switcher & Create, Add & Create Project, Application Settings (Light Theme), User Profile Popover, Distraction-Free Focus Mode y First-Time Experience. Usar archivos existentes en repo; si faltan, registrar ausencia y conservar diseño actual, no inventar fidelidad. Las referencias HTML son visuales, no arquitectura ejecutable.

## Principios
Lienzo protagonista, rail compacto (~44 px), topbar (~40 px), herramientas contextuales, panel flotante (~320 px referencia) sin comprimir lienzo y anclado que reserva espacio, redimensionable. Dimensiones orientativas de Stitch, adaptar DPI y ventana pequeña. No convertir lienzo en cuadrícula fija. Mantener navegación por directorios sobre prompt real, no moverla a cabecera. Tema Warm Graphite existente, light si tokens disponibles; fuentes locales, sin CDN. No copiar controles macOS a Windows.

## Paneles
Reusar ContextualPanel e IconButton desde API pública. Hidden/floating/docked controlados por shell; hover con demora y salida tolerante si está soportado, click y teclado equivalentes, pin/unpin, Escape contextual, foco visible, no focus trap en no modal. No desmontar contenido ni PTY. Overlay fuera de clipping/transform del lienzo; mantener herencia de tema. Panel anclado reduce viewport, no altera geometría mundial ni cámara por defecto. Resize con puntero y teclado, límites según espacio disponible.

## Librería
Orbita UI independiente de Electron, Git, Tailwind, Material Symbols y negocio. Tema neutro y tokens --oui-*; mapear a --orbita-* en consumidor. CSS variables global/contenedor/instancia; inputs para comportamiento, outputs tipados, proyección para contenido. No ::ng-deep ni resets globales invasivos. Nuevos componentes solo ante necesidad real: diálogo para registro si nativo no basta, selector o botón si repetición justifica. Evaluar CDK si aporta valor; no instalar Material/PrimeNG por defecto. Documentar API, tokens, accesibilidad, tests y changelog; versionar librería independientemente si cambia API. Mantener build APF y watch vigentes.

## Pantallas
Proyectos: panel con búsqueda, lista, selección, estado de ruta, añadir y menú contextual; formulario simple para registrar carpeta. Git: rama actual, estado, cambios resumidos, ramas y worktrees con acciones explícitas. Workspace: selector superior y tabs o navegación según referencia, crear/renombrar/cerrar con confirmación si hay procesos. Perfiles/launcher: menú rápido desde nueva terminal, opciones detectadas y estado no disponible. Configuración: secciones Appearance, Workspace, Terminal, Agents y About; no mostrar secciones futuras como funcionales.

## Estados y accesibilidad
Vacío, carga, error recuperable, permiso denegado, ruta ausente, Git ausente, operación en curso, éxito. Evitar botones sin efecto. Etiquetas accesibles, tab order, contraste, foco y teclado; no interceptar atajos de CLI ajenas. Comparar capturas a 1440×900 y ventana pequeña/escala Windows; documentar diferencias justificadas. No afirmar validación de lectores de pantalla si no se ejecutó.
