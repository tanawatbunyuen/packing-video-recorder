// Run with Node, Playwright and Chromium installed. Uses real browser IndexedDB,
// mock directory handles and no user files/camera.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.join(__dirname,'..');
const server=http.createServer((req,res)=>{
 const name=req.url.split('?')[0].slice(1)||'index.html';
 if(name==='fixture'){res.setHeader('content-type','text/html');return res.end('<html>fixture</html>')}
 const f=path.join(base,name);
 if(!fs.existsSync(f)){res.statusCode=404;return res.end()}
 res.setHeader('content-type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));
});
async function install(ctx,fail=false){
 await ctx.addInitScript(({fail})=>{
  const file=()=>({kind:'file',getFile:async()=>new File([new Uint8Array(2048)],'test.mp4',{type:'video/mp4'})});
  const dir=(name,items)=>({kind:'directory',name,async *entries(){yield* items},getDirectoryHandle:async n=>items.find(x=>x[0]===n)[1],getFileHandle:async n=>items.find(x=>x[0]===n)[1]});
  const root=dir('PackingVideos',[
    ['2026-12-19',dir('2026-12-19',[['TH268203782587F_OP_090001.mp4',file()]])],
    ['2026-12-21',dir('2026-12-21',[['JTTH206833621794_JOE_123456.mp4',file()],['TH0132996GA81E_OP_154500.webm',file()]])]
  ]);
  root.queryPermission=async()=> 'granted';root.requestPermission=async()=> 'granted';
  window.showDirectoryPicker=async()=>root;
  // The OS handles are mocked; unlike real handles they cannot be stored in IndexedDB.
  if(fail)Object.defineProperty(window.indexedDB,'open',{value:()=>{throw new Error('Simulated unavailable database')}});
 },{fail});
}
async function verifyCount(page,selector,n){await page.waitForFunction(([s,n])=>document.querySelectorAll(s).length===n,[selector,n]);}
async function main(){
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({timezoneId:'Asia/Bangkok'});await install(ctx);
  const page=await ctx.newPage(),errs=[];await page.clock.setFixedTime(new Date('2026-12-27T05:00:00Z'));page.on('pageerror',e=>errs.push(e.message));await page.goto(url+'/fixture');
  await page.evaluate(()=>new Promise((ok,no)=>{
    const r=indexedDB.open('pack-v14',3);r.onupgradeneeded=()=>{const d=r.result;const logs=d.createObjectStore('logs',{keyPath:'id',autoIncrement:true});d.createObjectStore('handles',{keyPath:'key'});d.createObjectStore('prefs',{keyPath:'key'});
      logs.add({barcode:'TH268203782587F',worker:'OP',folder:'2026-12-19',filename:'TH268203782587F_OP_090001.mp4',createdAt:'2026-12-19T02:00:01Z',durationSeconds:42,carrier:'SPX Express',carrierSource:'manual'});
    };r.onerror=()=>no(r.error);r.onsuccess=()=>{r.result.close();ok()};
  }));
  await page.goto(url+'/index.html');await verifyCount(page,'.logrow',1);
  await page.locator('#folderBtn').click();await verifyCount(page,'.logrow',3);
  await page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('กู้ Log 2'));
  assert.match(await page.locator('#logs').innerText(),/JTTH206833621794/);
  assert.match(await page.locator('#logs').innerText(),/00:42/);
  await page.locator('#syncFolder').click();await page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('กู้ Log 0'));await verifyCount(page,'.logrow',3);
  const stores=await page.evaluate(async()=>{const d=await FolderSync.openDB();return new Promise((ok,no)=>{const t=d.transaction(['logs','history']),a=t.objectStore('logs').getAll(),b=t.objectStore('history').getAll();t.oncomplete=()=>{d.close();ok([a.result,b.result,d.version])};t.onerror=no})});
  assert.equal(stores[0].length,3);assert.equal(stores[1].length,3);assert.equal(stores[2],4);assert.equal(stores[0][0].durationSeconds,42);assert.equal(stores[0][0].carrierSource,'manual');
  console.log('PASS: real IDB v3->v4 migration, old metadata, Packing list recovery, repeated sync deduplication');
  await page.goto(url+'/dashboard.html');await page.locator('#folderBtn').click();await page.locator('#dashDate').fill('2026-12-21');
  await verifyCount(page,'.dashrow',2);
  assert.equal(await page.locator('#dashCount').innerText(),'2');
  assert.equal(await page.locator('#monthCount').innerText(),'3');
  assert.equal(await page.locator('[data-carrier="J&T Express"].carrier-summary-card strong').innerText(),'1');
  assert.equal(await page.locator('[data-carrier="Flash Express"].carrier-summary-card strong').innerText(),'1');
  assert.equal(await page.locator('.barcode-link:enabled').count(),2);
  await page.locator('#videoSearch').fill('TH268203782587F');await verifyCount(page,'.dashrow',1);
  await page.waitForFunction(()=>document.querySelector('#dashRows').textContent.includes('TH268203782587F'));
  await page.reload();await page.locator('#dashDate').fill('2026-12-21');await verifyCount(page,'.dashrow',2);
  assert.equal(errs.length,0,errs.join('\n'));
  console.log('PASS: Dashboard date, carrier counts, monthly total, playback button, cross-date search and reload');
  await ctx.close();
  const broken=await browser.newContext({timezoneId:'Asia/Bangkok'});await install(broken,true);
  const p=await broken.newPage();await p.clock.setFixedTime(new Date('2026-12-27T05:00:00Z'));await p.goto(url+'/index.html');await p.locator('#folderBtn').click();await verifyCount(p,'.logrow',3);assert.match(await p.locator('#dbStatus').innerText(),/Folder/);
  await p.goto(url+'/dashboard.html');await p.locator('#folderBtn').click();await p.locator('#dashDate').fill('2026-12-21');await verifyCount(p,'.dashrow',2);
  assert.equal(await p.locator('#dashCount').innerText(),'2');assert.equal(await p.locator('.barcode-link:enabled').count(),2);assert.equal(await p.locator('#dashRows select:disabled').count(),2);
  console.log('PASS: DB unavailable, Folder-only rows, carrier counts and playback enabled in both pages');
  await broken.close();
 }finally{await browser.close();server.close()}
}
main().catch(e=>{console.error(e);server.close();process.exitCode=1});
