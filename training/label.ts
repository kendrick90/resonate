// Pipeline: spectrogram threads -> one graphics-card worker -> evidence on disk. node run.ts <root> <ev2> dirs outTag [threads]
import {Worker} from "node:worker_threads"; import {readdirSync,writeFileSync,existsSync} from "node:fs"; import {pathToFileURL} from "node:url"; import {createRequire} from "node:module";
const [,,root,O,dirs,tag,nt]=process.argv; const A=await import(pathToFileURL(root+"/src/analysis.ts").href); const ort=createRequire(process.env.MODS+"/package.json")("onnxruntime-node");
const mk=async(f:string,ep="dml")=>{const s=await ort.InferenceSession.create(root+"/public/models/"+f,{executionProviders:[ep],logSeverityLevel:4,...(ep==="cpu"?{intraOpNumThreads:6}:{})});return async(x:any,d:any)=>Object.fromEntries(Object.entries(await s.run({[s.inputNames[0]]:new ort.Tensor("float32",x,d)})).map(([k,v]:any)=>[k,v.data]))};
const rc=await mk("chordnet.onnx"),g2=await mk("chords_lvc.onnx"),c2=await mk("chords_lvc.onnx","cpu"),r2=(x:any,d:any)=>(d[1]===4000?g2:c2)(x,d); await g2(new Float32Array(4000*252),[1,4000,252]);
const files=dirs.split(",").flatMap(d=>readdirSync(O+"/"+d).filter(f=>f.endsWith(".mp3")).sort().map(f=>O+"/"+d+"/"+f.slice(0,-4)).filter(p=>!existsSync(p+".g2.f16")));
const t0=performance.now();let next=0,done=0,gpu=0,secs=0;const N=Math.min(+(nt??18),files.length);let q=Promise.resolve();
await new Promise<void>(res=>{for(let i=0;i<N;i++){const w=new Worker(new URL("./frontl.ts",import.meta.url),{workerData:{root}});const give=()=>{if(next<files.length)w.postMessage(files[next++]);else w.terminate()};
w.on("error",e=>{console.log("worker",e);process.exit(1)});w.on("message",(m:any)=>{q=q.then(async()=>{const t=performance.now();if(m.error)console.log(m.p,m.error);else{const n=m.cqt.frames,dur=m.audio.length/22050;secs+=dur;
const one=await A.songLogProbs(m.audio,m.cqt,rc),two=await A.secondLogProbs(m.audio,n,m.tuning,r2,undefined,m.fine);
const w=(k:string,x:Float32Array)=>{const h=Float16Array.from(x);writeFileSync(`${m.p}.${tag}${k}.f16`,Buffer.from(h.buffer))};w("1",one);w("2",two)}
gpu+=performance.now()-t;give();if(++done===files.length)res()})});give()}});
console.log(`${files.length} recordings, ${(secs/60).toFixed(0)} min of music in ${((performance.now()-t0)/1000).toFixed(1)}s (graphics-card stage busy ${(gpu/1000).toFixed(1)}s) = ${(secs*1000/(performance.now()-t0)).toFixed(0)}x real time`);process.exit(0)
