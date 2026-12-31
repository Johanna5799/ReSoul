// Isolated launch preview. No production invoice issuance or real payment handling.
import {receiptPDF} from "./receipt.mjs";
const schema= "CREATE TABLE IF NOT EXISTS test_launch_invoice_previews (number INTEGER PRIMARY KEY CHECK(number>=7), request_id TEXT NOT NULL UNIQUE, source TEXT NOT NULL CHECK(source IN ('website','manual')), created_at TEXT NOT NULL, pdf_base64 TEXT NOT NULL)";
export const launchPreviewSchema=schema;
export const launchTaxNotice="Für diesen Umsatz gilt die Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG.";
export function issuerAddress(env){
  const parts=String(env.RECEIPT_ISSUER_ADDRESS||"").split("|").map(x=>x.trim());
  return parts.length===2&&parts.every(x=>x&&x.length<=42&&!/[\x00-\x1f\x7f]/.test(x))?parts:null;
}
export async function makeLaunchPreview(env,id,source){
  if(env.TEST_MODE!=="true"||!["website","manual"].includes(source)||!/^[a-f0-9-]{36}$/.test(id))throw Error("Test preview only");
  const issuer=issuerAddress(env);if(!issuer)throw Error("Issuer address missing");
  const db=env.BOOKINGS;
  await db.prepare(schema).run();
  // Both sources use the same series. Existing test-receipt tables and live data are not touched.
  for(let i=0;i<8;i++){
    const prev=await db.prepare("SELECT number FROM test_launch_invoice_previews WHERE request_id=?").bind(id).first();if(prev)return prev.number;
    const number=(await db.prepare("SELECT COALESCE(MAX(number),6)+1 AS n FROM test_launch_invoice_previews").first()).n;
    const now=new Date().toISOString();
    const row={launch_preview:true,manual:source==="manual",number,offer:"monatsausblick",offer_name:source==="website"?"Monatsausblick":"Individuelle Analyse",amount_cents:source==="website"?5500:9900,customer_name:"Mara Muster",billing:{street:"Musterstraße 1",postal_code:"12345",city:"Musterstadt",country:"Deutschland"},issuer_address:issuer,paid_at:now,issued_at:now,payment_method:"Überweisung",tax_notice:launchTaxNotice};
    const bytes=receiptPDF(row);let raw="";for(let j=0;j<bytes.length;j+=8192)raw+=String.fromCharCode(...bytes.subarray(j,j+8192));
    const result=await db.prepare("INSERT INTO test_launch_invoice_previews(number,request_id,source,created_at,pdf_base64) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING").bind(number,id,source,now,btoa(raw)).run();
    if(result.meta?.changes===1||result.changes===1)return number;
  }
  throw Error("Preview allocation must be retried");
}
