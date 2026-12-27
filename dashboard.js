const {carrierNames,carrierOf}=CarrierDetection;
const $=id=>document.getElementById(id),DB="pack-v14",STORE="logs",HANDLES="handles";let root;
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2500)}
function fmt(s){if(s==null||!Number.isFinite(Number(s)))return "—";s=Math.floor(s||0);return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}
const db=FolderSync.openDB;
const folderSync=FolderSync.create({getRoot:()=>root,open:db,detect:CarrierDetection.detect,status:t=>$("syncStatus").textContent=t});
async function recordsWithFolder(){
 let live=[],history=[];
 try{({live,history}=await readRecords());$("dbStatus").textContent=""}
 catch(e){$("dbStatus").textContent="อ่านฐานข้อมูลไม่ได้: "+e.message+" • แสดงไฟล์จาก Folder โดยตรง";
   const f=folderSync.rows().map(r=>({...r,id:"folder:"+FolderSync.key(r),folderOnly:true}));return {live:f,history:[]};
 }
 return {live:FolderSync.overlay(live,history,folderSync.rows()),history};
}
async function syncDashboard(prompt=false){await folderSync.sync(prompt);await refreshDashboard()}
// Read both stores in a single transaction: no partial view if a recording commits mid-refresh.
async function readRecords(){
 const conn=await db();
 try{return await new Promise((ok,no)=>{
  const tx=conn.transaction([STORE,"history"],"readonly");
  const live=tx.objectStore(STORE).getAll(),history=tx.objectStore("history").getAll();
  tx.oncomplete=()=>ok({live:live.result||[],history:history.result||[]});
  tx.onabort=()=>no(tx.error||new Error("อ่านรายการไม่สำเร็จ"));tx.onerror=()=>no(tx.error||new Error("อ่านรายการไม่สำเร็จ"));
 })}finally{conn.close()}
}
function mergeRecords(live,history){
 const merged=new Map(history.map(row=>[row.id,{...row}]));
 for(const row of live){
  const old=merged.get(row.id);
  // Latest live metadata wins; retain explicit historical manual classification if needed.
  const combined={...old,...row};
  if(old?.carrierSource==="manual"&&row.carrierSource!=="manual"){combined.carrier=old.carrier;combined.carrierSource="manual";combined.carrierCandidate=""}
  merged.set(row.id,combined);
 }
 return [...merged.values()];
}
async function saveManualCarrier(id,selected){
 const conn=await db();
 try{await new Promise((ok,no)=>{
  const tx=conn.transaction([STORE,"history"],"readwrite");
  const s=tx.objectStore(STORE),h=tx.objectStore("history"),lr=s.get(id),hr=h.get(id);
  let ready=0;
  function update(){
   if(++ready!==2)return;
   if(!lr.result&&!hr.result){tx.abort();return}
   const patch={carrier:selected,carrierSource:"manual",carrierCandidate:""};
   h.put({...hr.result,...lr.result,...patch});
   if(lr.result)s.put({...lr.result,...patch});
  }
  lr.onsuccess=update;hr.onsuccess=update;
  tx.oncomplete=ok;tx.onabort=()=>no(tx.error||new Error("ไม่พบรายการหรือบันทึกไม่สำเร็จ"));tx.onerror=()=>no(tx.error||new Error("บันทึกไม่สำเร็จ"));
 })}finally{conn.close()}
}
async function dbRequest(store,mode,action){
 const d=await db();try{return await new Promise((ok,no)=>{const t=d.transaction(store,mode),r=action(t.objectStore(store));t.oncomplete=()=>ok(r.result);t.onabort=()=>no(t.error||new Error("Database transaction aborted"));t.onerror=()=>no(t.error)})}finally{d.close()}
}
const get=(s,k)=>dbRequest(s,"readonly",o=>o.get(k));
const put=(s,v)=>dbRequest(s,"readwrite",o=>o.put(v));
async function permission(){if(!root)return false;let p=await root.queryPermission({mode:"read"});if(p==="granted")return true;return await root.requestPermission({mode:"read"})==="granted"}
function localDay(iso){let d=new Date(iso),z=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())}
function todayLocal(){let d=new Date(),z=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())}
async function play(x){try{if(!root||!await permission())return toast("กรุณาเลือกโฟลเดอร์วิดีโอ");let dir=await root.getDirectoryHandle(x.folder),fh=await dir.getFileHandle(x.filename),f=await fh.getFile(),u=URL.createObjectURL(f);window.open(u,"_blank");setTimeout(()=>URL.revokeObjectURL(u),60000)}catch(e){toast("เปิดวิดีโอไม่ได้: "+e.message)}}
const carriers=carrierNames;
function dayOffset(day,n){const d=new Date(day+"T12:00:00");d.setDate(d.getDate()+n);return localDay(d)}
let renderSequence=0,searchTimer;
async function render(){
 const sequence=++renderSequence;
 const day=$("dashDate").value||todayLocal(),{live,history}=await recordsWithFolder(),logs=mergeRecords(live,history),daily=logs.filter(x=>localDay(x.createdAt)===day);
 if(sequence!==renderSequence)return;
 $("dashCount").textContent=daily.length;$("monthCount").textContent=logs.filter(x=>localDay(x.createdAt).slice(0,7)===day.slice(0,7)).length;$("dashDuration").textContent=fmt(daily.reduce((s,x)=>s+(Number.isFinite(x.durationSeconds)?x.durationSeconds:0),0));
 const carrierCounts=new Map();for(const x of daily){const name=carrierOf(x);carrierCounts.set(name,(carrierCounts.get(name)||0)+1)}
 const summary=$("carrierSummary");summary.replaceChildren();
 for(const name of carriers){const box=document.createElement("div");box.className="carrier-summary-card";box.dataset.carrier=name;box.style.cssText="padding:12px;border:1px solid #dce2e8;border-radius:8px";const label=document.createElement("div"),count=document.createElement("strong");label.textContent=name;count.textContent=carrierCounts.get(name)||0;count.style.fontSize="24px";box.append(label,count);summary.append(box)}
 const trend=$("dailyTrend");trend.replaceChildren();const days=Array.from({length:7},(_,i)=>dayOffset(day,i-6));const counts=days.map(d=>logs.filter(x=>localDay(x.createdAt)===d).length),max=Math.max(1,...counts);
 days.forEach((d,i)=>{const row=document.createElement("div"),label=document.createElement("span"),bar=document.createElement("div"),count=document.createElement("span");row.style.cssText="display:grid;grid-template-columns:100px 1fr 50px;gap:8px;align-items:center;margin:6px 0";label.textContent=d;bar.style.cssText="height:14px;background:#3277bb;border-radius:4px;width:"+counts[i]/max*100+"%";count.textContent=counts[i];row.append(label,bar,count);trend.append(row)});
 const query=$("videoSearch").value.trim().toLowerCase(),allDates=!!query&&$("searchScope").value!=="day",filter=$("carrierFilter").value;
 const pool=allDates?logs:daily;
 const rows=pool.filter(x=>(!filter||carrierOf(x)===filter)&&(!query||[x.barcode,x.worker,x.filename].some(v=>String(v??"").toLowerCase().includes(query)))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||(b.id-a.id));
 const liveById=new Map(live.map(x=>[x.id,x]));
 $("searchResultCount").textContent="พบ "+rows.length+" รายการ • "+(allDates?"ทุกวันที่มีประวัติ":day);
 $("dashRows").replaceChildren();$("dashEmpty").hidden=rows.length>0;$("dashEmpty").textContent=query?"ไม่พบวิดีโอที่ตรงกับการค้นหา":"ไม่พบรายการในวันที่เลือก";
 for(const x of rows){const r=document.createElement("div");r.className="dashrow";const t=document.createElement("div");t.textContent=new Date(x.createdAt).toLocaleString("th-TH",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"});const cell=document.createElement("div"),l=document.createElement("button");l.className="barcode-link";l.textContent=x.barcode;l.disabled=!liveById.has(x.id);l.onclick=()=>{if(!l.disabled)play(liveById.get(x.id))};if(l.disabled)l.title="ไฟล์ถูกลบหรือไม่มี Packing Log";const select=document.createElement("select");select.style.cssText="display:block;max-width:100%;margin-top:5px";select.setAttribute("aria-label","ขนส่ง "+x.barcode);for(const name of carriers)select.add(new Option(name,name));const result=CarrierDetection.resultFor(x);select.value=result.carrier;select.disabled=!!x.folderOnly;const hint=document.createElement("small");hint.className="carrier-hint";hint.dataset.carrier=result.carrier;hint.dataset.source=result.source;hint.textContent=CarrierDetection.hint(result);select.onchange=async()=>{select.disabled=true;const selected=select.value;try{await saveManualCarrier(x.id,selected);await refreshDashboard()}catch(e){toast("บันทึกขนส่งไม่ได้: "+e.message);select.value=carrierOf(x);select.disabled=false}};cell.append(l,select,hint);if(x.recoveredFromFolder){const note=document.createElement("small");note.className="video-unavailable";note.textContent="กู้จาก Folder"+(x.folderOnly?" • ยังไม่ได้บันทึก Log":"");cell.append(note)}if(l.disabled){const unavailable=document.createElement("small");unavailable.className="video-unavailable";unavailable.textContent="ไม่มีไฟล์ใน Packing Log";cell.append(unavailable)}const w=document.createElement("div"),d=document.createElement("div");w.textContent=x.worker||"-";d.textContent=fmt(x.durationSeconds);r.append(t,cell,w,d);$("dashRows").append(r)}
 $("lastUpdated").textContent="อัปเดตล่าสุด "+new Date().toLocaleTimeString("th-TH");
}
for(const name of carriers)$("carrierFilter").add(new Option(name,name));
async function refreshDashboard(){try{await render()}catch(e){$("lastUpdated").textContent="อัปเดตไม่สำเร็จ: "+e.message;toast(e.message)}}
$("carrierFilter").onchange=refreshDashboard;$("refreshDash").onclick=()=>syncDashboard();$("syncFolder").onclick=()=>syncDashboard(true);
$("searchScope").onchange=refreshDashboard;
$("videoSearch").oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(refreshDashboard,150)};
$("clearVideoSearch").onclick=()=>{clearTimeout(searchTimer);$("videoSearch").value="";$("videoSearch").focus();return refreshDashboard()};
window.addEventListener("focus",refreshDashboard);
// Periodic refresh while visible, without interrupting manual carrier selection.
setInterval(()=>{if(document.hidden||document.activeElement?.closest?.("#dashRows select"))return;refreshDashboard()},10000);
setInterval(()=>{if(root&&!document.hidden&&!document.activeElement?.closest?.("#dashRows select"))syncDashboard().catch(console.error)},60000);
$("folderBtn").onclick=async()=>{try{
 root=await showDirectoryPicker({mode:"readwrite"});folderSync.clear();$("folderStatus").textContent="FOLDER: "+root.name;
 try{await put(HANDLES,{key:"root",handle:root})}catch(e){toast("เลือกโฟลเดอร์ได้ แต่จำค่าไม่ได้: "+e.message)}
 await syncDashboard();
 }catch(e){if(e.name!=="AbortError")toast("เลือกโฟลเดอร์ไม่สำเร็จ: "+e.message)}};
$("dashDate").value=todayLocal();$("dashDate").onchange=refreshDashboard;
(async()=>{try{let h=await get(HANDLES,"root");if(h?.handle){root=h.handle;$("folderStatus").textContent="FOLDER: "+root.name}}catch(e){toast("อ่านโฟลเดอร์เดิมไม่ได้: "+e.message)}await refreshDashboard();if(root)await syncDashboard()})().catch(console.error);
$("exportCsv").onclick=async()=>{try{const day=$("dashDate").value||todayLocal(),{live,history}=await recordsWithFolder(),logs=mergeRecords(live,history).filter(x=>localDay(x.createdAt).slice(0,7)===day.slice(0,7));const quote=v=>'"'+String(v??"").replace(/^[=+@\-\t\r\n]/,"'$&").replace(/"/g,'""')+'"';const lines=[["Date","Carrier","Videos"]];const counts=new Map();for(const x of logs){const key=localDay(x.createdAt)+"|"+carrierOf(x);counts.set(key,(counts.get(key)||0)+1)}for(const [key,n] of [...counts].sort())lines.push([...key.split("|"),n]);const url=URL.createObjectURL(new Blob(["\ufeff"+lines.map(r=>r.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="packing-"+day.slice(0,7)+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){toast(e.message)}};

