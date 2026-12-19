// V3.1: Local carrier rules from user-provided sample formats.
// A pattern match is not a verified shipment. Numeric-only matches are suggestions.
const CarrierDetection=(()=>{
  const UNKNOWN="ไม่ทราบ";
  const carrierNames=Object.freeze(["SPX Express","Flash Express","J&T Express","LEX","KEX","Thailand Post","DHL","Ninja Van","BEST Express","อื่น ๆ",UNKNOWN]);
  const rules=[
    ["SPX Express",/^(?:SPXTH[A-Z0-9]+|TH\d{12}[A-Z])$/],
    ["LEX",/^LEXTH[A-Z0-9]+$/],
    ["Thailand Post",/^[A-Z]{2}\d{9}TH$/],
    ["Flash Express",/^TH(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{11,12}$/],
    ["KEX",/^(?:TBK|KEX)\d{9,12}$/],
    ["J&T Express",/^(?:JT\d{10,13}|JTTH\d{12})$/],
    ["BEST Express",/^(?=[A-Z0-9]{14,18}$)BEX(?:TH)?\d+$/],
    ["Ninja Van",/^(?:NJV[A-Z0-9]+|NVTH(?=[A-Z0-9]*\d)[A-Z0-9]{10,12})$/]
  ];
  function detect(raw){
    const code=String(raw??"").trim().toUpperCase();
    const matches=rules.filter(([,pattern])=>pattern.test(code)).map(([name])=>name);
    if(matches.length===1)return {carrier:matches[0],source:"pattern",candidate:""};
    if(matches.length>1)return {carrier:UNKNOWN,source:"ambiguous",candidate:""};
    const candidate=/^\d{12,15}$/.test(code)?"J&T Express":/^\d{10}$/.test(code)?"DHL":"";
    return {carrier:UNKNOWN,source:candidate?"candidate":"unknown",candidate};
  }
  function resultFor(row){
    // Preserve all legacy known carriers and explicit manual choices, even manual unknown.
    if(carrierNames.includes(row.carrier)&&(row.carrier!==UNKNOWN||row.carrierSource==="manual")){
      return {carrier:row.carrier,source:row.carrierSource||"legacy",candidate:""};
    }
    // Re-evaluate unknown old rows without mutating history or video files.
    return detect(row.barcode);
  }
  function carrierOf(row){return resultFor(row).carrier}
  function hint(result){
    if(result.source==="manual")return "ระบุขนส่งด้วยตนเอง";
    if(result.source==="legacy")return "ข้อมูลขนส่งเดิม";
    if(result.source==="pattern")return "ตรวจจับจากรูปแบบ Barcode";
    if(result.source==="candidate")return "คาดว่า "+result.candidate+" • ยังไม่ยืนยัน";
    if(result.source==="ambiguous")return "พบหลายรูปแบบ • ตรวจสอบใน Dashboard";
    return "ไม่พบรูปแบบขนส่ง • แก้ไขใน Dashboard ได้";
  }
  return Object.freeze({carrierNames,detect,resultFor,carrierOf,hint});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=CarrierDetection;
