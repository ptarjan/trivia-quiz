// The page's own ears and marking on the test voices.
import fs from 'node:fs'; import {createRequire} from 'node:module'; import path from 'node:path';
const req=createRequire(import.meta.url), P=path.resolve('next'); const man=JSON.parse(fs.readFileSync(P+'/voice.json')); const {marked,command,heard,soundsRight}=req(P+'/mark.js');
const ort=await import(P+'/big/'+man.ears.lib); const o=ort.default?.InferenceSession?ort.default:ort; o.env.wasm.numThreads=1; o.env.wasm.wasmPaths={mjs:'file://'+P+'/big/'+man.ears.glue}; o.env.wasm.wasmBinary=fs.readFileSync(P+'/big/'+man.ears.wasm);
fs.copyFileSync(P+'/hear.js','hear.mjs'); const H=await import(path.resolve('hear.mjs')); const g=n=>new Uint8Array(fs.readFileSync(P+'/big/'+man.ears[n]));
await H.setup(o,{vad:g('vad'),enc:g('enc'),dec:g('dec'),vocab:JSON.parse(fs.readFileSync(P+'/big/'+man.ears.vocab))});
const D=man.deck,all=D.pool.concat(...D.lessons.map(l=>l.items)); const L=JSON.parse(fs.readFileSync('wav/list.json')); const sum={},ms=[]; let wrong=0,cmds=0;
for(let k=0;k<L.length;k++){const x=L[k];const b=fs.readFileSync(x.f);const s=new Int16Array(b.buffer.slice(b.byteOffset+44,b.byteOffset+b.length));const f=Float32Array.from(s,v=>v/32768);
 const got=[];const feed=H.listener(m=>{if(m.said!==undefined)got.push(m.said);if(m.error)console.log('ERR',m.error)});const t=performance.now();for(let i=0;i<f.length;i+=700)await feed(f.subarray(i,i+700));ms.push((performance.now()-t)/(f.length/16));
 const said=got.join(' '),it=all.find(i=>i.n===x.n),guard=i=>!all.some(o=>o!==i&&heard(said,o).score>=.88),judge=async i=>said&&(marked(said,i,all)||(guard(i)&&soundsRight(await H.judge(said,i.k)))),ok=await judge(it);(sum[x.kind]??=[0,0])[ok?0:1]++;if(!ok)console.log('MISS',x.kind,'|',x.say,'|',JSON.stringify(said));
 for(const q of [17,41,73,99,128]){const other=all[(all.indexOf(it)+q+k)%all.length];if(other!==it&&await judge(other)){wrong++;console.log('WRONG',other.n,'<-',said)}} if(command(said)){cmds++;console.log('CMD',said)}}
console.log('RESULT',JSON.stringify(sum),'wrongly right',wrong,'heard as a command',cmds,'load per second of sound',(ms.reduce((a,b)=>a+b,0)/ms.length).toFixed(2));
