/* LAN Edition: one immutable recording ID per video, metadata committed after video. */
(function(global){
"use strict";
const SUBDIR="packing-lan-v1", ID=/^[a-f0-9-]{36}$/, DAY=/^\d{4}-\d{2}-\d{2}$/, MAX_JSON=32768;
function valid(record,day,id){
 return !!record&&record.schema===1&&record.id===id&&ID.test(id)&&DAY.test(day)&&record.folder===day&&
 typeof record.filename==="string"&&record.filename.match(/^[a-f0-9-]{36}\.(mp4|webm)$/)&&record.filename.startsWith(id+".")&&
 typeof record.barcode==="string"&&record.barcode.length>0&&record.barcode.length<=256&&
 typeof record.worker==="string"&&record.worker.length<=128&&typeof record.station==="string"&&record.station.length>0&&record.station.length<=80&&
 ID.test(record.stationId)&&typeof record.createdAt==="string"&&Number.isFinite(Date.parse(record.createdAt))&&
 Number.isFinite(record.durationSeconds)&&record.durationSeconds>=0&&Number.isSafeInteger(record.bytes)&&record.bytes>=1024;
}
async function access(root,create=false){
 if(!root)throw Error("กรุณาเลือก Shared Folder");
 if(await root.queryPermission({mode:"readwrite"})!=="granted")throw Error("ไม่ได้รับสิทธิ์ Shared Folder กรุณาเลือกอีกครั้ง");
 return root.getDirectoryHandle(SUBDIR,{create});
}
async function write(dir,name,value){
 const h=await dir.getFileHandle(name,{create:true}),w=await h.createWritable();
 try{await w.write(value);await w.close()}catch(e){try{await w.abort()}catch(_){}throw e}
 return h;
}
async function readMeta(dir,id){
 const f=await (await dir.getFileHandle(id+".json")).getFile();
 if(!f.size){const e=Error("Metadata not committed");e.name="EmptyMetadata";throw e}if(f.size>MAX_JSON)throw Error("Metadata invalid");
 return JSON.parse(await f.text());
}
async function save(root,r,blob){
 if(!valid(r,r.folder,r.id)||blob.size!==r.bytes||!(r.filename.endsWith(".mp4")?blob.type.startsWith("video/mp4"):blob.type.startsWith("video/webm")))throw Error("ข้อมูลวิดีโอไม่ถูกต้อง");
 const base=await access(root,true),dir=await base.getDirectoryHandle(r.folder,{create:true});
 // A retry is idempotent. Never overwrite an already published record.
 let existing;
 try{existing=await readMeta(dir,r.id)}catch(e){if(!["NotFoundError","EmptyMetadata"].includes(e.name))throw e}
 if(existing){if(!valid(existing,r.folder,r.id)||existing.bytes!==r.bytes||existing.stationId!==r.stationId||existing.createdAt!==r.createdAt||existing.barcode!==r.barcode)throw Error("Record ID collision");const f=await (await dir.getFileHandle(r.filename)).getFile();if(f.size!==r.bytes)throw Error("ไฟล์เดิมไม่สมบูรณ์");return existing;}
 const h=await write(dir,r.filename,blob);
 if((await h.getFile()).size!==r.bytes)throw Error("ขนาดไฟล์หลังบันทึกไม่ตรงกัน");
 await write(dir,r.id+".json",JSON.stringify(r));
 return r;
}
async function list(root){
 const base=await access(root,false).catch(e=>{if(e.name==="NotFoundError")return null;throw e});
 const records=[],seen=new Set();let warnings=0;
 if(!base)return {records,warnings};
 for await(const [day,dir] of base.entries()){
  if(dir.kind!=="directory"||!DAY.test(day))continue;
  for await(const [name,h] of dir.entries()){
   if(h.kind!=="file"||!name.endsWith(".json"))continue;
   const id=name.slice(0,-5);if(!ID.test(id)){warnings++;continue}
   try{
    const r=await readMeta(dir,id);
    if(!valid(r,day,id)||seen.has(id)){warnings++;continue}
    const f=await (await dir.getFileHandle(r.filename)).getFile();
    if(f.size!==r.bytes){warnings++;continue}
    records.push(r);seen.add(id);
   }catch(e){if(["NotAllowedError","SecurityError","NotReadableError","InvalidStateError"].includes(e.name))throw e;warnings++}
  }
 }
 records.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));
 return {records,warnings};
}
async function file(root,r){
 if(!valid(r,r.folder,r.id))throw Error("ข้อมูลวิดีโอไม่ถูกต้อง");
 const base=await access(root),dir=await base.getDirectoryHandle(r.folder);
 const f=await (await dir.getFileHandle(r.filename)).getFile();
 if(f.size!==r.bytes)throw Error("วิดีโอไม่สมบูรณ์");
 return f;
}
async function updateCarrier(root,r,carrier){
 const base=await access(root),dir=await base.getDirectoryHandle(r.folder),original=await readMeta(dir,r.id);
 if(!valid(original,r.folder,r.id))throw Error("ไม่พบรายการ");
 const next={...original,carrier,carrierSource:"manual",carrierCandidate:""};
 await write(dir,r.id+".json",JSON.stringify(next));return next;
}
function stationId(){const k="packing-lan-station-id";let id=localStorage.getItem(k);if(!ID.test(id||"")){id=crypto.randomUUID();localStorage.setItem(k,id)}return id}
global.LanStore={SUBDIR,save,list,file,updateCarrier,stationId,valid,check:root=>access(root,true)};
if(typeof module!=="undefined")module.exports=global.LanStore;
})(typeof window!=="undefined"?window:globalThis);
