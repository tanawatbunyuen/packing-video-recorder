const {carrierNames,carrierOf}=CarrierDetection;
const $=id=>document.getElementById(id),DB="packing-lan-v1",STORE="logs",HANDLES="handles";let root;
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2500)}
function fmt(s){s=Math.floor(s||0);return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}
function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,3);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains("logs"))d.createObjectStore("logs",{keyPath:"id",autoIncrement:true});if(!d.objectStoreNames.contains("handles"))d.createObjectStore("handles",{keyPath:"key"});if(!d.objectStoreNames.contains("prefs"))d.createObjectStore("prefs",{keyPath:"key"});if(!d.objectStoreNames.contains("history")){const history=d.createObjectStore("history",{keyPath:"id"});const cursor=r.transaction.objectStore("logs").openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){history.put({...c.value,carrier:carrierOf(c.value)});c.continue()}}}};r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};r.onerror=()=>no(r.error);r.onblocked=()=>no(new Error("กรุณาปิดแท็บ Packing/Dashboard อื่นแล้วลองใหม่"))})}
let sharedFlight=null,sharedFlightRoot=null,sharedWarnings=0,sharedRows=[];
async function readRecords(){
 if(!root){sharedRows=[];sharedWarnings=0;return {live:[],history:[]}}
 const selected=root;
 if(sharedFlight&&sharedFlightRoot===selected)return sharedFlight;
 sharedFlightRoot=selected;
 const p=LanStore.list(selected).then(({records,warnings})=>{if(root===selected){sharedRows=records;sharedWarnings=warnings}return {live:records,history:[]}}).finally(()=>{if(sharedFlight===p){sharedFlight=null;sharedFlightRoot=null}});
 sharedFlight=p;return p;
}
function mergeRecords(live,history){return live}
async function saveManualCarrier(id,selected){const r=sharedRows.find(x=>x.id===id);if(!r)throw Error("ไม่พบรายการ");return LanStore.updateCarrier(root,r,selected)}
async function get(s,k){let d=await db();try{return await new Promise((ok,no)=>{let t=d.transaction(s),r=t.objectStore(s).get(k);t.oncomplete=()=>ok(r.result);t.onabort=()=>no(t.error||Error("Transaction aborted"));t.onerror=()=>no(t.error)})}finally{d.close()}}
async function put(s,v){let d=await db();try{return await new Promise((ok,no)=>{let t=d.transaction(s,"readwrite");t.objectStore(s).put(v);t.oncomplete=ok;t.onabort=()=>no(t.error||Error("Transaction aborted"));t.onerror=()=>no(t.error)})}finally{d.close()}}
async function permission(){if(!root)return false;let p=await root.queryPermission({mode:"readwrite"});if(p==="granted")return true;return await root.requestPermission({mode:"readwrite"})==="granted"}
function localDay(iso){let d=new Date(iso),z=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())}
function todayLocal(){let d=new Date(),z=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())}
async function play(x){try{if(!root||!await permission())return toast("กรุณาเลือกโฟลเดอร์วิดีโอ");let f=await LanStore.file(root,x),u=URL.createObjectURL(f);const v=$("playback");if(v.src.startsWith("blob:"))URL.revokeObjectURL(v.src);v.src=u;$("videoDialog").showModal()}catch(e){toast("เปิดวิดีโอไม่ได้: "+e.message)}}
$("closeVideo").onclick=()=>$("videoDialog").close();$("videoDialog").addEventListener("close",()=>{const v=$("playback");v.pause();if(v.src.startsWith("blob:"))URL.revokeObjectURL(v.src);v.removeAttribute("src");v.load()});
const carriers=carrierNames;
function dayOffset(day,n){const d=new Date(day+"T12:00:00");d.setDate(d.getDate()+n);return localDay(d)}
let renderSequence=0,searchTimer;
async function render(){
 const sequence=++renderSequence;
 const day=$("dashDate").value||todayLocal(),{live,history}=await readRecords(),logs=mergeRecords(live,history),daily=logs.filter(x=>x.folder===day);
 if(sequence!==renderSequence)return;
 const stationFilter=$("stationFilter"),chosen=stationFilter.value;stationFilter.replaceChildren(new Option("ทุกเครื่อง",""));const stations=[...new Set(logs.map(x=>x.station))].sort();for(const station of stations)stationFilter.add(new Option(station,station));if(stations.includes(chosen))stationFilter.value=chosen;
 const stationSummary=$("stationSummary");stationSummary.replaceChildren();for(const station of stations){const line=document.createElement("div");line.textContent=station+" • "+daily.filter(x=>x.station===station).length+" วิดีโอ";stationSummary.append(line)}
 $("dashCount").textContent=daily.length;$("monthCount").textContent=logs.filter(x=>x.folder.slice(0,7)===day.slice(0,7)).length;$("dashDuration").textContent=fmt(daily.reduce((s,x)=>s+(x.durationSeconds||0),0));
 const carrierCounts=new Map();for(const x of daily){const name=carrierOf(x);carrierCounts.set(name,(carrierCounts.get(name)||0)+1)}
 const summary=$("carrierSummary");summary.replaceChildren();
 for(const name of carriers){const box=document.createElement("div");box.className="carrier-summary-card";box.dataset.carrier=name;box.style.cssText="padding:12px;border:1px solid #dce2e8;border-radius:8px";const label=document.createElement("div"),count=document.createElement("strong");label.textContent=name;count.textContent=carrierCounts.get(name)||0;count.style.fontSize="24px";box.append(label,count);summary.append(box)}
 const trend=$("dailyTrend");trend.replaceChildren();const days=Array.from({length:7},(_,i)=>dayOffset(day,i-6));const counts=days.map(d=>logs.filter(x=>x.folder===d).length),max=Math.max(1,...counts);
 days.forEach((d,i)=>{const row=document.createElement("div"),label=document.createElement("span"),bar=document.createElement("div"),count=document.createElement("span");row.style.cssText="display:grid;grid-template-columns:100px 1fr 50px;gap:8px;align-items:center;margin:6px 0";label.textContent=d;bar.style.cssText="height:14px;background:#3277bb;border-radius:4px;width:"+counts[i]/max*100+"%";count.textContent=counts[i];row.append(label,bar,count);trend.append(row)});
 const query=$("videoSearch").value.trim().toLowerCase(),allDates=!!query&&$("searchScope").value!=="day",filter=$("carrierFilter").value,station=$("stationFilter").value;
 const pool=allDates?logs:daily;
 const rows=pool.filter(x=>(!filter||carrierOf(x)===filter)&&(!station||x.station===station)&&(!query||[x.barcode,x.worker,x.filename,x.station].some(v=>String(v??"").toLowerCase().includes(query)))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));
 const liveById=new Map(live.map(x=>[x.id,x]));
 $("searchResultCount").textContent="พบ "+rows.length+" รายการ • "+(allDates?"ทุกวันที่มีประวัติ":day);
 $("dashRows").replaceChildren();$("dashEmpty").hidden=rows.length>0;$("dashEmpty").textContent=query?"ไม่พบวิดีโอที่ตรงกับการค้นหา":"ไม่พบรายการในวันที่เลือก";
 for(const x of rows){const r=document.createElement("div");r.className="dashrow";const t=document.createElement("div");t.textContent=new Date(x.createdAt).toLocaleString("th-TH",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"});const cell=document.createElement("div"),l=document.createElement("button");l.className="barcode-link";l.textContent=x.barcode;l.disabled=!liveById.has(x.id);l.onclick=()=>{if(!l.disabled)play(liveById.get(x.id))};if(l.disabled)l.title="ไฟล์ถูกลบหรือไม่มี Packing Log";const select=document.createElement("select");select.style.cssText="display:block;max-width:100%;margin-top:5px";select.setAttribute("aria-label","ขนส่ง "+x.barcode);for(const name of carriers)select.add(new Option(name,name));const result=CarrierDetection.resultFor(x);select.value=result.carrier;const hint=document.createElement("small");hint.className="carrier-hint";hint.dataset.carrier=result.carrier;hint.dataset.source=result.source;hint.textContent=CarrierDetection.hint(result);select.onchange=async()=>{select.disabled=true;const selected=select.value;try{await saveManualCarrier(x.id,selected);await refreshDashboard()}catch(e){toast("บันทึกขนส่งไม่ได้: "+e.message);select.value=carrierOf(x);select.disabled=false}};cell.append(l,select,hint);if(l.disabled){const unavailable=document.createElement("small");unavailable.className="video-unavailable";unavailable.textContent="ไม่มีไฟล์ใน Packing Log";cell.append(unavailable)}const w=document.createElement("div"),d=document.createElement("div");w.textContent=(x.worker||"-")+" • "+x.station;d.textContent=fmt(x.durationSeconds);r.append(t,cell,w,d);$("dashRows").append(r)}
 $("lastUpdated").textContent=root?"เชื่อมต่อ • อัปเดตล่าสุด "+new Date().toLocaleTimeString("th-TH")+(sharedWarnings?" • ข้าม "+sharedWarnings+" รายการผิดปกติ":""):"กรุณาเลือก Shared Folder";
}
for(const name of carriers)$("carrierFilter").add(new Option(name,name));
async function refreshDashboard(){try{await render()}catch(e){$("lastUpdated").textContent="อัปเดตไม่สำเร็จ: "+e.message;toast(e.message)}}
$("stationFilter").onchange=refreshDashboard;$("carrierFilter").onchange=refreshDashboard;$("refreshDash").onclick=refreshDashboard;
$("searchScope").onchange=refreshDashboard;
$("videoSearch").oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(refreshDashboard,150)};
$("clearVideoSearch").onclick=()=>{clearTimeout(searchTimer);$("videoSearch").value="";$("videoSearch").focus();return refreshDashboard()};
window.addEventListener("focus",refreshDashboard);
// Periodic refresh while visible, without interrupting manual carrier selection.
setInterval(()=>{if(document.hidden||document.activeElement?.closest?.("#dashRows select"))return;refreshDashboard()},10000);
$("folderBtn").onclick=async()=>{try{root=await showDirectoryPicker({mode:"readwrite"});$("folderStatus").textContent="FOLDER: "+root.name;try{await put(HANDLES,{key:"root",handle:root})}catch(e){toast("จำโฟลเดอร์ไม่ได้: "+e.message)}await refreshDashboard()}catch(e){if(e.name!=="AbortError")toast(e.message)}};
$("dashDate").value=todayLocal();$("dashDate").onchange=refreshDashboard;
(async()=>{try{let h=await get(HANDLES,"root");if(h?.handle){root=h.handle;$("folderStatus").textContent="FOLDER: "+root.name}}catch(e){toast("อ่านโฟลเดอร์เดิมไม่ได้: "+e.message)}await refreshDashboard()})();
$("exportCsv").onclick=async()=>{try{const day=$("dashDate").value||todayLocal(),{live,history}=await readRecords(),logs=mergeRecords(live,history).filter(x=>x.folder.slice(0,7)===day.slice(0,7));const quote=v=>'"'+String(v??"").replace(/^[=+@\-\t\r\n]/,"'$&").replace(/"/g,'""')+'"';const lines=[["Date","Carrier","Videos"]];const counts=new Map();for(const x of logs){const key=x.folder+"|"+carrierOf(x);counts.set(key,(counts.get(key)||0)+1)}for(const [key,n] of [...counts].sort())lines.push([...key.split("|"),n]);const url=URL.createObjectURL(new Blob(["\ufeff"+lines.map(r=>r.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="packing-"+day.slice(0,7)+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){toast(e.message)}};
