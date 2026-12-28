# Markdown Standalone

A Markdown reader and editor for Windows in a single `.exe` of about 4 MB. Double-click a `.md` file and it opens in its own window, with no browser and no server.

It is based on [Markdown Live Preview](https://github.com/tanabe/markdown-live-preview), by Hideaki Tanabe. This is just an executable wrapper.

## Features

- Editor and preview side by side, or read only (`Ctrl+E`).
- New, open, save and save as (`Ctrl+N`, `Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+S`).
- `Esc` closes the window or dialog in front, asking first if there are unsaved changes.
- Images relative to the document, Mermaid diagrams and links between `.md` files.
- Keeps the file's original encoding (UTF-8, UTF-16 or Windows-1252).
- Warns about unsaved changes and about files changed by another program.
- PDF export and dark mode.
- Follows the Windows display language, and can be changed from the toolbar: English, Spanish, Portuguese, French, German, Italian, Russian, Japanese, Korean and Chinese (Simplified and Traditional).

## Requirements

64-bit Windows 10 or 11, with .NET Framework 4.8 and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Both are normally already installed.

Node.js and npm are only needed to build it, not to run it.

## Opening `.md` files with a double click

1. Copy the `.exe` to its permanent folder, open it and click **Associate .md**.
2. Right-click a `.md` file → *Open with* → *Choose another app* → **Markdown Standalone**, and check *Always use this app*.

## Building

You need git, Node.js 20.11 or later and the .NET SDK.

```
git clone --recurse-submodules https://github.com/rodrigoq/MarkdownStandalone.git
cd MarkdownStandalone
npm run setup
npm run build
npm test
```

The result is `release/MarkdownStandalone.exe`. The tests open application windows for a few seconds.

## Project layout

| Folder | Contents |
|---|---|
| `app/` | C# executable: window, files and `.md` association |
| `bridge/` | JavaScript and CSS that adapt the page to the executable |
| `i18n/` | Interface texts, one file per language |
| `upstream/` | Markdown Live Preview source code, as a git submodule |
| `docs/` | Images for this README |
| `licenses/` | Licenses that are not included in the npm packages |
| `tests/` | Tests that run against the real executable |

## Updating Markdown Live Preview

`upstream/` points to a fixed commit and is **never modified**. Our own changes go in `bridge/`, `app/`, `i18n/` or `vite.config.mjs`.

```
npm run upstream:update
git add upstream
git commit -m "Update upstream"
```

The first command fetches the latest version, builds it and runs the tests. If something fails, go back with `git submodule update upstream` and `npm run setup`.

## Credits

- [Markdown Live Preview](https://github.com/tanabe/markdown-live-preview), the editor and preview page, is by Hideaki Tanabe.
- The Windows wrapper was programmed by Claude Opus 5.6, Anthropic's AI model, using [Claude Code](https://claude.com/claude-code).

## Screenshot

![Markdown Standalone showing this README](docs/screenshot.png)

## License

[MIT](LICENSE). The **About** button links to the licenses of the main components and opens the full texts of all of them.
