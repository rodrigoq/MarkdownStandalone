# Markdown Standalone

Lector y editor de Markdown para Windows, en un solo `.exe` de unos 3 MB. Se abre con doble clic en un `.md`, en su propia ventana, sin navegador ni servidor.

Está basado en [Markdown Live Preview](https://github.com/tanabe/markdown-live-preview), de Hideaki Tanabe. No es una versión oficial de ese proyecto.

## Funciones

- Editor y vista previa lado a lado, o solo lectura (`Ctrl+E`).
- Nuevo, abrir, guardar y guardar como (`Ctrl+N`, `Ctrl+O`, `Ctrl+S`, `Ctrl+Mayús+S`).
- Imágenes relativas al documento, diagramas Mermaid y enlaces entre archivos `.md`.
- Conserva la codificación del archivo (UTF-8, UTF-16 o Windows-1252).
- Avisa si hay cambios sin guardar o si otro programa modificó el archivo.
- Exporta a PDF y tiene modo oscuro.
- Sigue el idioma de Windows, y se puede cambiar desde la barra: español, inglés, portugués, francés, alemán, italiano, ruso, japonés, coreano y chino (simplificado y tradicional).

## Requisitos

Windows 10 u 11 de 64 bits, con .NET Framework 4.8 y [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Normalmente ya vienen instalados.

## Abrir los `.md` con doble clic

1. Copiar el `.exe` a su carpeta definitiva, abrirlo y tocar **Asociar .md**.
2. Clic derecho en un `.md` → *Abrir con* → *Elegir otra aplicación* → **Markdown Standalone**, y marcar *Usar siempre*.

## Compilar

Hace falta Node.js 20.11 o posterior y el SDK de .NET.

```
git clone --recurse-submodules https://github.com/rodrigoq/MarkdownStandalone.git
cd MarkdownStandalone
npm run setup
npm run build
npm test
```

El resultado queda en `release/MarkdownStandalone.exe`. Las pruebas abren ventanas de la aplicación durante unos segundos.

## Estructura

| Carpeta | Contenido |
|---|---|
| `app/` | Ejecutable en C#: ventana, archivos y asociación con `.md` |
| `bridge/` | JavaScript y CSS que adaptan la página al ejecutable |
| `i18n/` | Textos de la interfaz, un archivo por idioma |
| `upstream/` | Código de Markdown Live Preview, como submódulo de git |
| `licenses/` | Licencias que no vienen en los paquetes de npm |
| `tests/` | Pruebas contra el ejecutable real |

## Actualizar el código de Markdown Live Preview

`upstream/` apunta a un commit fijo y **no se modifica nunca**. Los cambios propios van en `bridge/`, `app/` o `vite.config.mjs`.

```
npm run upstream:update
git add upstream
git commit -m "Actualizar upstream"
```

El primer comando trae la última versión, compila y corre las pruebas. Si algo falla, se vuelve atrás con `git submodule update upstream` y `npm run setup`.

## Licencia

[MIT](LICENSE). El botón **Acerca de** enlaza las licencias de los componentes principales y abre los textos completos de todos.
