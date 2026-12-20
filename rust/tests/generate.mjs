// Pass the absolute path of the compiled TypeScript package's dist/index.js.
import {pathToFileURL} from 'node:url';
const {bytesPayload,layBits}=await import(pathToFileURL(process.argv[2]));
for(const symbol of [4,8])for(const words of [1,2,3])for(const check of [0,4,8,12,16,24,32]){
 const n=symbol===4?15:32,k=symbol===4?11:17;
 const size=n*words*symbol;
 const mask=Array.from({length:size},(_,i)=>Number((i*13+5)%17<7));
 const lay={symbol,n,k,words,rings:[{r:.8,n:size}],mask,big:.1,small:.04};
 const p=bytesPayload(lay,{check});
 const bytes=Uint8Array.from({length:p.length},(_,i)=>(i*57+check+17)&255);
 console.log([symbol,n,k,words,check,Buffer.from(bytes).toString('hex'),mask.join(''),layBits(lay,p.encode(bytes)).join('')].join(' '));
}
