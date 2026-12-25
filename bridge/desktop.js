// Adapta la página de upstream/ al ejecutable, sin modificar su código.
// Se carga después de su main.js y se apoya en: los id de su index.html
// (#output, #preview, #edit y los botones) y el editor Monaco que crea.

import * as monaco from 'monaco-editor';
import './desktop.css';

const webview = window.chrome.webview;
const READ_MODE_KEY = 'markdown-standalone.read-mode';

// Upstream guarda el último texto en localStorage. Acá el documento es el archivo.
const setItem = Storage.prototype.setItem;
Storage.prototype.setItem = function (key, value) {
    if (!String(value).slice(0, 200).includes('"key":"last_state"')) {
        setItem.call(this, key, value);
    }
};

// Se incrementa en cada carga para no reutilizar imágenes locales viejas.
let loadCount = 0;

const send = (message) => webview.postMessage(message);

const decode = (value) => {
    try {
        return decodeURIComponent(value);
    } catch (e) {
        return value;
    }
};

const isRelative = (url) => !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url);

// Las rutas relativas apuntan a la carpeta del documento, no a la de la aplicación.
const setupImages = (output) => {
    new MutationObserver(() => {
        output.querySelectorAll('img[src]').forEach((img) => {
            const src = img.getAttribute('src');
            if (src && isRelative(src) && !src.startsWith('/__doc__?')) {
                const path = decode(src.replace(/[?#].*$/, ''));
                img.setAttribute('src', `/__doc__?v=${loadCount}&p=${encodeURIComponent(path)}`);
            }
        });
    }).observe(output, { childList: true, subtree: true });
};

const slugify = (text) => text.trim().toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
    .replace(/ /g, '-');

const findAnchor = (output, id) => {
    const explicit = Array.from(output.querySelectorAll('[id], a[name]'))
        .find((element) => element.id === id || element.getAttribute('name') === id);
    if (explicit) {
        return explicit;
    }
    const seen = new Map();
    for (const heading of output.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
        const slug = slugify(heading.textContent);
        const count = seen.get(slug) || 0;
        seen.set(slug, count + 1);
        if ((count ? `${slug}-${count}` : slug) === id.toLowerCase()) {
            return heading;
        }
    }
    return null;
};

const setupLinks = (output) => {
    const onClick = (event) => {
        const link = event.target.closest('a');
        const href = link?.getAttribute('href') ?? link?.getAttribute('xlink:href');
        if (!href) {
            return;
        }
        event.preventDefault();
        if (href.startsWith('#')) {
            findAnchor(output, decode(href.slice(1)))?.scrollIntoView();
        } else if (isRelative(href)) {
            send({ type: 'openRelative', path: decode(href.replace(/[?#].*$/, '')) });
        } else {
            send({ type: 'openExternal', url: href.startsWith('//') ? `https:${href}` : href });
        }
    };
    output.addEventListener('click', onClick);
    output.addEventListener('auxclick', (event) => event.button === 1 && onClick(event));
};

// Reemplaza un elemento por una copia sin los eventos que le puso upstream.
const withoutListeners = (element) => {
    const copy = element.cloneNode(true);
    element.replaceWith(copy);
    return copy;
};

const showAbout = async () => {
    const response = await fetch('/THIRD-PARTY-NOTICES.txt');
    const dialog = document.createElement('dialog');
    dialog.id = 'about';
    dialog.innerHTML = `
        <h1>Markdown Standalone</h1>
        <p>Basado en <a href="https://github.com/tanabe/markdown-live-preview">Markdown Live Preview</a>,
        de Hideaki Tanabe. No es una versión oficial de ese proyecto.</p>
        <pre tabindex="0"></pre>
        <form method="dialog"><button>Cerrar</button></form>`;
    dialog.querySelector('pre').textContent = await response.text();
    dialog.querySelector('a').addEventListener('click', (event) => {
        event.preventDefault();
        send({ type: 'openExternal', url: event.currentTarget.href });
    });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
};

const setupHeader = (actions) => {
    const menu = document.querySelector('#menu-items');
    menu.firstElementChild.remove();
    document.querySelector('#github').remove();
    document.querySelector('#reset-button').hidden = true;

    const openButton = withoutListeners(document.querySelector('#open-button'));
    openButton.textContent = 'Abrir';
    openButton.title = 'Ctrl+O';
    openButton.addEventListener('click', actions.open);

    const copyLink = withoutListeners(document.querySelector('#copy-button')).querySelector('a');
    copyLink.textContent = 'Copiar';
    copyLink.addEventListener('click', async (event) => {
        event.preventDefault();
        await navigator.clipboard.writeText(actions.getText());
        copyLink.textContent = '¡Copiado!';
        setTimeout(() => { copyLink.textContent = 'Copiar'; }, 1000);
    });

    document.querySelector('#export-button a').textContent = 'Exportar PDF';
    document.querySelector('label[for="sync-scroll-checkbox"]').textContent = 'Sincronizar scroll';
    document.querySelector('label[for="theme-checkbox"]').textContent = 'Modo oscuro';

    const addButton = (id, label, title, action, before) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = id;
        button.className = 'desktop-button';
        button.textContent = label;
        button.title = title;
        button.addEventListener('click', action);
        menu.insertBefore(button, before);
        return button;
    };

    const openItem = openButton.parentElement;
    const copyItem = document.querySelector('#copy-button');
    addButton('new-button', 'Nuevo', 'Ctrl+N', actions.newWindow, openItem);
    addButton('save-button', 'Guardar', 'Ctrl+S', () => actions.save(false), copyItem);
    addButton('save-as-button', 'Guardar como', 'Ctrl+Mayús+S', () => actions.save(true), copyItem);
    addButton('read-mode-button', '', 'Ctrl+E', actions.toggleReadMode, document.querySelector('#sync-button'));
    addButton('associate-button', 'Asociar .md', 'Registrar esta aplicación para abrir archivos .md',
        () => send({ type: 'associate' }), null);
    addButton('about-button', 'Acerca de', 'Créditos y licencias', showAbout, null);
};

const setupDesktop = () => {
    const [editor] = monaco.editor.getEditors();
    const output = document.querySelector('#output');
    const preview = document.querySelector('#preview');
    let dirty = false;
    editor.setValue(''); // quita el texto de ejemplo de upstream
    let savedVersion = editor.getModel().getAlternativeVersionId();

    const version = () => editor.getModel().getAlternativeVersionId();

    const updateDirty = () => {
        const next = version() !== savedVersion;
        if (next !== dirty) {
            dirty = next;
            send({ type: 'dirty', value: dirty });
        }
    };

    const setReadMode = (enabled) => {
        document.body.classList.toggle('read-mode', enabled);
        document.querySelector('#read-mode-button').textContent = enabled ? 'Editar' : 'Solo lectura';
        localStorage.setItem(READ_MODE_KEY, enabled ? '1' : '0');
        if (!enabled) {
            editor.focus();
        }
    };

    const actions = {
        getText: () => editor.getValue(),
        newWindow: () => send({ type: 'new' }),
        open: () => send({ type: 'open' }),
        save: (saveAs) => send({ type: 'save', saveAs, version: version(), content: editor.getValue() }),
        toggleReadMode: () => setReadMode(!document.body.classList.contains('read-mode'))
    };

    const load = ({ content, keepScroll }) => {
        const editorTop = editor.getScrollTop();
        const previewTop = preview.scrollTop;
        loadCount++;
        editor.setValue(content);
        editor.setPosition({ lineNumber: 1, column: 1 });
        editor.focus();
        savedVersion = version();
        updateDirty();
        editor.setScrollTop(keepScroll ? editorTop : 0);
        preview.scrollTop = keepScroll ? previewTop : 0;
    };

    webview.addEventListener('message', ({ data }) => {
        if (data.type === 'load') {
            load(data);
        } else if (data.type === 'saved') {
            savedVersion = data.version;
            updateDirty();
            // El ejecutable espera esta respuesta para cerrar después de guardar.
            send({ type: 'savedAck', dirty });
        } else if (data.type === 'requestSave') {
            actions.save(false);
        }
    });

    setupHeader(actions);
    setupLinks(output);
    setupImages(output);
    setReadMode(localStorage.getItem(READ_MODE_KEY) === '1');
    editor.onDidChangeModelContent(updateDirty);

    window.addEventListener('keydown', (event) => {
        if (!event.ctrlKey || event.altKey) {
            return;
        }
        const key = event.key.toLowerCase();
        const action = {
            s: () => actions.save(event.shiftKey),
            o: actions.open,
            n: actions.newWindow,
            e: actions.toggleReadMode,
            p: () => document.querySelector('#export-button').click()
        }[key];
        if (action && (key === 's' || !event.shiftKey)) {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) {
                action();
            }
        }
    }, true);

    // Arrastrar archivos a la ventana los abre.
    const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
    window.addEventListener('dragover', (event) => {
        if (hasFiles(event)) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, true);
    window.addEventListener('drop', (event) => {
        if (hasFiles(event)) {
            event.preventDefault();
            event.stopPropagation();
            webview.postMessageWithAdditionalObjects({ type: 'drop' }, event.dataTransfer.files);
        }
    }, true);

    send({ type: 'ready' });
};

// Upstream se inicializa en este mismo evento, y su listener se registró antes.
window.addEventListener('load', () => {
    setupDesktop();
});
