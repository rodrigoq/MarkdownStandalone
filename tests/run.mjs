// Corre los grupos de pruebas en paralelo, sobre una copia aislada del ejecutable.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

// Todos los idiomas deben tener los mismos textos y los mismos {0}, {1}.
const texts = Object.fromEntries(readdirSync(join(root, 'i18n'))
    .map((name) => [name, JSON.parse(readFileSync(join(root, 'i18n', name), 'utf8'))]));
const shape = (language) => JSON.stringify(Object.entries(language)
    .map(([key, text]) => [key, [...new Set(text.match(/\{\d\}/g))].sort()]).sort());
const wrong = Object.keys(texts).filter((name) => shape(texts[name]) !== shape(texts['en.json']));
console.log(wrong.length ? `FAIL [i18n] no coinciden con en.json: ${wrong}` : `OK   [i18n] ${Object.keys(texts).length} idiomas completos`);
const work = mkdtempSync(join(tmpdir(), 'markdown-standalone-'));
copyFileSync(join(root, 'release/MarkdownStandalone.exe'), join(work, 'MarkdownStandalone.exe'));

const run = (group) => new Promise((resolve) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, 'desktop.mjs'), group, work], { timeout: 60000 });
    let output = '';
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    child.on('close', (code) => {
        console.log(output.trim() + (code === null ? `\nFAIL [${group}] tiempo agotado` : ''));
        resolve(code === 0);
    });
});

// De a cuatro ventanas, para no sobrecargar la máquina.
const groups = ['main', 'lang', 'close', 'enc', 'reload', 'links', 'associate', 'blank', 'escape'];
const results = [];
await Promise.all(Array.from({ length: 4 }, async () => {
    while (groups.length) {
        results.push(await run(groups.shift()));
    }
}));
console.log(`\nArchivos de prueba: ${work}`);
const passed = results.every(Boolean) && !wrong.length;
console.log(passed ? 'Todo bien.' : 'Hay fallas.');
process.exit(passed ? 0 : 1);
