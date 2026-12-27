const {test}=require('node:test'),assert=require('node:assert/strict');
const F=require('../folder-sync.js'),C=require('../carrier.js');
const dir=entries=>({kind:'directory',async *entries(){yield* entries}});
const file=(size=2048)=>({kind:'file',getFile:async()=>({size})});
const spx='TH268203782587F',jt='JTTH206833621794',flash='TH0132996GA81E';
const row=(folder,filename)=>F.parse(folder,filename);
test('SPX, J&T and Flash files from missing dates',async()=>{
 const root=dir([['2026-12-20',dir([[spx+'_OP_090001.mp4',file()]])],['2026-12-21',dir([[jt+'_JOE_123456.webm',file()],[flash+'_OP_2_154500.MP4',file()]])]]);
 const result=await F.scan(root,C.detect);
 assert.equal(result.rows.length,3);
 assert.deepEqual(result.rows.map(r=>r.carrier),['SPX Express','J&T Express','Flash Express']);
 assert.equal(result.rows[2].worker,'OP_2');
 assert.equal(result.rows[0].durationSeconds,null);
 assert.equal(result.rows[0].createdAt,'2026-12-20T02:00:01.000Z');
});
test('ignore invalid dates, times, names and nonvideo extensions',()=>{
 for(const [day,name] of [['2026-02-30','A_B_120000.mp4'],['2026-12-20','A_B_250000.mp4'],['2026-12-20','A_B_126000.mp4'],['2026-12-20','not-a-log.mp4'],['2026-12-20','A_B_120000.txt']])assert.equal(row(day,name),null);
});
test('scan skips unrelated, zero and unreadable files but keeps good ones',async()=>{
 const bad={kind:'file',getFile:async()=>{throw Error('denied')}};
 const r=await F.scan(dir([['other',dir([['A_B_010000.mp4',file()]])],['2026-12-20',dir([['A_B_010000.mp4',file()],['C_B_010000.mp4',file(0)],['bad.mp4',file()],['D_B_010000.webm',bad],['note.txt',file()]])]]),C.detect);
 assert.equal(r.rows.length,1);assert.equal(r.skipped,2);assert.equal(r.unreadable,1);
});
test('overlay dedupes by folder + filename and retains accurate existing data',()=>{
 const f=row('2026-12-20','A_B_010000.mp4'),live={...f,id:7,barcode:'A_original',durationSeconds:12,carrier:'DHL',carrierSource:'manual'};
 assert.deepEqual(F.overlay([live],[],[f,f]),[live]);
});
test('overlay revives history row without double count or losing manual metadata',()=>{
 const f=row('2026-12-20','A_B_010000.mp4'),h={...f,id:8,durationSeconds:22,carrier:'DHL',carrierSource:'manual'};
 const [r]=F.overlay([],[h],[f,f]);assert.equal(r.id,8);assert.equal(r.durationSeconds,22);assert.equal(r.carrier,'DHL');assert.equal(r.folderOnly,true);
});
test('same barcode different date or filename is not deduped',()=>{
 const a=row('2026-12-20','A_B_010000.mp4'),b=row('2026-12-21','A_B_010000.mp4'),c=row('2026-12-21','A_B_010001.mp4');
 assert.equal(F.overlay([],[],[a,b,c,a]).length,3);
});
test('read-only fallback if database fails and clear on changing folder',async()=>{
 const root=dir([['2026-12-20',dir([['A_B_010000.mp4',file()]])]]);root.queryPermission=async()=> 'granted';
 let active=root,status='';
 const s=F.create({getRoot:()=>active,open:async()=>{throw Error('quota')},detect:C.detect,status:v=>status=v});
 assert.equal(await s.sync(),true);assert.equal(s.rows().length,1);assert.match(status,/quota/);
 active=null;s.clear();assert.equal(s.rows().length,0);
});
test('automatic sync does not prompt for permission, explicit sync can',async()=>{
 const root=dir([]);root.queryPermission=async()=> 'prompt';let calls=0;root.requestPermission=async()=>{calls++;return 'granted'};
 const s=F.create({getRoot:()=>root,open:()=>{throw Error('unused')},detect:C.detect,status:()=>{}});
 assert.equal(await s.sync(),false);assert.equal(calls,0);assert.equal(await s.sync(true),true);assert.equal(calls,1);
});
function model(liveRows=[],historyRows=[],fail=false){
 const stores={logs:new Map(liveRows.map(r=>[r.id,r])),history:new Map(historyRows.map(r=>[r.id,r]))};
 const open=async()=>({close(){},transaction(){
   const copies={logs:new Map(stores.logs),history:new Map(stores.history)};
   let stopped=false,remaining=2;
   const tx={error:null,abort(){stopped=true;queueMicrotask(()=>tx.onabort?.())},objectStore(name){return {
      getAll(){const r={result:[...copies[name].values()]};queueMicrotask(()=>{r.onsuccess?.();if(--remaining===0&&!stopped){if(fail){tx.error=Error('quota');tx.abort()}else{stores.logs=copies.logs;stores.history=copies.history;tx.oncomplete?.()}}});return r},
      add(row){assert(!copies[name].has(row.id),'no overwrite');copies[name].set(row.id,row)}
   }}};
   return tx;
 }});
 return {stores,open};
}
test('atomic restore adds missing rows once and retains manual history IDs',async()=>{
 const a=row('2026-12-19','A_B_010000.mp4'),b=row('2026-12-20','B_C_010000.mp4'),c=row('2026-12-21','C_D_010000.webm');
 const old={...a,id:5,durationSeconds:25,carrier:'DHL',carrierSource:'manual'},hist={...b,id:20,durationSeconds:15,carrier:'KEX',carrierSource:'manual'};
 const m=model([old],[old,hist]);
 assert.equal(await F.restore(m.open,[a,b,c,c]),2);
 assert.equal(m.stores.logs.size,3);assert.equal(m.stores.history.size,3);
 assert.deepEqual(m.stores.logs.get(5),old);assert.equal(m.stores.logs.get(20).carrier,'KEX');assert.equal(m.stores.logs.get(21).filename,c.filename);
 assert.equal(await F.restore(m.open,[a,b,c]),0);
});
test('transaction abort does not report success or publish partial rows',async()=>{
 const a=row('2026-12-20','A_B_010000.mp4'),m=model([],[],true);
 await assert.rejects(F.restore(m.open,[a]),/quota/);assert.equal(m.stores.logs.size,0);assert.equal(m.stores.history.size,0);
});
test('in-memory fallback preserves duration and manual choice for newly saved video',async()=>{
 const r=row('2026-12-20','A_B_010000.mp4'),root=dir([['2026-12-20',dir([[r.filename,file()]])]]);root.queryPermission=async()=> 'granted';
 const s=F.create({getRoot:()=>root,open:async()=>{throw Error('quota')},detect:C.detect,status:()=>{}});
 s.remember({...r,durationSeconds:25,carrier:'KEX',carrierSource:'manual'});
 await s.sync();assert.equal(s.rows()[0].durationSeconds,25);assert.equal(s.rows()[0].carrier,'KEX');
});
