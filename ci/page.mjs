// The page in a real browser: download, go offline, reload, start, answer one right and one wrong, commands, then no mic.
import {chromium,webkit} from 'playwright'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const which=process.argv[2],root=path.resolve('next'); const T={js:'text/javascript',mjs:'text/javascript',html:'text/html',json:'application/json',wasm:'application/wasm',png:'image/png'};
let hits=[],cut=null;
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';p=p.replace(/^\/trivia-quiz/,'');hits.push(p);const f=root+p;if(!fs.existsSync(f)){r.writeHead(404);return r.end()}const b=fs.readFileSync(f);r.writeHead(200,{'content-type':T[p.split('.').pop()]||'application/octet-stream','content-length':b.length});
 if(cut&&p.includes(cut)){cut=null;r.write(b.subarray(0,b.length>>1));return setTimeout(()=>r.destroy(),200)}r.end(b)}); await new Promise(k=>srv.listen(8123,k));
const url='http://localhost:8123/trivia-quiz/';const say=(...a)=>console.log(which,...a);const must=(c,m)=>{if(!c){console.log(which,'FAILED:',m);process.exitCode=1;throw new Error(m)}say('ok:',m)};
const b=await(which==='webkit'?webkit.launch():chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+path.resolve('mic.wav')+'%noloop','--autoplay-policy=no-user-gesture-required']}));
const c=await b.newContext(which==='chromium'?{permissions:['microphone'],viewport:{width:390,height:780}}:{viewport:{width:390,height:780}});const p=await c.newPage();p.on('pageerror',e=>say('PAGEERROR',e.message));p.on('console',m=>{if(m.type()==='error')say('console',m.text())});
const st=()=>p.evaluate(()=>({mode:TTEST.mode,hands:TTEST.hands,item:TTEST.item&&TTEST.item.n,log:TTEST.st&&TTEST.st.log.map(e=>[e.n,e.ok,e.said]),text:document.getElementById('text').textContent,said:document.getElementById('said').textContent}));
const till=async(f,m,ms=60000)=>{const e=Date.now()+ms;while(Date.now()<e){const s=await st().catch(()=>null);if(s&&f(s)){say('ok:',m);return s}await p.waitForTimeout(200)}console.log(which,'LAST',JSON.stringify(await st().catch(e=>e.message)));console.log((await p.evaluate(()=>(window.TLOG||[]).slice(-25).join('\n')).catch(()=>'')));await p.screenshot({path:`shot-${which}-fail.png`}).catch(()=>{});must(false,m)};
cut='dec-';await p.goto(url);await p.waitForSelector('#state.ok',{timeout:120000});must(await p.textContent('#state').then(t=>/no internet/.test(t)),'ready is shown, after one broken download');
await p.screenshot({path:`shot-${which}-ready.png`});const seen=hits.filter(h=>h.includes('/big/')).length;say('big requests',seen);
await p.waitForTimeout(1500);srv.closeAllConnections();await new Promise(k=>srv.close(k));if(which==='chromium')await c.setOffline(true);
await p.reload();await p.waitForSelector('#state.ok',{timeout:30000});must(true,'opens with the server gone');await p.click('#start');
let s=await till(s=>s.mode!=='home','started',90000);say('hands mode',s.hands,await p.evaluate(()=>TLOG.join(' ; ')));
if(which==='chromium'){must(!s.hands,'mic and ears work');
 // the wav holds: silence, then a real voice saying "Baltimore", much later
 s=await till(s=>(s.said||'').length>0,'heard the voice in the wav',90000);say('heard:',s.said);
 await p.waitForTimeout(12000);await till(s=>s.mode==='ask'||s.mode==='wait','a question is open');s=await st();const n0=s.log.length,right=s.item;
 await p.evaluate(()=>TTEST.take(TTEST.item.n));s=await till(s=>s.log.length===n0+1,'answer taken');must(s.log.at(-1)[1]===true&&s.log.at(-1)[0]===right,'the right answer counts, cutting the question short');
 await till(s=>s.mode==='wait'&&s.item!==right,'next question asked by itself, spoken to the end',90000);s=await st();await p.evaluate(()=>TTEST.take(TTEST.item.n==='Mozart'?'Pluto':'Mozart'));s=await till(s=>s.log.length===n0+2,'second answer');must(s.log.at(-1)[1]===false,'a wrong answer is missed');await p.screenshot({path:'shot-chromium-miss.png'});
 await p.evaluate(()=>TTEST.take('I was right.'));s=await till(s=>s.log.at(-1)[1]===true&&s.log.length===n0+2,'I was right flips it');
 await till(s=>s.mode==='ask','asks on',60000);await p.evaluate(()=>TTEST.take('Hold on.'));await till(s=>s.mode==='pause','pauses');await p.waitForTimeout(1500);await p.evaluate(()=>TTEST.take('Resume.'));await till(s=>s.mode==='wait','resumes and finishes the question');await p.screenshot({path:'shot-chromium-ask.png'});
 // echo: its own words must not count
 s=await st();await p.evaluate(()=>{const q=TTEST.spoken.at(-1);TTEST.take(q.text)});await p.waitForTimeout(300);must((await st()).log.length===s.log.length,'its own voice is ignored');
}else{must(s.hands,'no mic here: buttons mode');await till(s=>s.mode==='ask'||s.mode==='wait','question asked');await p.click('#b1');await till(s=>s.mode==='judge','answer shown');await p.screenshot({path:'shot-webkit-hands.png'});await p.click('#b2');await till(s=>s.log.length===1&&s.log[0][1]===true,'Right counts')
 // the ears themselves in WebKit
 const r=await p.evaluate(async()=>{const m=(await STORE.good()),f=m.ears,get=async n=>new Uint8Array(await(await STORE.blob(n)).arrayBuffer());const files={wasm:await get(f.wasm),vad:await get(f.vad),enc:await get(f.enc),dec:await get(f.dec),vocab:JSON.parse(new TextDecoder().decode(await get(f.vocab)))};const w=new Worker('hear.js',{type:'module'});return new Promise(k=>{w.onmessage=e=>k(e.data);w.onerror=e=>k({err:e.message});w.postMessage({lib:new URL('big/'+f.lib,location.href).href,glue:new URL('big/'+f.glue,location.href).href,files})})});must(r.ready,'the ears start in WebKit, offline: '+JSON.stringify(r))}
const before=(await st()).log.length;await p.reload();await p.waitForSelector('#state.ok');must((await p.textContent('#start'))==='Carry on','keeps its place after a reload');must((await st()).log.length===before,'keeps the results');
await b.close();say('ALL PASSED');process.exit(0);
