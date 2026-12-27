// Decode a song, make both spectrograms, save the training one. Threads only.
import {parentPort,workerData} from "node:worker_threads"; import {execFile} from "node:child_process"; import {pathToFileURL} from "node:url"; import {writeFileSync} from "node:fs";
const D=await import(pathToFileURL(workerData.root+"/src/dsp.ts").href);
parentPort!.on("message",(p:string)=>execFile("ffmpeg",["-v","quiet","-i",p+".mp3","-ac","1","-ar","22050","-f","f32le","-"],{maxBuffer:2e9,encoding:"buffer"},(e:any,b:any)=>{try{if(!b||b.length<22050*4*20)throw Error("unreadable or under 20 s");
let audio=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));if(audio.length>22050*600)audio=audio.slice(0,22050*600); // the first ten minutes are plenty
const tuning=D.estimateTuning(audio),cqt=D.logCqt(audio,undefined,tuning),q=D.fineCqt(audio,tuning),n=Math.floor(audio.length/2048)+1,o=new Uint8Array(n*252);
for(let t=0;t<n;t++)for(let k=0;k<252;k++){let s=0,c=0;for(let j=-2;j<=2;j++){const u=t*4+j;if(u>=0&&u<q.frames){s+=q.data[u*252+k];c++}}o[t*252+k]=Math.max(0,Math.min(255,(20*Math.log10((c?s/c:0)+1e-5)+100)/120*255))}
writeFileSync(p+".x.u8",o);parentPort!.postMessage({p,audio,tuning,cqt,fine:q},[audio.buffer,cqt.data.buffer,q.data.buffer])}catch(x){parentPort!.postMessage({p,error:String(x).slice(0,100)})}}));
