const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const rootDir=path.resolve(__dirname,'..');
function setup(script){
 const nodes={},doc={body:{},activeElement:null,querySelector:()=>null,addEventListener(){}};doc.activeElement=doc.body;
 function make(id){return {id,value:'',textContent:'',disabled:false,hidden:false,dataset:{},style:{},children:[],handlers:{},classList:{add(){},remove(){}},focus(){doc.activeElement=this},add(){},setAttribute(){},addEventListener(k,fn){this.handlers[k]=fn},append(...els){this.children.push(...els)},appendChild(el){this.children.push(el)},replaceChildren(){this.children=[]},play:async()=>{},set innerHTML(v){this.children=[]},get innerHTML(){return ''}}}
 doc.getElementById=id=>nodes[id]??(nodes[id]=make(id));doc.createElement=id=>make(id);doc.getElementById('quality').value='720';
 class FakeRecorder{static isTypeSupported(){return true}constructor(){this.mimeType='video/mp4';this.handlers={};this.state='inactive'}start(){this.state='recording';this.ondataavailable({data:new Blob([Buffer.alloc(2048)],{type:'video/mp4'})})}requestData(){}addEventListener(k,fn){this.handlers[k]=fn}stop(){this.state='inactive';this.handlers.stop?.()}}
 const saved=[],logs=[],context=vm.createContext({document:doc,window:{addEventListener(){}},console,Blob,crypto:require("node:crypto"),LanStore:{stationId:()=>require("node:crypto").randomUUID(),check:async()=>{},save:async(root,row,blob)=>{saved.push({name:row.filename,size:blob.size});logs.push(row)},list:async()=>({records:logs,warnings:0})},Option:class{constructor(text,value){this.textContent=text;this.value=value}},MediaRecorder:FakeRecorder,localStorage:{getItem(){return null},setItem(){}},indexedDB:{open:()=>({})},setTimeout:()=>1,setInterval:()=>1,clearInterval(){},saved,logs});
 vm.runInContext(fs.readFileSync(path.join(rootDir,'carrier.js'),'utf8'),context);vm.runInContext(fs.readFileSync(path.join(rootDir,script),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),$:doc.getElementById,doc,logs,saved};
}
(async()=>{
 const {run,$,doc,logs,saved}=setup('app.js');const originalRender=run('render');
 run(`station='Packing 01';packer='Tester';root={queryPermission:async()=>"granted"};stream={getVideoTracks:()=>[{readyState:"live",muted:false}]};render=async()=>{};put=async()=>{};`);
 const focus=()=>assert.equal(doc.activeElement.id,'barcode');
 async function scan(code){focus();$('barcode').value=code;await run('submitBarcode()');focus()}
 for(const [code,carrier] of [['TH0876G5S6FA77','Flash Express'],['JTTH123456789012','J&T Express'],['TH012345678912A','SPX Express']]){
 await scan(code);assert.equal($('state').textContent,'RECORDING');assert.equal($('packingCarrier').value,carrier);await scan(code);assert.equal(logs.at(-1).carrier,carrier);assert.equal(logs.at(-1).station,'Packing 01') }
 await scan('TEST001');$('packingCarrier').value='KEX';$('packingCarrier').handlers.change();await scan('TEST001');assert.equal(logs.at(-1).carrierSource,'manual');
 await scan('TEST001');await scan('TEST001');assert.notEqual(logs[3].id,logs[4].id);assert.equal(saved.length,5);
 await originalRender();assert.equal($('logs').children.length,5);$('search').value='flash';await originalRender();assert.equal($('logs').children.length,1);
 await run('LanStore.save=async()=>{throw Error("network interrupted")}');await scan('TESTFAIL');await scan('TESTFAIL');assert.equal($('state').textContent,'SAVE ERROR');assert.equal($('retrySave').hidden,false);await scan('NEW');assert.equal($('state').textContent,'SAVE ERROR');assert.equal(saved.length,5);
 await run('LanStore.save=async(root,row,blob)=>{saved.push(row);logs.push(row)}');await $('retrySave').onclick();assert.equal($('state').textContent,'IDLE');assert.equal($('retrySave').hidden,true);assert.equal(saved.length,6);
 console.log('PASS: scan-only start/stop, carrier detection/manual, repeat-safe unique ID, packing search, failure blocks next scan, retry');
 const dash=setup('dashboard.js');dash.logs.push(...logs.map((x,i)=>({...x,station:i%2?'Packing 02':'Packing 01'})));dash.run('root={};readRecords=async()=>({live:logs,history:[]})');await dash.run('render()');
 assert.equal(dash.$('dashCount').textContent,6);let totals=Object.fromEntries(dash.$('carrierSummary').children.map(el=>[el.dataset.carrier,Number(el.children[1].textContent)]));assert.equal(totals['Flash Express'],1);assert.equal(Object.values(totals).reduce((a,b)=>a+b,0),6);
 dash.$('stationFilter').value='Packing 02';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,3);dash.$('stationFilter').value='';dash.$('videoSearch').value='TEST001';await dash.run('render()');assert.equal(dash.$('dashRows').children.length,2);
 console.log('PASS: dashboard shared totals, station filter, barcode search');
})().catch(e=>{console.error(e);process.exitCode=1});
