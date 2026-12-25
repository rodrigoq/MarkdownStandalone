// Corre todos los grupos de pruebas en paralelo, sobre una copia aislada del ejecutable.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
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

const results = await Promise.all(['main', 'enc', 'close', 'blank', 'links', 'reload'].map(run));
console.log(`\nArchivos de prueba: ${work}`);
const passed = results.every(Boolean);
console.log(passed ? 'Todo bien.' : 'Hay fallas.');
process.exit(passed ? 0 : 1);
