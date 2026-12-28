import {spawn,execFileSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';
// Un grupo de pruebas contra el ejecutable real. Uso: node tests/desktop.mjs <grupo> <carpeta temporal>
const S=import.meta.dirname,which=process.argv[2],T=path.join(process.argv[3],which);fs.mkdirSync(T,{recursive:true});
const REG='Software\\MarkdownStandaloneTest';let failed=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const win=(id,a,b=0)=>execFileSync('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(S,'window.ps1'),'-Id',id,'-Action',a,'-Button',b],{encoding:'utf8'}).trim();
const ok=(n,c,x='')=>{if(!c)failed++;console.log(`${c?'OK  ':'FAIL'} [${which}] ${n} ${c?'':JSON.stringify(x)}`)};
async function until(f,ms=15000){const t=Date.now();let v;while(Date.now()-t<ms){try{v=await f();if(v)return v}catch(e){v=e.message}await sleep(200)}return false}
async function open(args,port,lang='es'){
 const data=path.join(T,'data'+port);fs.mkdirSync(data,{recursive:true});if(lang)fs.writeFileSync(path.join(data,'language.txt'),lang);
 const p=spawn(path.join(process.argv[3],'MarkdownStandalone.exe'),args,{env:{...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port}`,MARKDOWN_STANDALONE_DATA:data,MARKDOWN_STANDALONE_REGISTRY:REG+'\\'}});
 const o={p,exited:false,err:[]};p.on('exit',()=>o.exited=true);
 const tg=await until(async()=>(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page'&&x.url.startsWith('https://app.')),30000);
 if(!tg){console.log('no target');p.kill();process.exit(1)}
 const ws=new WebSocket(tg.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const w=new Map();
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id)w.get(d.id)?.(d.result??d.error);else if(d.method==='Runtime.exceptionThrown')o.err.push(d.params.exceptionDetails.exception?.description)};
 o.cmd=(method,params={})=>new Promise(r=>{w.set(++n,r);ws.send(JSON.stringify({id:n,method,params}))});
 o.ev=async e=>(await o.cmd('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true})).result?.value;
 o.key=async(k,mod=2)=>{const c={key:k,code:'Key'+k.toUpperCase(),windowsVirtualKeyCode:k.toUpperCase().charCodeAt(0),modifiers:mod};await o.cmd('Input.dispatchKeyEvent',{type:'rawKeyDown',...c});await o.cmd('Input.dispatchKeyEvent',{type:'keyUp',...c})};
 o.type=t=>o.cmd('Input.insertText',{text:t});
 o.shot=async f=>fs.writeFileSync(path.join(process.argv[3],f),Buffer.from((await o.cmd('Page.captureScreenshot')).data,'base64'));
 o.title=()=>win(p.pid,'title');await o.cmd('Runtime.enable');
 await until(()=>o.ev(`!!document.querySelector('#save-button')`));await sleep(700);return o}
const reg=k=>{try{return execFileSync('reg',['query','HKCU\\'+REG+(k?'\\'+k:''),'/ve'],{encoding:'utf8',stdio:['ignore','pipe','ignore']})}catch{return ''}};
const tests={
async lang(){
 let o=await open([],9348,null);const ui=execFileSync('powershell',['-NoProfile','-Command','(Get-UICulture).Name'],{encoding:'utf8'}).trim();
 const code=()=>o.ev(`globalThis.__LANGUAGE__`);ok('sigue a Windows ('+ui+')',ui.toLowerCase().startsWith((await code()).slice(0,2)),await code());
 const label=()=>o.ev(`document.querySelector('#save-button')?.textContent`);const pick=l=>o.ev(`(s=>{s.value='${l}';s.dispatchEvent(new Event('change'))})(document.querySelector('#language-select'))`);
 for(const [l,save,untitled] of [['de','Speichern','Unbenannt'],['ja','保存','無題'],['pt','Salvar','Sem título']]){
  await pick(l);ok(l+' tras recargar',await until(async()=>(await code())===l&&(await label())===save)&&o.title().startsWith(untitled),[await label(),o.title()]);
  ok(l+' editor',await o.ev(`!!globalThis._VSCODE_NLS_MESSAGES`)===(l!=='pt'));await sleep(400)}
 await o.shot('pt.png');await o.type('texto');await sleep(300);await pick('de');await sleep(700);
 ok('con cambios: traduce sin perder texto',(await label())==='Speichern'&&(await o.ev(`document.querySelector('#output').textContent.trim()`))==='texto');
 await o.shot('de.png');o.p.kill();await sleep(500);
 o=await open([],9348,null);ok('recuerda el idioma',(await label())==='Speichern',await label());o.p.kill()},
async associate(){
 const o=await open([],9349);const click=()=>o.ev(`document.querySelector('#associate-button').click()`);const key='Software\\Classes\\MarkdownStandalone.md\\shell\\open\\command';
 await click();ok('pide confirmación (Escape)',win(o.p.pid,'escape')==='closed');await sleep(500);ok('Escape: no registra nada',reg('')===''&&reg(key)==='',reg(key));
 await click();ok('confirma (Aceptar)',win(o.p.pid,'press',1)==='pressed');await sleep(700);ok('Aceptar: registra el comando',/MarkdownStandalone\.exe" "%1"/.test(reg(key)),reg(key));
 const icon=reg('Software\\Classes\\MarkdownStandalone.md\\DefaultIcon');ok('ícono propio para los documentos',/MarkdownStandalone\.exe",1/.test(icon)&&win(o.p.pid,'icons')==='2',[icon,win(o.p.pid,'icons')]);
 ok('muestra los pasos',win(o.p.pid,'press',2)==='pressed');o.p.kill();try{execFileSync('reg',['delete','HKCU\\'+REG,'/f'],{stdio:'ignore'})}catch{}},
async links(){
 const a=path.join(T,'a.md'),b=path.join(T,'b dos.md');fs.writeFileSync(b,'# B\n');fs.writeFileSync(a,'[b](b%20dos.md)\n\n# A\n');const o=await open([a],9346);
 await o.ev(`document.querySelector('#output a').click()`);
 const q=()=>execFileSync('powershell',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "ParentProcessId=${o.p.pid} and Name='MarkdownStandalone.exe'" | % { "$($_.ProcessId)|$($_.CommandLine)" }`],{encoding:'utf8'}).trim();
 const c=await until(q,10000);ok('enlace .md abre otra ventana',c&&c.includes('b dos.md'),c);if(c)process.kill(+c.split('|')[0]);
 ok('la original no navegó',(await o.ev(`document.querySelector('#output h1').textContent`))==='A');
 await o.ev(`setTimeout(()=>document.querySelector('#export-button a').click(),0)`);
 const pr=await until(async()=>(await(await fetch('http://127.0.0.1:9346/json')).json()).find(x=>x.url.startsWith('chrome://print')||x.url.startsWith('edge://print')),10000);ok('exportar PDF abre impresión',!!pr);
 o.p.kill()},
async reload(){
 const f=path.join(T,'ext.md');fs.writeFileSync(f,'# uno\n');const o=await open([f],9347);
 fs.writeFileSync(f,'# dos\n');win(o.p.pid,'activate');ok('recarga externa',await until(()=>o.ev(`document.querySelector('#output h1').textContent==='dos'`),4000));
 await o.type('Z');await sleep(300);fs.writeFileSync(f,'# tres\n');win(o.p.pid,'activate');ok('con cambios: pregunta (Escape)',win(o.p.pid,'escape')==='closed');await sleep(400);
 await o.key('s');await sleep(600);ok('mantiene lo mío',fs.readFileSync(f,'utf8')==='Z# dos\n',fs.readFileSync(f,'utf8'));o.p.kill()},
async main(){
 const d=path.join(T,'carpeta con ñ');fs.mkdirSync(path.join(d,'img'),{recursive:true});fs.copyFileSync(path.join(S,'../upstream/public/favicon.png'),path.join(d,'img/mi foto.png'));fs.writeFileSync(path.join(d,'secreto.txt'),'x');
 const f=path.join(d,'prueba ñandú.md');const src='# Título con acentos: áéíóú ñ €\n\n[ir a Sección final](#sección-final) · [web](https://example.com)\n\n![foto](img/mi%20foto.png)\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```mermaid\ngraph LR\n  A[Inicio] --> B[Fin]\n```\n\n'+'párrafo\n\n'.repeat(60)+'## Sección final\n';
 fs.writeFileSync(f,src);const o=await open([f],9341);
 ok('título',(o.title()).startsWith('prueba ñandú.md'),o.title());
 ok('render h1',(await o.ev(`document.querySelector('#output h1').textContent`)).includes('áéíóú ñ €'));
 ok('imagen relativa',await until(()=>o.ev(`document.querySelector('#output img').naturalWidth===32`)));
 ok('mermaid',await until(()=>o.ev(`!!document.querySelector('#output .mermaid svg')`)));
 ok('no lee txt/no existe',(await o.ev(`Promise.all(['secreto.txt','img/no.png'].map(p=>fetch('/__doc__?p='+p).then(r=>r.status))).then(x=>x.join())`))==='404,404');
 ok('sin texto guardado en localStorage',!(await o.ev(`JSON.stringify(localStorage).includes('last_state')`)));
 ok('sin analytics',!(await o.ev(`performance.getEntriesByType('resource').some(r=>r.name.includes('google'))`)));
 await o.shot('split.png');
 await o.type('X');await sleep(300);ok('modificado',o.title().startsWith('●'),o.title());
 await o.key('z');await sleep(300);ok('deshacer = limpio',!o.title().startsWith('●'),o.title());
 await o.type('NUEVO ');await o.key('s');await sleep(600);
 ok('guardado UTF-8/LF exacto',fs.readFileSync(f,'utf8')==='NUEVO '+src,fs.readFileSync(f,'utf8').slice(0,60));ok('limpio tras guardar',!o.title().startsWith('●'));
 fs.writeFileSync(f,'# Cambiado afuera\n');win(o.p.pid,'activate');ok('recarga externa',await until(()=>o.ev(`document.querySelector('#output h1').textContent==='Cambiado afuera'`),4000));
 fs.writeFileSync(f,src);win(o.p.pid,'activate');await sleep(1200);
 await o.key('e');await sleep(400);ok('modo lectura',await o.ev(`getComputedStyle(document.querySelector('#edit')).display==='none'`));await o.shot('read.png');
 await o.ev(`document.querySelector('#output a').click()`);await sleep(300);ok('ancla',await o.ev(`document.querySelector('#preview').scrollTop>300`));
 await o.ev(`document.querySelector('#theme-checkbox').click()`);await o.key('e');await sleep(900);await o.shot('dark.png');
 await o.ev(`document.querySelector('#about-button').click()`);
 const links=await o.ev(`[...document.querySelectorAll('#about li a')].map(a=>a.href).join(' ')`);
 ok('Acerca de enlaza las licencias',links.split(' ').length===9&&links.includes('rodrigoq/MarkdownStandalone')&&links.includes('tanabe/markdown-live-preview'),links);
 const n=await o.ev(`fetch('/THIRD-PARTY-NOTICES.txt').then(r=>r.text())`);
 ok('textos completos incluidos',['Rodrigo Queipo','Hideaki Tanabe','monaco-editor','mermaid ','dompurify','khroma','github-markdown-css','WebView2'].every(x=>n.includes(x)));await o.shot('about.png');await o.ev(`document.querySelector('#about form button').click()`);
 ok('sin errores JS',!o.err.length,o.err);win(o.p.pid,'close');ok('cierra sin preguntar',await until(()=>o.exited,6000));if(!o.exited)o.p.kill()},
async enc(){
 const f=path.join(T,'ansi.md');fs.writeFileSync(f,Buffer.from('# Canción ñ\r\nlínea\r\n','latin1'));let o=await open([f],9342);
 ok('lee 1252',(await o.ev(`document.querySelector('#output h1').textContent`))==='Canción ñ');
 await o.type('é');await o.key('s');await sleep(600);ok('conserva 1252 y CRLF',fs.readFileSync(f).equals(Buffer.from('é# Canción ñ\r\nlínea\r\n','latin1')),fs.readFileSync(f,'latin1'));
 await o.type('→');await o.key('s');await sleep(600);ok('pasa a UTF-8 si no entra',fs.readFileSync(f,'utf8')==='é→# Canción ñ\r\nlínea\r\n',fs.readFileSync(f,'utf8'));
 win(o.p.pid,'close');await until(()=>o.exited,6000);if(!o.exited)o.p.kill();
 const g=path.join(T,'u16.md');fs.writeFileSync(g,Buffer.from('\ufeff# Hola ñ\r\n','utf16le'));o=await open([g],9343);
 await o.type('A');await o.key('s');await sleep(600);ok('UTF-16 con BOM',fs.readFileSync(g).equals(Buffer.from('\ufeffA# Hola ñ\r\n','utf16le')));win(o.p.pid,'close');await until(()=>o.exited,6000);if(!o.exited)o.p.kill()},
async close(){
 const f=path.join(T,'cierre.md');fs.writeFileSync(f,'hola\n');const o=await open([f],9344);
 await o.type('uno ');await sleep(300);win(o.p.pid,'close');ok('pregunta (Cancelar)',win(o.p.pid,'press',2)==='pressed');await sleep(500);ok('sigue abierta, sin guardar',!o.exited&&fs.readFileSync(f,'utf8')==='hola\n');
 fs.writeFileSync(f,'otro\n');await o.key('s');ok('conflicto (Cancelar)',win(o.p.pid,'press',2)==='pressed');await sleep(400);ok('no pisó',fs.readFileSync(f,'utf8')==='otro\n');
 win(o.p.pid,'close');ok('pregunta (Sí)',win(o.p.pid,'press',6)==='pressed');await sleep(600);const c=win(o.p.pid,'press',1);ok('conflicto (Aceptar)',c==='pressed',c);
 ok('guarda y cierra',await until(()=>o.exited,6000));ok('contenido',fs.readFileSync(f,'utf8')==='uno hola\n',fs.readFileSync(f,'utf8'));if(!o.exited)o.p.kill()},
async blank(){
 const o=await open([],9345);ok('sin archivo: vacío',o.title().startsWith('Sin título')&&(await o.ev(`document.querySelector('#output').textContent.trim()`))==='',o.title());
 await o.type('x');await sleep(300);win(o.p.pid,'close');ok('pregunta (No)',win(o.p.pid,'press',7)==='pressed');ok('cierra',await until(()=>o.exited,6000));if(!o.exited)o.p.kill()},
async escape(){
 const esc=async(x={})=>{const c={key:'Escape',code:'Escape',windowsVirtualKeyCode:27};await o.cmd('Input.dispatchKeyEvent',{type:'rawKeyDown',...c,...x});await o.cmd('Input.dispatchKeyEvent',{type:'keyUp',...c});await sleep(500)};
 const find=()=>o.ev(`!!document.querySelector('.find-widget.visible')`),about=()=>o.ev(`!!document.querySelector('#about')`);
 let o=await open([],9350);
 await o.ev(`document.querySelector('#about-button').click()`);await sleep(300);const shown=await about();await esc();ok('cierra solo Acerca de',shown&&!(await about())&&!o.exited);
 await o.ev(`document.querySelector('#edit textarea,#edit [contenteditable],#edit .native-edit-context').focus()`);await o.key('f');const opened=await until(find,4000);await esc();ok('cierra solo el buscador',opened&&!(await find())&&!o.exited,[opened,await find()]);
 await esc({autoRepeat:true});ok('ignora la tecla mantenida',!o.exited);
 await o.type('x');await sleep(300);await esc();ok('con cambios: pregunta (Escape)',win(o.p.pid,'escape')==='closed');await sleep(300);ok('sigue abierta',!o.exited&&o.title().startsWith('●'));
 await esc();ok('pregunta (No)',win(o.p.pid,'press',7)==='pressed');ok('cierra sin guardar',await until(()=>o.exited,6000));if(!o.exited)o.p.kill();
 o=await open([],9351);await o.key('e');await sleep(300);esc();ok('cierra en modo lectura',await until(()=>o.exited,6000));if(!o.exited)o.p.kill();
 const f=path.join(T,'limpio.md');fs.writeFileSync(f,'hola\n');o=await open([f],9352);
 await o.key('a');await sleep(300);await esc();ok('primero quita la selección',!o.exited);esc();ok('cierra desde el editor sin preguntar',await until(()=>o.exited,6000));if(!o.exited)o.p.kill()}
};
await tests[which]();process.exit(failed?1:0);
