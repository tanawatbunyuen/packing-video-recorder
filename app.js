const {carrierNames,carrierOf}=CarrierDetection;
const $=id=>document.getElementById(id);let stream,recorder,chunks=[],active="",packer="",started=0,timer,root,recordingError="",stopping=false;
const DB="pack-v14",STORE="logs",HANDLES="handles",PREFS="prefs";
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2500)}
// A keyboard-wedge scanner sends keystrokes to the focused element.
function focusBarcode(){if(!document.querySelector(".modal"))$("barcode").focus({preventScroll:true})}
function fmt(s){s=Math.floor(s);return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}
function safe(s){return s.replace(/[^A-Za-z0-9ก-๙._-]+/g,"_").slice(0,100)}
function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,3);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains("logs"))d.createObjectStore("logs",{keyPath:"id",autoIncrement:true});if(!d.objectStoreNames.contains("handles"))d.createObjectStore("handles",{keyPath:"key"});if(!d.objectStoreNames.contains("prefs"))d.createObjectStore("prefs",{keyPath:"key"});if(!d.objectStoreNames.contains("history")){const history=d.createObjectStore("history",{keyPath:"id"});const cursor=r.transaction.objectStore("logs").openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){history.put({...c.value,carrier:carrierOf(c.value)});c.continue()}}}};r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};r.onerror=()=>no(r.error);r.onblocked=()=>no(new Error("กรุณาปิดแท็บ Packing/Dashboard อื่นแล้วลองใหม่"))})}
async function put(s,v,add=false){let d=await db();return new Promise((ok,no)=>{let t=d.transaction(s,"readwrite"),r=add?t.objectStore(s).add(v):t.objectStore(s).put(v);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function get(s,k){let d=await db();return new Promise((ok,no)=>{let r=d.transaction(s).objectStore(s).get(k);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function all(){let d=await db();return new Promise((ok,no)=>{let r=d.transaction(STORE).objectStore(STORE).getAll();r.onsuccess=()=>ok(r.result||[]);r.onerror=()=>no(r.error)})}
async function del(id){let d=await db();return new Promise((ok,no)=>{let t=d.transaction(STORE,"readwrite");t.objectStore(STORE).delete(id);t.oncomplete=ok;t.onerror=()=>no(t.error)})}
async function permission(){if(!root)return false;try{let p=await root.queryPermission({mode:"readwrite"});if(p==="granted")return true;return await root.requestPermission({mode:"readwrite"})==="granted"}catch(e){console.error("Folder permission failed:",e);toast("ไม่สามารถเข้าถึงโฟลเดอร์: "+(e.message||e.name));return false}}
$("workerBtn").onclick=async()=>{let n=$("worker").value.trim();if(!n)return toast("กรุณาพิมพ์ชื่อพนักงาน");packer=n;$("currentWorker").textContent=n;$("workerStatus").textContent="ผู้แพ็ก: "+n;await put(PREFS,{key:"worker",value:n});focusBarcode()}
$("folderBtn").onclick=async()=>{
  try{
    if(typeof window.showDirectoryPicker!=="function"){toast("เบราว์เซอร์ไม่รองรับการเลือกโฟลเดอร์ กรุณาใช้ Chrome/Edge ผ่าน HTTPS");return}
    const selected=await window.showDirectoryPicker({mode:"readwrite"});
    root=selected;
    $("folderStatus").textContent="FOLDER: "+selected.name;
    toast("เลือกโฟลเดอร์ "+selected.name+" สำเร็จ");
    try{await put(HANDLES,{key:"root",handle:selected})}
    catch(e){console.error("Folder preference save failed:",e);toast("เลือกโฟลเดอร์สำเร็จ แต่จำค่าไม่ได้: "+(e.message||e.name))}
    focusBarcode();
  }catch(e){
    if(e.name==="AbortError")return;
    console.error("Folder selection failed:",e);
    toast("เลือกโฟลเดอร์ไม่สำเร็จ: "+(e.message||e.name||e));
  }
}
const QUALITY={480:{w:854,h:480,b:800000},720:{w:1280,h:720,b:1500000},1080:{w:1920,h:1080,b:3000000}};
function selectedQuality(){return QUALITY[$("quality").value]||QUALITY[720]}
function cameraLive(){return !!stream&&stream.getVideoTracks().some(t=>t.readyState==="live"&&!t.muted)}
let cameraWanted=false,cameraOpening=false,cameraRecovery=false,lastFrameAt=0,lastFrameTime=-1,lastFrameCheck=0,healthBusy=false;
function cameraFrameFresh(){
 const v=$("preview"),now=Date.now();
 if(v.readyState<2||v.videoWidth===0||v.videoHeight===0)return false;
 if(v.currentTime>lastFrameTime+0.02){lastFrameTime=v.currentTime;lastFrameAt=now}
 return now-lastFrameAt<12000;
}
async function recoverCamera(reason){
 if(cameraRecovery||cameraOpening||!cameraWanted||recorder||stopping)return;
 cameraRecovery=true;$("cameraStatus").textContent="CAMERA RECOVERING";$("state").textContent="RECOVERING";
 toast("กำลังเชื่อมต่อกล้องใหม่: "+reason);
 try{
  const ok=await openCamera();
  if(ok&&cameraLive()){lastFrameAt=Date.now();lastFrameTime=-1;$("state").textContent="IDLE";toast("เชื่อมต่อกล้องใหม่สำเร็จ")}
  else{$("state").textContent="CAMERA ERROR";toast("เชื่อมต่อกล้องไม่ได้ กรุณาตรวจสอบ USB/กล้อง")}
 }finally{cameraRecovery=false}
}
setInterval(async()=>{
 if(healthBusy||!cameraWanted||cameraOpening||cameraRecovery)return;
 healthBusy=true;
 try{
  if(recorder||stopping){
   if(recorder?.state==="recording"&&(!cameraLive()||!cameraFrameFresh())){
    $("cameraStatus").textContent="CAMERA NO SIGNAL";$("state").textContent="CAMERA ERROR";
    // Never restart a camera while recording: preserve recorder and let operator stop/save.
   }
  }else if(!cameraLive()||!cameraFrameFresh())await recoverCamera("ไม่มีภาพจากกล้อง");
 }catch(e){console.error("Camera health check failed",e)}finally{healthBusy=false}
},5000);
async function openCamera(){if(cameraOpening)return false;cameraOpening=true;try{if(stream)stream.getTracks().forEach(t=>t.stop());let q=selectedQuality();stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:q.w},height:{ideal:q.h},frameRate:{ideal:30}},audio:false});$("preview").srcObject=stream;lastFrameAt=Date.now();lastFrameTime=-1;stream.getVideoTracks().forEach(t=>{t.onended=()=>{$("cameraStatus").textContent="CAMERA DISCONNECTED";toast("กล้องถูกตัดการเชื่อมต่อ กรุณาตรวจสอบกล้อง")};t.onmute=()=>{$("cameraStatus").textContent="CAMERA NO SIGNAL";toast("กล้องหยุดส่งภาพ กรุณาตรวจสอบกล้อง")}});await $("preview").play().catch(()=>{});$("cameraStatus").textContent="CAMERA ON • "+$("quality").value+"p";$("cameraBtn").textContent="ปิดกล้อง";$("quality").disabled=false;focusBarcode();return true}catch(e){stream=null;toast("เปิดกล้องไม่ได้: "+e.message);return false}finally{cameraOpening=false}}
function closeCamera(){cameraWanted=false;if(recorder&&recorder.state==="recording"){toast("ปิดกล้องไม่ได้ขณะกำลังบันทึก");return false}if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}$("preview").srcObject=null;$("cameraStatus").textContent="CAMERA OFF";$("cameraBtn").textContent="เปิดกล้อง";focusBarcode();return true}
$("cameraBtn").onclick=async()=>{if(stream){closeCamera()}else{cameraWanted=true;await openCamera()}}
$("quality").onchange=async()=>{try{if(recorder&&recorder.state==="recording"){toast("เปลี่ยนคุณภาพไม่ได้ขณะกำลังบันทึก");return}await put(PREFS,{key:"quality",value:$("quality").value});if(stream){closeCamera();cameraWanted=true;await openCamera()}else{$("cameraStatus").textContent="CAMERA OFF • "+$("quality").value+"p"}}catch(e){toast("เปลี่ยนคุณภาพไม่ได้: "+e.message)}finally{focusBarcode()}}
let activeCarrier=null;
function showPackingCarrier(result){
  activeCarrier=result;
  $("packingCarrier").value=result?.carrier||"ไม่ทราบ";
  const hint=$("carrierHint");
  hint.textContent=result?CarrierDetection.hint(result):"พร้อมตรวจจับขนส่ง";
  hint.dataset.carrier=result?.carrier||"ไม่ทราบ";
  hint.dataset.source=result?.source||"idle";
}
async function start(code){
 if(!packer)return toast("กรุณาระบุชื่อพนักงานก่อน");
 if(!root)return toast("กรุณาเลือกโฟลเดอร์ก่อน");
 if(!await permission())return toast("ไม่ได้รับสิทธิ์โฟลเดอร์");
 if(!cameraLive()){cameraWanted=true;const opened=await openCamera();if(!opened||!cameraLive())return toast("กล้องไม่พร้อม กรุณาตรวจสอบภาพ Preview")}
 const prior=(await all()).find(x=>x.barcode.toLowerCase()===code.toLowerCase());
 if(prior)return toast("Order นี้เคยบันทึกแล้ว หากต้องการอัดใหม่ให้ลบวิดีโอเดิมก่อน");
 if(typeof MediaRecorder==="undefined")return toast("Browser ไม่รองรับ MediaRecorder");
 const q=selectedQuality();chunks=[];recordingError="";
 let next;for(const mime of recordingFormats()){try{next=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:q.b});break}catch(e){console.warn("Unsupported recorder format",mime,e)}}
 if(!next)return toast("Browser ไม่รองรับรูปแบบวิดีโอ");
 $("formatStatus").textContent=next.mimeType.startsWith("video/mp4")?"MP4":"WebM (สำรอง)";
 next.ondataavailable=e=>{if(e.data&&e.data.size>0)chunks.push(e.data)};
 next.onerror=e=>{recordingError=e.error?.message||"MediaRecorder error";console.error("Recorder error",e);toast("บันทึกวิดีโอมีปัญหา: "+recordingError)};
 next.start(1000);showPackingCarrier(CarrierDetection.detect(code));$("packingCarrier").disabled=false;recorder=next;active=code;started=Date.now();
 $("quality").disabled=true;$("order").textContent=code;$("rec").hidden=false;$("stopBtn").disabled=false;$("state").textContent="RECORDING";
 clearInterval(timer);timer=setInterval(()=>{if(recorder?.state==="recording"&&!cameraLive()){$("cameraStatus").textContent="CAMERA NO SIGNAL";$("state").textContent="CAMERA ERROR";} $("timer").textContent=fmt((Date.now()-started)/1000)},500);
}
async function stop(){
 if(stopping||!recorder)return;
 stopping=true;const current=recorder,code=active,worker=packer,dur=(Date.now()-started)/1000,carrier=$("packingCarrier").value,carrierSource=activeCarrier?.source||"unknown",carrierCandidate=activeCarrier?.candidate||"";
 $("state").textContent="SAVING";$("stopBtn").disabled=true;$("packingCarrier").disabled=true;
 try{
  if(current.state==="recording"){
   try{current.requestData()}catch(e){console.warn("requestData failed",e)}
   await Promise.race([
    new Promise((resolve,reject)=>{current.addEventListener("stop",resolve,{once:true});try{current.stop()}catch(e){reject(e)}}),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error("Recorder stop timeout (10s)")),10000))
   ]);
  }
  if(recordingError)throw new Error(recordingError);
  const actualType=chunks.find(x=>x.type)?.type||current.mimeType;
  if(!/^video\/(mp4|webm)(;|$)/i.test(actualType))throw new Error("Unknown video format");
  const ext=actualType.toLowerCase().startsWith("video/mp4")?"mp4":"webm";
  const blob=new Blob(chunks,{type:actualType});
  if(blob.size<1024)throw new Error("วิดีโอว่างหรือข้อมูลน้อยผิดปกติ กรุณาตรวจสอบกล้อง");
  const d=new Date(),z=n=>String(n).padStart(2,"0"),day=`${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`,tm=`${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
  const filename=`${safe(code)}_${safe(worker)}_${tm}.${ext}`;
  const dir=await root.getDirectoryHandle(day,{create:true}),fh=await dir.getFileHandle(filename,{create:true}),w=await fh.createWritable();
  try{await w.write(blob);await w.close()}catch(e){try{await w.abort()}catch(_){}throw e}
  await saveRecordingLog({barcode:code,worker,folder:day,filename,createdAt:d.toISOString(),durationSeconds:dur,mimeType:actualType,carrier,carrierSource,carrierCandidate});
  toast("บันทึก "+code+" แล้ว ("+Math.round(blob.size/1024)+" KB)");
 }catch(e){
  console.error("Save recording failed",e);$("state").textContent="SAVE ERROR";toast("บันทึกไม่สำเร็จ: "+(e.message||e.name));
  // Preserve any captured chunks in memory until next recording; do not claim a successful save.
  if(current.state==="recording")try{current.stop()}catch(_){}
 }finally{
  clearInterval(timer);recorder=null;active="";$("quality").disabled=false;$("rec").hidden=true;$("stopBtn").disabled=true;$("order").textContent="-";stopping=false;showPackingCarrier(null);
  if($("state").textContent!=="SAVE ERROR")$("state").textContent="IDLE";if(cameraWanted&&!cameraLive())setTimeout(()=>recoverCamera("หลังบันทึกเสร็จ"),500);
  try{await render()}catch(e){console.error("Log refresh failed",e)}
  focusBarcode();
 }
}
$("stopBtn").onclick=stop;
let scanBusy=false;
async function submitBarcode(){
  if(document.querySelector(".modal"))return;
  const field=$("barcode"),code=field.value.trim();
  if(scanBusy||stopping){field.value="";toast("กำลังประมวลผล กรุณารอให้บันทึกเสร็จแล้วสแกนอีกครั้ง");focusBarcode();return}
  if(!code){toast("กรุณากรอก Barcode");focusBarcode();return}
  scanBusy=true;field.value="";$("scanBtn").disabled=true;
  try{
    if(recorder&&recorder.state==="recording"){
      if(code.toLowerCase()===active.toLowerCase())await stop();
      else toast("กำลังอัด "+active+" ต้องยิง Barcode เดิมเพื่อหยุด");
    }else await start(code);
  }catch(e){console.error("Barcode recording error:",e);toast("เริ่มบันทึกไม่ได้: "+(e.message||e.name||e))}
  finally{scanBusy=false;$("scanBtn").disabled=false;focusBarcode()}
}
$("barcode").addEventListener("keydown",e=>{if(e.key==="Enter"||e.key==="NumpadEnter"){e.preventDefault();submitBarcode()}});
$("scanBtn").onclick=submitBarcode;
async function play(x){try{if(!root||!await permission())return toast("กรุณาเลือกโฟลเดอร์วิดีโอ");let dir=await root.getDirectoryHandle(x.folder),fh=await dir.getFileHandle(x.filename),f=await fh.getFile(),u=URL.createObjectURL(f);window.open(u,"_blank");setTimeout(()=>URL.revokeObjectURL(u),60000)}catch(e){toast("เปิดวิดีโอไม่ได้")}}
async function removeRecording(x){if(recorder&&recorder.state==="recording")return toast("ไม่สามารถลบขณะกำลังอัด");if(!root||!await permission())return toast("กรุณาเลือกโฟลเดอร์วิดีโอ");let m=document.createElement("div");m.className="modal";m.innerHTML=`<div><h3>ลบวิดีโอ?</h3><p>จะลบ Order <b></b> ทั้งไฟล์วิดีโอและ Packing Log หลังจากนั้นสามารถสแกน Barcode นี้เพื่ออัดใหม่ได้</p><div class="buttons"><button id="cancel">ยกเลิก</button><button class="red" id="yes">ลบวิดีโอ</button></div></div>`;m.querySelector("b").textContent=x.barcode;document.body.appendChild(m);m.querySelector("#cancel").focus();m.querySelector("#cancel").onclick=()=>{m.remove();focusBarcode()};m.querySelector("#yes").onclick=async()=>{m.remove();try{let dir=await root.getDirectoryHandle(x.folder);try{await dir.removeEntry(x.filename)}catch(e){if(e.name!=="NotFoundError")throw e}await del(x.id);toast("ลบแล้ว สามารถสแกน "+x.barcode+" เพื่ออัดใหม่ได้");await render()}catch(e){toast("ลบไม่สำเร็จ: "+e.message)}finally{focusBarcode()}}}

const OLD_DAYS=10;
async function oldRecordings(){
  const rows=await all(),cutoff=Date.now()-OLD_DAYS*24*60*60*1000;
  return rows.filter(x=>new Date(x.createdAt).getTime()<cutoff);
}
async function deleteOldRecordings(rows){
  if(!root||!await permission())return toast("กรุณาเลือกโฟลเดอร์วิดีโอก่อน");
  let removed=0,failed=0;
  for(const x of rows){
    try{
      let dir=await root.getDirectoryHandle(x.folder);
      try{await dir.removeEntry(x.filename)}catch(e){if(e.name!=="NotFoundError")throw e}
      await del(x.id); removed++;
    }catch(e){failed++}
  }
  await render();
  toast(failed?("ลบแล้ว "+removed+" รายการ, ลบไม่สำเร็จ "+failed+" รายการ"):("ลบวิดีโอเก่าแล้ว "+removed+" รายการ"));
}
async function checkOldVideos(){
  const rows=await oldRecordings(); if(!rows.length)return;
  const oldest=Math.max(...rows.map(x=>Math.floor((Date.now()-new Date(x.createdAt).getTime())/86400000)));
  let m=document.createElement("div");m.className="modal";
  m.innerHTML=`<div><h3>พบวิดีโอเก่าเกิน 10 วัน</h3><p>พบ <b class="count"></b> รายการ (เก่าสุดประมาณ <b class="age"></b> วัน) ต้องการลบวิดีโอและ Packing Log เหล่านี้หรือไม่?</p><p><small>ระบบจะลบเฉพาะรายการที่มีอายุเกิน 10 วัน และจะถามยืนยันก่อนทุกครั้ง</small></p><div class="buttons"><button id="oldLater">ยังไม่ลบ</button><button class="red" id="oldDelete">ลบวิดีโอเก่า</button></div></div>`;
  m.querySelector(".count").textContent=rows.length;m.querySelector(".age").textContent=oldest;
  document.body.appendChild(m);
  m.querySelector("#oldLater").focus();m.querySelector("#oldLater").onclick=()=>{m.remove();focusBarcode()};
  m.querySelector("#oldDelete").onclick=async()=>{m.remove();try{await deleteOldRecordings(rows)}finally{focusBarcode()}};
}


async function render(){
 const rows=await all(),q=$("search").value.trim().toLowerCase();
 const filtered=rows.filter(x=>!q||[x.barcode,x.worker,carrierOf(x)].some(v=>String(v??"").toLowerCase().includes(q))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 $("logs").replaceChildren();
 for(const x of filtered){
  const r=document.createElement("div");r.className="logrow";
  const result=CarrierDetection.resultFor(x);
  for(const [label,value] of [["Barcode",x.barcode],["ผู้แพ็ก",x.worker||"-"],["ขนส่ง",result.carrier],["วันเวลา",new Date(x.createdAt).toLocaleString()],["เวลาอัด",fmt(x.durationSeconds)]]){
   const el=document.createElement("div");el.dataset.label=label;
   if(label==="ขนส่ง"){
    const badge=document.createElement("span");badge.className="carrier-hint";badge.dataset.carrier=result.carrier;badge.dataset.source=result.source;badge.textContent=result.carrier;el.appendChild(badge);
    if(result.candidate){const hint=document.createElement("small");hint.className="log-candidate";hint.textContent="คาดว่า "+result.candidate;el.appendChild(hint)}
   }else el.textContent=value;
   r.appendChild(el);
  }
  const a=document.createElement("div"),playButton=document.createElement("button"),deleteButton=document.createElement("button");
  a.className="actions";playButton.textContent="▶ PLAY";playButton.onclick=()=>play(x);deleteButton.textContent="ลบ";deleteButton.className="delete";deleteButton.onclick=()=>removeRecording(x);a.append(playButton,deleteButton);r.appendChild(a);$("logs").appendChild(r);
 }
}
$("search").oninput=render;
(async()=>{let w=await get(PREFS,"worker");if(w?.value){$("worker").value=w.value;packer=w.value;$("currentWorker").textContent=packer;$("workerStatus").textContent="ผู้แพ็ก: "+packer}let q=await get(PREFS,"quality");$("quality").value=q?.value||"720";let h=await get(HANDLES,"root");if(h?.handle){root=h.handle;$("folderStatus").textContent="FOLDER: "+root.name}await render();setTimeout(checkOldVideos,700)})();
function recordingFormats(){return typeof MediaRecorder==="undefined"?[]:["video/mp4;codecs=avc1.42001f","video/mp4","video/webm;codecs=vp8","video/webm"].filter(x=>MediaRecorder.isTypeSupported(x))}
$("formatStatus").textContent=recordingFormats()[0]?.startsWith("video/mp4")?"MP4 (พร้อมใช้งาน)":"WebM (สำรอง)";
const liveSize=$("liveSize"),liveMain=$("packingMain");let normalLiveSize="standard";
function applyLiveSize(value){normalLiveSize=["compact","standard","large"].includes(value)?value:"standard";liveMain.dataset.liveSize=normalLiveSize;liveSize.value=normalLiveSize;try{localStorage.setItem("packingLiveSize",normalLiveSize)}catch(e){}}
try{applyLiveSize(localStorage.getItem("packingLiveSize"))}catch(e){applyLiveSize("standard")}
liveSize.onchange=async()=>{const value=liveSize.value;try{if(value==="full"){if(!document.fullscreenElement)await liveMain.requestFullscreen()}else{applyLiveSize(value);if(document.fullscreenElement===liveMain)await document.exitFullscreen()}}catch(e){liveSize.value=normalLiveSize;toast("ปรับหน้าจอไม่ได้: "+e.message)}finally{focusBarcode()}};
document.addEventListener("fullscreenchange",()=>{liveSize.value=document.fullscreenElement===liveMain?"full":normalLiveSize;focusBarcode()});


async function saveRecordingLog(v){const d=await db();try{await new Promise((ok,no)=>{const t=d.transaction([STORE,"history"],"readwrite"),r=t.objectStore(STORE).add(v);r.onsuccess=()=>t.objectStore("history").put({...v,id:r.result});t.oncomplete=ok;t.onabort=()=>no(t.error||new Error("Log transaction aborted"));t.onerror=()=>no(t.error)})}finally{d.close()}}
for(const name of carrierNames)$("packingCarrier").add(new Option(name,name));$("packingCarrier").value="ไม่ทราบ";$("packingCarrier").disabled=true;
// Carrier selection is optional; manual corrections must return focus to the scanner.
$("packingCarrier").addEventListener("change",()=>{showPackingCarrier({carrier:$("packingCarrier").value,source:"manual",candidate:""});focusBarcode()});
showPackingCarrier(null);
if(document.activeElement===document.body)focusBarcode();
