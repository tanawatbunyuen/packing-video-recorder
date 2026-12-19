const assert=require("node:assert/strict");
const {detect,resultFor,carrierOf,carrierNames}=require("../carrier.js");
const exact=[
 ["TH0876G5S6FA77","Flash Express"],["TBK101901611","KEX"],
 ["EE123456789TH","Thailand Post"],["RR123456789TH","Thailand Post"],["CP123456789TH","Thailand Post"],
 ["TH012345678912A","SPX Express"],["BEXTH1234567890","BEST Express"],["NVTHAA00012345","Ninja Van"],
 [" spxth123456789 ","SPX Express"],["lexth123456789","LEX"],["NJV123456789","Ninja Van"],
 ["JT1234567890","J&T Express"],["KEX123456789","KEX"],["TH0876G5S6FA7","Flash Express"]
];
for(const [code,carrier] of exact){
 assert.deepEqual(detect(code),{carrier,source:"pattern",candidate:""},code);
 assert.ok(carrierNames.includes(carrier));
}
for(const [code,candidate] of [["820112345678","J&T Express"],["1234567890","DHL"],["0000000000","DHL"]]){
 assert.deepEqual(detect(code),{carrier:"ไม่ทราบ",source:"candidate",candidate},code);
}
for(const code of ["TEST001","TH123456789012","TH-0876G5S6FA77","THABCDEFGHJKL","",null]){
 assert.deepEqual(detect(code),{carrier:"ไม่ทราบ",source:"unknown",candidate:""},String(code));
}
const old={barcode:"TH0876G5S6FA77",carrier:"ไม่ทราบ"};
assert.equal(carrierOf(old),"Flash Express");assert.equal(old.carrier,"ไม่ทราบ");
assert.equal(carrierOf({...old,carrierSource:"manual"}),"ไม่ทราบ");
assert.equal(carrierOf({...old,carrier:"KEX"}),"KEX");
assert.equal(carrierOf({...old,carrier:"J&T Express",carrierSource:"manual"}),"J&T Express");
assert.equal(resultFor({barcode:"820112345678",carrier:"ไม่ทราบ"}).candidate,"J&T Express");
assert.equal(carrierOf({barcode:"1234567890",carrier:"ไม่ทราบ",carrierSource:"candidate"}),"ไม่ทราบ");
console.log("PASS: 14 pattern matches, 3 numeric candidates, 6 unknown inputs, 6 historical/manual assertions");
