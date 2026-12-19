const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const rootDir=path.resolve(__dirname,'..');
function setup(script){
 const nodes={},doc={body:{},activeElement:null,querySelector:()=>null,addEventListener(){}};doc.activeElement=doc.body;
 function make(id){return {id,value:'',textContent:'',disabled:false,hidden:false,dataset:{},style:{},children:[],handlers:{},classList:{add(){},remove(){}},focus(){doc.activeElement=this},add(){},setAttribute(){},addEventListener(k,fn){this.handlers[k]=fn},append(...els){this.children.push(...els)},appendChild(el){this.children.push(el)},replaceChildren(){this.children=[]},play:async()=>{},set innerHTML(v){this.children=[]},get innerHTML(){return ''}}}
 doc.getElementById=id=>nodes[id]??(nodes[id]=make(id));doc.createElement=id=>make(id);doc.getElementById('quality').value='720';
 class FakeRecorder{static isTypeSupported(){return true}constructor(){this.mimeType='video/mp4';this.handlers={};this.state='inactive'}start(){this.state='recording';this.ondataavailable({data:new Blob([Buffer.alloc(2048)],{type:'video/mp4'})})}requestData(){}addEventListener(k,fn){this.handlers[k]=fn}stop(){this.state='inactive';this.handlers.stop?.()}}
 const saved=[],logs=[],context=vm.createContext({document:doc,window:{addEventListener(){}},console,Blob,Option:class{},MediaRecorder:FakeRecorder,localStorage:{getItem(){return null},setItem(){}},indexedDB:{open:()=>({})},setTimeout:()=>1,setInterval:()=>1,clearInterval(){},saved,logs});
 vm.runInContext(fs.readFileSync(path.join(rootDir,'carrier.js'),'utf8'),context);vm.runInContext(fs.readFileSync(path.join(rootDir,script),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),$:doc.getElementById,doc,logs,saved};
}
(async()=>{
 const {run,$,doc,logs,saved}=setup('app.js');const originalRender=run('render');
 run(`packer='Tester';root={queryPermission:async()=>"granted",getDirectoryHandle:async()=>({getFileHandle:async(name)=>({createWritable:async()=>({write:async(blob)=>saved.push({name,size:blob.size}),close:async()=>{}})})})};stream={getVideoTracks:()=>[{readyState:"live",muted:false}]};all=async()=>logs;saveRecordingLog=async row=>logs.push(row);render=async()=>{};put=async()=>{};`);
 const focus=()=>assert.equal(doc.activeElement.id,'barcode');
 async function scan(code){focus();$('barcode').value=code;await run('submitBarcode()');focus()}
 focus();assert.equal($('packingCarrier').disabled,true);
 await scan('TH0876G5S6FA77');assert.equal($('state').textContent,'RECORDING');assert.equal($('packingCarrier').value,'Flash Express');await scan('TH0876G5S6FA77');assert.equal(logs[0].carrier,'Flash Express');assert.equal(logs[0].carrierSource,'pattern');
 await scan('820112345678');assert.equal($('packingCarrier').value,'ไม่ทราบ');assert.match($('carrierHint').textContent,/J&T Express/);await scan('820112345678');assert.equal(logs[1].carrierSource,'candidate');assert.equal(logs[1].carrierCandidate,'J&T Express');
 await scan('TEST001');$('packingCarrier').focus();$('packingCarrier').value='KEX';$('packingCarrier').handlers.change();focus();await scan('TEST001');assert.equal(logs[2].carrier,'KEX');assert.equal(logs[2].carrierSource,'manual');
 await scan('BEXTH1234567890');assert.equal($('packingCarrier').value,'BEST Express');await scan('BEXTH1234567890');assert.equal(logs[3].carrier,'BEST Express');
 await scan('JTTH123456789012');assert.equal($('packingCarrier').value,'J&T Express');await scan('JTTH123456789012');assert.equal(logs[4].carrier,'J&T Express');assert.equal(logs[4].carrierSource,'pattern');
 await scan('TEST001');assert.equal($('state').textContent,'IDLE');assert.equal(saved.length,5);
 console.log('PASS: 5 simulated recordings, automatic/manual/candidate carrier persistence, focus, duplicate protection');
 await originalRender();
 assert.equal($('logs').children.length,5);
 const jtRow=$('logs').children.find(row=>row.children[0].textContent==='JTTH123456789012');
 assert.equal(jtRow.children[2].children[0].textContent,'J&T Express');
 const unknownRow=$('logs').children.find(row=>row.children[0].textContent==='820112345678');
 assert.equal(unknownRow.children[2].children[0].textContent,'ไม่ทราบ');assert.match(unknownRow.children[2].children[1].textContent,/J&T Express/);
 $('search').value='flash';await originalRender();assert.equal($('logs').children.length,1);
 console.log('PASS: Packing Log carrier column, candidate and carrier search');
 const dash=setup('dashboard.js');dash.logs.push(...logs,{id:6,barcode:'TH012345678912A',carrier:'ไม่ทราบ',createdAt:new Date().toISOString()},{id:7,barcode:'TH012345678912B',carrier:'ไม่ทราบ',carrierSource:'manual',createdAt:new Date().toISOString()},{id:8,barcode:'JTTH000000000001',carrier:'ไม่ทราบ',createdAt:new Date().toISOString()});
 dash.logs.forEach((x,i)=>x.id??=i+1);dash.run('all=async()=>logs');await dash.run('render()');
 const totals=Object.fromEntries(dash.$('carrierSummary').children.map(el=>[el.dataset.carrier,Number(el.children[1].textContent)]));
 assert.equal(totals['Flash Express'],1);assert.equal(totals['KEX'],1);assert.equal(totals['BEST Express'],1);assert.equal(totals['SPX Express'],1);assert.equal(totals['ไม่ทราบ'],2);assert.equal(totals['J&T Express'],2);assert.equal(dash.logs[5].carrier,'ไม่ทราบ');assert.equal(dash.logs[7].carrier,'ไม่ทราบ');
 dash.$('carrierFilter').value='ไม่ทราบ';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,2);
 console.log('PASS: dashboard summaries, historic unknown reclassification, explicit manual unknown, numeric candidate excluded, filter');
 const prev=new Date();prev.setDate(prev.getDate()-2);
 dash.logs.push({id:9,barcode:'SPXTHOLD12345',worker:'Other Packer',filename:'past-video.mp4',carrier:'SPX Express',createdAt:prev.toISOString()},{id:10,barcode:'SPXTHDELETED123',worker:'Deleted Packer',carrier:'SPX Express',createdAt:prev.toISOString(),archived:true});
 dash.run("all=async(store)=>store==='history'?logs:logs.filter(x=>!x.archived)");
 dash.$('carrierFilter').value='';dash.$('videoSearch').value='spxthold';dash.$('searchScope').value='all';await dash.run('render()');
 assert.equal(dash.$('dashRows').children.length,1);assert.equal(dash.$('dashRows').children[0].children[1].children[0].textContent,'SPXTHOLD12345');assert.equal(dash.$('dashRows').children[0].children[1].children[0].disabled,false);
 assert.match(dash.$('searchResultCount').textContent,/ทุกวันที่มีประวัติ/);assert.equal(dash.$('dashCount').textContent,8);
 dash.$('searchScope').value='day';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,0);
 dash.$('searchScope').value='all';dash.$('videoSearch').value='  OTHER PACKER ';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,1);
 dash.$('carrierFilter').value='Flash Express';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,0);
 dash.$('carrierFilter').value='';dash.$('videoSearch').value='past-video';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,1);
 dash.$('videoSearch').value='deleted123';await dash.run('render()');assert.equal(dash.$('dashRows').children[0].children[1].children[0].disabled,true);
 dash.$('videoSearch').value='';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,8);
 console.log('PASS: video search all dates, selected day, worker, filename, carrier filter, deleted video and unchanged daily stats');
})().catch(e=>{console.error(e);process.exitCode=1});
