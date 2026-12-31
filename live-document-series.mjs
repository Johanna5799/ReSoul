// Production numbering foundation. Not connected to checkout, mail or admin yet.
// Caller must verify payment/refund, tax eligibility, customer fields and issuer independently.
// Only a prepared live D1 database and an explicit live flag can use this module.
function encode64(bytes){
 let raw="";for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(raw);
}
const sha256=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
function canonical(v){
 if(v===null||typeof v==="string"||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v))return JSON.stringify(v);
 if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";
 if(typeof v==="object"&&Object.getPrototypeOf(v)===Object.prototype)return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
 throw Error("Invalid document snapshot");
}
export async function issueLiveDocument(env,doc,render){
 if(env.TEST_MODE!=="false"||env.LIVE_RECEIPTS_ENABLED!=="true"||!env.BOOKINGS)throw Error("Live issuance disabled");
 const db=env.BOOKINGS;
 const marker=await db.prepare("SELECT mode FROM resoul_environment WHERE id=1").first();
 if(marker?.mode!=="live"||await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'test_%' LIMIT 1").first())throw Error("Not an isolated live database");
 if(!["website","manual","correction"].includes(doc?.source)||typeof doc.sourceId!=="string"||!/^[A-Za-z0-9_-]{1,160}$/.test(doc.sourceId)||!Number.isSafeInteger(doc.amountCents)||doc.amountCents<1||doc.amountCents>100000000||typeof render!=="function")throw Error("Invalid document");
 const correction=doc.source==="correction",original=doc.originalNumber??null;
 if(correction?(!Number.isSafeInteger(original)||original<7):original!==null)throw Error("Invalid original reference");
 const snapshot=canonical(doc.snapshot);
 if(snapshot.length>20000)throw Error("Document snapshot too large");
 const existing=async()=>{
   const r=await db.prepare("SELECT number,amount_cents,original_number,snapshot_json,pdf_sha256 FROM live_documents WHERE source=? AND source_id=?").bind(doc.source,doc.sourceId).first();
   if(r&&(r.amount_cents!==doc.amountCents||r.original_number!==original||r.snapshot_json!==snapshot))throw Error("Document already issued with different data");
   return r;
 };
 for(let i=0;i<12;i++){
   const prev=await existing();if(prev)return {number:prev.number,pdfSha256:prev.pdf_sha256,existing:true};
   if(correction){
     const root=await db.prepare("SELECT amount_cents FROM live_documents WHERE number=? AND source IN ('website','manual')").bind(original).first();
     const others=await db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS n FROM live_documents WHERE original_number=? AND source='correction'").bind(original).first();
     if(!root||others.n+doc.amountCents>root.amount_cents)throw Error("Correction exceeds original amount or original missing");
   }
   const number=(await db.prepare("SELECT COALESCE(MAX(number),6)+1 AS n FROM live_documents").first()).n;
   const issuedAt=new Date().toISOString();
   const bytes=await render({number,issuedAt,source:doc.source,amountCents:doc.amountCents,originalNumber:original,snapshot:JSON.parse(snapshot)});
   if(!(bytes instanceof Uint8Array)||bytes.length<12||bytes.length>1000000||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw Error("Invalid PDF");
   const hash=await sha256(bytes);
   const result=await db.prepare("INSERT INTO live_documents(number,source,source_id,amount_cents,original_number,issued_at,snapshot_json,pdf_base64,pdf_sha256) SELECT ?,?,?,?,?,?,?,?,? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM live_documents d WHERE d.number=? AND d.source IN ('website','manual') AND d.amount_cents >= ?+ (SELECT COALESCE(SUM(c.amount_cents),0) FROM live_documents c WHERE c.original_number=d.number AND c.source='correction')) ON CONFLICT DO NOTHING").bind(number,doc.source,doc.sourceId,doc.amountCents,original,issuedAt,snapshot,encode64(bytes),hash,original,original,doc.amountCents).run();
   if(result.meta?.changes===1||result.changes===1)return {number,pdfSha256:hash,existing:false};
 }
 throw Error("Number allocation must be retried");
}
