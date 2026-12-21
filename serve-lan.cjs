// Local-only development server. No network exposure or video uploads.
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const allowed=new Set(["index.html","dashboard.html","help.html","style.css","carrier.js","lan-store.js","app.js","dashboard.js"]);
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"};
const server=http.createServer((req,res)=>{
 const name=String(req.url||"").split("?")[0].replace(/^\//,"")||"index.html";
 if(!["GET","HEAD"].includes(req.method)||!allowed.has(name)){res.writeHead(404);return res.end("Not found")}
 fs.readFile(path.join(__dirname,name),(e,data)=>{if(e){res.writeHead(404);return res.end("Not found")}res.writeHead(200,{"Content-Type":mime[path.extname(name)],"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(req.method==="HEAD"?undefined:data)})
});
server.on("error",e=>{console.error("Unable to start LAN Edition local server:",e.message);process.exitCode=1});
server.listen(8787,"127.0.0.1",()=>console.log("Packing LAN Edition: http://localhost:8787/ (keep this window open)"));
