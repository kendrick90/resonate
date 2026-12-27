import {writeFileSync} from "node:fs"; import {pathToFileURL} from "node:url"; const A=await import(pathToFileURL(process.argv[2]+"/src/analysis.ts").href);
writeFileSync(process.argv[3],JSON.stringify({notes:A.NOTES,simple:Array.from({length:170},(_,k)=>A.simplify(k)),names:Array.from({length:170},(_,k)=>A.chordName(A.simplify(k)))}));
