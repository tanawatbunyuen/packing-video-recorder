// V3.4: reconcile original local video folders with browser metadata.
// Enumeration and recovery never write, rename or delete video files.
const FolderSync=(()=>{
  const key=row=>JSON.stringify([row.folder,row.filename]);
  function parse(folder,filename){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(folder))return null;
    const m=/^([^_]+)_(.+)_(\d{2})(\d{2})(\d{2})\.(mp4|webm)$/i.exec(filename);
    if(!m)return null;
    const [y,mo,d]=folder.split("-").map(Number),hh=Number(m[3]),mm=Number(m[4]),ss=Number(m[5]);
    if(hh>23||mm>59||ss>59)return null;
    const date=new Date(y,mo-1,d,hh,mm,ss);
    if(date.getFullYear()!==y||date.getMonth()!==mo-1||date.getDate()!==d)return null;
    return {barcode:m[1],worker:m[2],folder,filename,createdAt:date.toISOString(),durationSeconds:null,mimeType:"video/"+m[6].toLowerCase(),recoveredFromFolder:true};
  }
  async function scan(root,detect){
    const rows=[];let skipped=0,unreadable=0;
    for await(const [folder,dir] of root.entries()){
      if(dir.kind!=="directory"||!/^\d{4}-\d{2}-\d{2}$/.test(folder))continue;
      try{
        for await(const [filename,handle] of dir.entries()){
          if(handle.kind!=="file"||! /\.(mp4|webm)$/i.test(filename))continue;
          const row=parse(folder,filename);
          if(!row){skipped++;continue}
          try{
            const f=await handle.getFile();
            if(f.size<1024){skipped++;continue}
            const result=detect(row.barcode);
            rows.push({...row,carrier:result.carrier,carrierSource:result.source,carrierCandidate:result.candidate||""});
          }catch(e){unreadable++}
        }
      }catch(e){unreadable++}
    }
    return {rows,skipped,unreadable};
  }
  function matching(live,history){
    const liveKeys=new Map(live.map(r=>[key(r),r])),histKeys=new Map();
    for(const r of history){
      const k=key(r),prev=histKeys.get(k);
      if(!prev||String(r.createdAt)>String(prev.createdAt)||Number(r.id)>Number(prev.id))histKeys.set(k,r);
    }
    return {liveKeys,histKeys};
  }
  // Preserve original metadata and history IDs; the ephemeral ID is never written to IDB.
  function overlay(live,history,files){
    const {liveKeys,histKeys}=matching(live,history),out=[...live];
    for(const file of files){
      const k=key(file);
      if(liveKeys.has(k))continue;
      const old=histKeys.get(k);
      const row=old&&!live.some(r=>r.id===old.id)?{...file,...old,recoveredFromFolder:true,folderOnly:true}:{...file,id:"folder:"+k,folderOnly:true};
      liveKeys.set(k,row);out.push(row);
    }
    return out;
  }
  // Atomic re-index; read both stores inside the same write transaction so concurrent tabs
  // cannot insert duplicate rows. No old metadata is overwritten or removed.
  async function restore(open,files){
    if(!files.length)return 0;
    const conn=await open();
    try{return await new Promise((resolve,reject)=>{
      const tx=conn.transaction(["logs","history"],"readwrite"),logs=tx.objectStore("logs"),hist=tx.objectStore("history");
      const lr=logs.getAll(),hr=hist.getAll();let ready=0,added=0,problem;
      function plan(){
        if(++ready!==2)return;
        try{
          const live=lr.result||[],history=hr.result||[], {liveKeys,histKeys}=matching(live,history);
          const used=new Set(live.map(r=>r.id));let next=0;
          for(const r of [...live,...history])if(Number.isSafeInteger(r.id))next=Math.max(next,r.id);
          for(const file of files){
            const k=key(file);if(liveKeys.has(k))continue;
            const old=histKeys.get(k);
            if(old&&used.has(old.id))continue; // conflicting store IDs: retain folder overlay only
            if(!old&&next>=Number.MAX_SAFE_INTEGER)throw new Error("Database ID limit");
            const id=old?old.id:++next;
            const row=old?{...file,...old,id,recoveredFromFolder:true}:{...file,id};
            delete row.folderOnly;
            logs.add(row);
            if(!old)hist.add(row);
            liveKeys.set(k,row);used.add(id);added++;
          }
        }catch(e){problem=e;try{tx.abort()}catch(_){}}
      }
      lr.onsuccess=plan;hr.onsuccess=plan;
      tx.oncomplete=()=>resolve(added);
      tx.onabort=()=>reject(problem||tx.error||new Error("Recovery transaction aborted"));
      tx.onerror=()=>reject(problem||tx.error||new Error("Recovery transaction failed"));
    })}finally{conn.close()}
  }
  function openDB(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open("pack-v14",4);let rejected=false;
      req.onupgradeneeded=()=>{
        const d=req.result;
        if(!d.objectStoreNames.contains("logs"))d.createObjectStore("logs",{keyPath:"id",autoIncrement:true});
        if(!d.objectStoreNames.contains("handles"))d.createObjectStore("handles",{keyPath:"key"});
        if(!d.objectStoreNames.contains("prefs"))d.createObjectStore("prefs",{keyPath:"key"});
        if(!d.objectStoreNames.contains("history")){
          const hist=d.createObjectStore("history",{keyPath:"id"});
          const cursor=req.transaction.objectStore("logs").openCursor();
          cursor.onsuccess=()=>{const c=cursor.result;if(c){hist.put(c.value);c.continue()}};
        }
      };
      req.onsuccess=()=>{const d=req.result;d.onversionchange=()=>d.close();if(rejected)d.close();else resolve(d)};
      req.onerror=()=>{rejected=true;reject(req.error)};
      req.onblocked=()=>{rejected=true;reject(new Error("กรุณาปิดแท็บ Packing/Dashboard รุ่นเก่า แล้วเปิดใหม่"))};
    });
  }
  function create({getRoot,open,detect,status}){
    let snapshot=[],source=null,busy=null,epoch=0;const pending=new Map();
    function clear(){epoch++;snapshot=[];source=null;busy=null;pending.clear()}
    function rows(){return source===getRoot()?snapshot:[]}
    async function sync(prompt=false){
      if(busy)return busy;
      const root=getRoot(),token=epoch;
      if(!root){status("เลือกโฟลเดอร์วิดีโอเดิมเพื่อกู้รายการ");return false}
      const task=(async()=>{
        try{
          let p=await root.queryPermission({mode:"read"});
          if(p!=="granted"&&prompt)p=await root.requestPermission({mode:"read"});
          if(p!=="granted"){status("กด Sync Folder เพื่ออนุญาตอ่านโฟลเดอร์");return false}
          status("กำลังตรวจสอบไฟล์ในโฟลเดอร์...");
          const result=await scan(root,detect);
          if(token!==epoch||root!==getRoot())return false;
          snapshot=result.rows.map(r=>pending.get(key(r))||r);source=root;
          let added=0,err="";
          try{added=await restore(open,snapshot);pending.clear()}catch(e){err=e.message||e.name||String(e)}
          if(token!==epoch||root!==getRoot())return false;
          status("พบไฟล์ "+snapshot.length+" รายการ • กู้ Log "+added+" รายการ"+
            (result.skipped?" • ข้ามไฟล์ไม่ตรงรูปแบบ/เล็กเกินไป "+result.skipped:"")+
            (result.unreadable?" • อ่านไม่ได้ "+result.unreadable:"")+
            (err?" • แสดงจาก Folder โดยตรง (บันทึกฐานข้อมูลไม่ได้: "+err+")":""));
          return true;
        }catch(e){if(token===epoch)status("อ่าน Folder ไม่สำเร็จ: "+(e.message||e.name));return false}
      })();
      busy=task;
      try{return await task}finally{if(busy===task)busy=null}
    }
    // Remove a deleted file from the cached read-only listing immediately.
    function forget(row){pending.delete(key(row));snapshot=snapshot.filter(r=>key(r)!==key(row))}
    function remember(row){const saved={...row,recoveredFromFolder:true};pending.set(key(row),saved);if(source!==getRoot()){snapshot=[];source=getRoot()}forgetSnapshot(saved)}
    function forgetSnapshot(row){snapshot=snapshot.filter(r=>key(r)!==key(row));snapshot.push(row)}
    return {sync,rows,clear,forget,remember};
  }
  return {key,parse,scan,overlay,restore,openDB,create};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=FolderSync;
