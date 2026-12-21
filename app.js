const {carrierNames,carrierOf}=CarrierDetection;
const $=id=>document.getElementById(id);let stream,recorder,chunks=[],active="",packer="",started=0,timer,root,recordingError="",stopping=false;
const DB="packing-lan-v1",STORE="logs",HANDLES="handles",PREFS="prefs";
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2500)}
// A keyboard-wedge scanner sends keystrokes to the focused element.
function focusBarcode(){if(!document.querySelector(".modal,dialog[open]"))$("barcode").focus({preventScroll:true})}
function fmt(s){s=Math.floor(s);return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}
function safe(s){return s.replace(/[^A-Za-z0-9ก-๙._-]+/g,"_").slice(0,100)}
function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,3);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains("logs"))d.createObjectStore("logs",{keyPath:"id",autoIncrement:true});if(!d.objectStoreNames.contains("handles"))d.createObjectStore("handles",{keyPath:"key"});if(!d.objectStoreNames.contains("prefs"))d.createObjectStore("prefs",{keyPath:"key"});if(!d.objectStoreNames.contains("history")){const history=d.createObjectStore("history",{keyPath:"id"});const cursor=r.transaction.objectStore("logs").openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){history.put({...c.value,carrier:carrierOf(c.value)});c.continue()}}}};r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};r.onerror=()=>no(r.error);r.onblocked=()=>no(new Error("กรุณาปิดแท็บ Packing/Dashboard อื่นแล้วลองใหม่"))})}
async function put(s,v,add=false){let d=await db();try{return await new Promise((ok,no)=>{let t=d.transaction(s,"readwrite"),r=add?t.objectStore(s).add(v):t.objectStore(s).put(v);t.oncomplete=()=>ok(r.result);t.onabort=()=>no(t.error||Error("Transaction aborted"));t.onerror=()=>no(t.error)})}finally{d.close()}}
async function get(s,k){let d=await db();try{return await new Promise((ok,no)=>{let t=d.transaction(s),r=t.objectStore(s).get(k);t.oncomplete=()=>ok(r.result);t.onabort=()=>no(t.error||Error("Transaction aborted"));t.onerror=()=>no(t.error)})}finally{d.close()}}
let station="",pending=null,refreshInFlight=null,sharedWarnings=0;
async function all(){if(!root)return [];const {records,warnings}=await LanStore.list(root);sharedWarnings=warnings;$("lanStatus").textContent="เชื่อมต่อ • "+records.length+" วิดีโอ"+(warnings?" • ข้าม "+warnings+" รายการผิดปกติ":"");return records}
async function refreshLog(){if(refreshInFlight)return refreshInFlight;refreshInFlight=render().catch(e=>{$("lanStatus").textContent="Shared Folder ไม่พร้อม: "+e.message}).finally(()=>{refreshInFlight=null});return refreshInFlight}
$("stationBtn").onclick=async()=>{if(recorder||stopping||pending)return toast("กรุณาบันทึกรายการปัจจุบันก่อน");const n=$("station").value.trim();if(!n||n.length>80)return toast("กรุณาระบุชื่อเครื่อง");station=n;await put(PREFS,{key:"station",value:n});$("stationStatus").textContent=n;focusBarcode()};
window.addEventListener("beforeunload",e=>{if(pending||recorder||stopping){e.preventDefault();e.returnValue=""}});
async function retryPending(){if(!pending||stopping)return;stopping=true;try{await LanStore.save(root,pending.record,pending.blob);pending=null;$("retrySave").hidden=true;$("recoverFile").hidden=true;$("state").textContent="IDLE";toast("บันทึกสำเร็จ")}catch(e){$("state").textContent="SAVE ERROR";toast("บันทึกไม่สำเร็จ: "+e.message)}finally{stopping=false;await refreshLog();focusBarcode()}}
$("retrySave").onclick=retryPending;
$("recoverFile").onclick=()=>{if(!pending)return;const link=document.createElement("a"),url=URL.createObjectURL(pending.blob);link.href=url;link.download=pending.record.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);toast("ดาวน์โหลดสำรองแล้ว กรุณาเก็บไว้จนกว่าจะบันทึก Shared Folder สำเร็จ")};
setInterval(()=>{if(!document.hidden&&!recorder&&!stopping)refreshLog()},10000);
async function del(id){let d=await db();return new Promise((ok,no)=>{let t=d.transaction(STORE,"readwrite");t.objectStore(STORE).delete(id);t.oncomplete=ok;t.onerror=()=>no(t.error)})}
async function permission(){if(!root)return false;try{let p=await root.queryPermission({mode:"readwrite"});if(p==="granted")return true;return await root.requestPermission({mode:"readwrite"})==="granted"}catch(e){console.error("Folder permission failed:",e);toast("ไม่สามารถเข้าถึงโฟลเดอร์: "+(e.message||e.name));return false}}
$("workerBtn").onclick=async()=>{if(recorder||stopping||pending)return toast("กรุณาบันทึกรายการปัจจุบันก่อน");let n=$("worker").value.trim().slice(0,128);if(!n)return toast("กรุณาพิมพ์ชื่อพนักงาน");packer=n;$("currentWorker").textContent=n;$("workerStatus").textContent="ผู้แพ็ก: "+n;await put(PREFS,{key:"worker",value:n});focusBarcode()}
$("folderBtn").onclick=async()=>{
  if(recorder||stopping)return toast("กรุณาหยุดบันทึกก่อน");
  try{
    if(typeof window.showDirectoryPicker!=="function"){toast("เบราว์เซอร์ไม่รองรับการเลือกโฟลเดอร์ กรุณาใช้ Chrome/Edge ผ่าน HTTPS");return}
    const selected=await window.showDirectoryPicker({mode:"readwrite"});
    if(pending&&root&&!await root.isSameEntry(selected))return toast("มีวิดีโอรอบันทึก กรุณาเลือกโฟลเดอร์เดิม");
    root=selected;
    $("folderStatus").textContent="FOLDER: "+selected.name;
    toast("เลือกโฟลเดอร์ "+selected.name+" สำเร็จ");
    try{await put(HANDLES,{key:"root",handle:selected})}
    catch(e){console.error("Folder preference save failed:",e);toast("เลือกโฟลเดอร์สำเร็จ แต่จำค่าไม่ได้: "+(e.message||e.name))}
    await refreshLog();focusBarcode();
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
 if(pending)return toast("มีวิดีโอรอบันทึก กรุณากดบันทึกอีกครั้ง");
 if(!station)return toast("กรุณาระบุชื่อเครื่องก่อน");
 if(code.length>256)return toast("Barcode ยาวเกินไป");
 if(!packer)return toast("กรุณาระบุชื่อพนักงานก่อน");
 if(!root)return toast("กรุณาเลือกโฟลเดอร์ก่อน");
 if(!await permission())return toast("ไม่ได้รับสิทธิ์โฟลเดอร์");
 if(!cameraLive()){cameraWanted=true;const opened=await openCamera();if(!opened||!cameraLive())return toast("กล้องไม่พร้อม กรุณาตรวจสอบภาพ Preview")}
 // LAN duplicates can be legitimate recordings from distinct stations; each gets a unique ID.
 await LanStore.check(root);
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
  const id=crypto.randomUUID(),filename=id+"."+ext;
  const record={schema:1,id,stationId:LanStore.stationId(),station,barcode:code,worker,folder:day,filename,createdAt:d.toISOString(),durationSeconds:dur,mimeType:actualType,carrier,carrierSource,carrierCandidate,bytes:blob.size};
  pending={record,blob};
  await LanStore.save(root,record,blob);pending=null;
  toast("บันทึก "+code+" แล้ว ("+Math.round(blob.size/1024)+" KB)");
 }catch(e){
  console.error("Save recording failed",e);$("state").textContent="SAVE ERROR";toast("บันทึกไม่สำเร็จ: "+(e.message||e.name));
  if(pending){$("retrySave").hidden=false;$("recoverFile").hidden=false;}
  if(current.state==="recording")try{current.stop()}catch(_){}
 }finally{
  clearInterval(timer);recorder=null;active="";$("quality").disabled=false;$("rec").hidden=true;$("stopBtn").disabled=true;$("order").textContent="-";stopping=false;showPackingCarrier(null);
  if($("state").textContent!=="SAVE ERROR")$("state").textContent="IDLE";if(cameraWanted&&!cameraLive())setTimeout(()=>recoverCamera("หลังบันทึกเสร็จ"),500);
  await refreshLog();
  focusBarcode();
 }
}
$("stopBtn").onclick=stop;
let scanBusy=false;
async function submitBarcode(){
  if(document.querySelector(".modal,dialog[open]"))return;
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
async function play(x){try{if(!root||!await permission())return toast("กรุณาเลือกโฟลเดอร์วิดีโอ");let f=await LanStore.file(root,x),u=URL.createObjectURL(f);const v=$("playback");if(v.src.startsWith("blob:"))URL.revokeObjectURL(v.src);v.src=u;$("videoDialog").showModal()}catch(e){toast("เปิดวิดีโอไม่ได้")}}
$("closeVideo").onclick=()=>{$("videoDialog").close()};$("videoDialog").addEventListener("close",()=>{const v=$("playback");v.pause();if(v.src.startsWith("blob:"))URL.revokeObjectURL(v.src);v.removeAttribute("src");v.load();focusBarcode()});
async function render(){
 const rows=await all(),q=$("search").value.trim().toLowerCase();
 const filtered=rows.filter(x=>!q||[x.barcode,x.worker,x.station,carrierOf(x)].some(v=>String(v??"").toLowerCase().includes(q))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 $("logs").replaceChildren();
 for(const x of filtered){
  const r=document.createElement("div");r.className="logrow";
  const result=CarrierDetection.resultFor(x);
  for(const [label,value] of [["Barcode",x.barcode],["ผู้แพ็ก",(x.worker||"-")+" • "+x.station],["ขนส่ง",result.carrier],["วันเวลา",new Date(x.createdAt).toLocaleString()],["เวลาอัด",fmt(x.durationSeconds)]]){
   const el=document.createElement("div");el.dataset.label=label;
   if(label==="ขนส่ง"){
    const badge=document.createElement("span");badge.className="carrier-hint";badge.dataset.carrier=result.carrier;badge.dataset.source=result.source;badge.textContent=result.carrier;el.appendChild(badge);
    if(result.candidate){const hint=document.createElement("small");hint.className="log-candidate";hint.textContent="คาดว่า "+result.candidate;el.appendChild(hint)}
   }else el.textContent=value;
   r.appendChild(el);
  }
  const a=document.createElement("div"),playButton=document.createElement("button");
  a.className="actions";playButton.textContent="▶ PLAY";playButton.onclick=()=>play(x);a.append(playButton);r.appendChild(a);$("logs").appendChild(r);
 }
}
$("search").oninput=refreshLog;
(async()=>{let s=await get(PREFS,"station");if(s?.value){station=s.value;$("station").value=station;$("stationStatus").textContent=station}let w=await get(PREFS,"worker");if(w?.value){$("worker").value=w.value;packer=w.value;$("currentWorker").textContent=packer;$("workerStatus").textContent="ผู้แพ็ก: "+packer}let q=await get(PREFS,"quality");$("quality").value=q?.value||"720";let h=await get(HANDLES,"root");if(h?.handle){root=h.handle;$("folderStatus").textContent="FOLDER: "+root.name}await refreshLog()})();
function recordingFormats(){return typeof MediaRecorder==="undefined"?[]:["video/mp4;codecs=avc1.42001f","video/mp4","video/webm;codecs=vp8","video/webm"].filter(x=>MediaRecorder.isTypeSupported(x))}
$("formatStatus").textContent=recordingFormats()[0]?.startsWith("video/mp4")?"MP4 (พร้อมใช้งาน)":"WebM (สำรอง)";
const liveSize=$("liveSize"),liveMain=$("packingMain");let normalLiveSize="standard";
function applyLiveSize(value){normalLiveSize=["compact","standard","large"].includes(value)?value:"standard";liveMain.dataset.liveSize=normalLiveSize;liveSize.value=normalLiveSize;try{localStorage.setItem("packingLanLiveSize",normalLiveSize)}catch(e){}}
try{applyLiveSize(localStorage.getItem("packingLanLiveSize"))}catch(e){applyLiveSize("standard")}
liveSize.onchange=async()=>{const value=liveSize.value;try{if(value==="full"){if(!document.fullscreenElement)await liveMain.requestFullscreen()}else{applyLiveSize(value);if(document.fullscreenElement===liveMain)await document.exitFullscreen()}}catch(e){liveSize.value=normalLiveSize;toast("ปรับหน้าจอไม่ได้: "+e.message)}finally{focusBarcode()}};
document.addEventListener("fullscreenchange",()=>{liveSize.value=document.fullscreenElement===liveMain?"full":normalLiveSize;focusBarcode()});


for(const name of carrierNames)$("packingCarrier").add(new Option(name,name));$("packingCarrier").value="ไม่ทราบ";$("packingCarrier").disabled=true;
// Carrier selection is optional; manual corrections must return focus to the scanner.
$("packingCarrier").addEventListener("change",()=>{showPackingCarrier({carrier:$("packingCarrier").value,source:"manual",candidate:""});focusBarcode()});
showPackingCarrier(null);
if(document.activeElement===document.body)focusBarcode();
