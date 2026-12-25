// Compila la página de upstream/ (sin modificarla) junto con nuestro puente de escritorio.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { runInNewContext } from 'node:vm';

const root = import.meta.dirname;
const upstream = resolve(root, 'upstream');
const modules = join(upstream, 'node_modules');

const adaptHtml = (html) => {
    const analytics = /\s*<!-- Google tag \(gtag\.js\) -->\s*<script async[^>]*><\/script>\s*<script>[\s\S]*?<\/script>/;
    const result = html
        .replace(analytics, '')
        .replace('</head>', '<script type="module" src="/@bridge/desktop.js"></script>\n  </head>');
    // Si upstream cambia y esto deja de coincidir, es mejor que el build falle.
    if (/gtag|googletagmanager|google-analytics/.test(result) || !result.includes('/@bridge/')) {
        throw new Error('Cambió el index.html de upstream: revisar adaptHtml en vite.config.mjs');
    }
    return result;
};

// Traducciones del editor: Monaco solo las publica en formato AMD.
const monacoMessages = () => {
    const folder = join(modules, 'monaco-editor/min/vs');
    return readdirSync(folder).filter((name) => /^nls\.messages\..+\.js$/.test(name)).map((name) => {
        const sandbox = { define: (_, factory) => factory() };
        runInNewContext(readFileSync(join(folder, name), 'utf8'), sandbox);
        return {
            fileName: `nls/${name.slice('nls.messages.'.length)}`,
            source: `globalThis._VSCODE_NLS_MESSAGES=${JSON.stringify(sandbox._VSCODE_NLS_MESSAGES)};`
        };
    });
};

const licenseText = (folder) => {
    const files = readdirSync(folder)
        .filter((name) => /^(licen[sc]e|copying|notice|thirdpartynotices)/i.test(name))
        .sort();
    return files.map((name) => readFileSync(join(folder, name), 'utf8').trim()).join('\n\n');
};

// Reúne las licencias de los paquetes que realmente quedaron dentro del bundle.
const notices = (bundle) => {
    const folders = new Set([join(modules, 'github-markdown-css')]); // upstream copia su CSS en public/
    for (const chunk of Object.values(bundle)) {
        for (const id of Object.keys(chunk.modules ?? {})) {
            const path = resolve(id.replace(/^\0/, '').replace(/\?.*$/, ''));
            const index = path.lastIndexOf(`${sep}node_modules${sep}`);
            if (index < 0) continue;
            const parts = path.slice(index + 14).split(sep);
            const name = parts[0].startsWith('@') ? join(parts[0], parts[1]) : parts[0];
            folders.add(join(path.slice(0, index + 14), name));
        }
    }
    const sections = [...folders].filter((folder) => existsSync(join(folder, 'package.json'))).map((folder) => {
        const info = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
        const author = typeof info.author === 'string' ? info.author : info.author?.name;
        const text = licenseText(folder) || `Licencia declarada: ${info.license}${author ? `\nAutor: ${author}` : ''}`;
        return { title: `${info.name} ${info.version} (${info.license ?? 'ver texto'})`, text };
    }).sort((a, b) => a.title.localeCompare(b.title));
    sections.unshift(
        { title: 'Markdown Standalone', text: readFileSync(join(root, 'LICENSE'), 'utf8').trim() },
        { title: 'Markdown Live Preview (MIT) - https://github.com/tanabe/markdown-live-preview', text: licenseText(upstream) },
        { title: 'Microsoft Edge WebView2 SDK', text: readFileSync(join(root, 'licenses/WebView2.txt'), 'utf8').trim() }
    );
    const line = '='.repeat(78);
    return sections.map(({ title, text }) => `${line}\n${title}\n${line}\n\n${text}\n`).join('\n');
};

export default {
    root: upstream,
    logLevel: 'warn',
    resolve: {
        alias: {
            '/@bridge': resolve(root, 'bridge'),
            'monaco-editor': join(modules, 'monaco-editor')
        }
    },
    build: {
        outDir: resolve(root, 'build/web'),
        emptyOutDir: true,
        chunkSizeWarningLimit: 5000
    },
    plugins: [{
        name: 'markdown-standalone',
        transformIndexHtml: { order: 'pre', handler: adaptHtml },
        generateBundle(_, bundle) {
            this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt', source: notices(bundle) });
            monacoMessages().forEach((file) => this.emitFile({ type: 'asset', ...file }));
        }
    }, {
        // El ejecutable responde /nls.js con el idioma elegido; debe cargarse antes que Monaco.
        name: 'markdown-standalone-language',
        transformIndexHtml: {
            order: 'post',
            handler: () => [{ tag: 'script', attrs: { src: '/nls.js' }, injectTo: 'head-prepend' }]
        }
    }]
};
