// Test-only receipt generator. Production invoicing is disabled until issuer and tax settings are reviewed.
import {renderBookingEmail} from "./booking-email.mjs";
const enc=new TextEncoder();
const euro=c=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(c/100).replace(/[\u00a0\u202f]/g," ");
const date=v=>new Intl.DateTimeFormat("de-DE",{timeZone:"Europe/Berlin",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(v.replace(" ","T")+(v.endsWith("Z")?"":"Z")));
const cp1252={"€":128,"‚":130,"„":132,"…":133,"‘":145,"’":146,"“":147,"”":148,"–":150,"—":151};
function hexText(v){return Array.from(String(v).normalize("NFC"),c=>{const n=c.codePointAt(0);return (n>=32&&n<=126||n>=160&&n<=255?n:cp1252[c]||63).toString(16).padStart(2,"0")}).join("");}
const b64bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function bytes64(b){let out="";for(let i=0;i<b.length;i+=8192)out+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(out);}
function concat(parts){const out=new Uint8Array(parts.reduce((t,p)=>t+p.length,0));let n=0;for(const p of parts){out.set(p,n);n+=p.length}return out;}
export function receiptPDF(row){
 const logo=b64bytes(renderBookingEmail({firstName:"",offer:row.manual?"monatsausblick":row.offer,receiptNo:(row.manual||row.refund)?7:row.number}).inlineLogo.base64);
 const chunks=[];const text=(x,y,size,v,font="F1",color="0.08 0.13 0.19")=>chunks.push(color+" rg BT /"+font+" "+size+" Tf 1 0 0 1 "+x+" "+y+" Tm <"+hexText(v)+"> Tj ET");
 const rect=(x,y,w,h,c)=>chunks.push(c+" rg "+x+" "+y+" "+w+" "+h+" re f");
 const rule=y=>rect(46,y,503,0.8,"0.80 0.73 0.57");
 chunks.push("q 86 0 0 86 46 700 cm /Logo Do Q");
 text(152,763,23,"ReSoul","F2");text(152,740,11,"Johanna Hamann");
 const issuer=row.issuer_address||[];issuer.forEach((v,i)=>text(152,724-i*15,11,v));text(152,724-issuer.length*15,11,"resoul99@web.de");
 text(390,765,11,"TESTDOKUMENT","F2","0.65 0.18 0.13");
 text(390,744,10,"Keine echte Zahlung");
 rule(680);
 text(46,642,26,(row.manual_refund?"Test-Korrekturbeleg MR-":row.refund?"Test-Korrekturbeleg R-":row.launch_preview?"Muster-Zahlungsbeleg ":row.manual?"Test-Rechnung M-":"Test-Beleg ")+row.number,"F2");text(46,617,11,"Ausgestellt am "+date(row.issued_at));text(46,600,11,(row.manual_refund?"Rückzahlung am ":row.refund?"Stripe-Erstattungsbuchung am ":"Zahlung bestätigt am ")+date(row.paid_at));
 if(row.refund)text(46,580,11,(row.manual_refund?"Korrektur zu Test-Rechnung M-":"Korrektur zu Test-Beleg ")+row.original_number);
 text(46,559,12,"Kundenangaben","F2");
 const wrap=v=>Array.from(String(v||"").normalize("NFC").match(/.{1,55}/gu)||[]);
 let y=537;
 const lines=[...wrap(row.customer_name),...(row.billing?[...wrap(row.billing.street),...wrap(row.billing.postal_code+" "+row.billing.city),...wrap(row.billing.country)]:[])];
 for(const line of lines){text(46,y,10,line);y-=12;}
 rect(46,382,503,30,"0.91 0.92 0.94");text(55,393,11,"Leistung","F2");text(340,393,11,"Anzahl","F2");text(460,393,11,"Gesamtpreis","F2");
 if(row.manual){const lines=String(row.offer_name).match(/.{1,23}/gu)||[];lines.forEach((v,i)=>text(55,356-i*12,10,v));}else text(55,356,12,row.offer_name);text(357,356,12,"1");text(460,356,12,euro(row.amount_cents));
 rule(338);
 text(322,303,12,row.refund?"Erstattungsbetrag":"Gesamtsumme","F2");text(460,303,12,euro(row.amount_cents),"F2");
 if(!row.refund){text(322,278,12,"Bezahlte Summe","F2");text(460,278,12,euro(row.amount_cents),"F2");}else text(46,278,11,"Der ursprüngliche Test-Beleg bleibt erhalten.");
 text(46,230,11,"Zahlungsart: "+(row.manual?row.payment_method:"Stripe")+" (Testmodus)");
 if(row.manual||row.launch_preview)text(46,665,10,"Steuernummer: TEST (Platzhalter)");
 if(row.launch_preview){const lines=[];let line="";for(const word of String(row.tax_notice).split(" ")){if(line.length+word.length+1>68){lines.push(line);line=word;}else line+=(line?" ":"")+word;}if(line)lines.push(line);lines.forEach((v,i)=>text(46,207-i*15,10,v));}else{text(46,207,10,"Testhinweis: Bei Anwendung der Kleinunternehmerregelung gilt die");
 text(46,192,10,"Steuerbefreiung nach § 19 UStG. Keine echte Rechnung.");}
 rect(46,87,503,48,"0.96 0.95 0.91");
 text(58,116,11,"Nur für Testzwecke. Nicht zur Buchhaltung verwenden.","F2");text(58,99,10,"Keine echte Zahlung und keine steuerliche Gültigkeit.");
 const content=enc.encode(chunks.join("\n"));
 const streams=(dict,bytes)=>concat([enc.encode(dict+" /Length "+bytes.length+" >>\nstream\n"),bytes,enc.encode("\nendstream")]);
 const objects=[enc.encode("<< /Type /Catalog /Pages 2 0 R >>"),enc.encode("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),enc.encode("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << /Logo 7 0 R >> >> /Contents 6 0 R >>"),enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"),enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"),streams("<<",content),streams("<< /Type /XObject /Subtype /Image /Width 400 /Height 400 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",logo)];
 let parts=[enc.encode("%PDF-1.4\n")],length=parts[0].length,offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(length);const p=concat([enc.encode((i+1)+" 0 obj\n"),objects[i],enc.encode("\nendobj\n")]);parts.push(p);length+=p.length;}
 parts.push(enc.encode("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+length+"\n%%EOF\n"));
 return concat(parts);
}
export function receiptsEnabled(env){return env.TEST_MODE==="true"&&env.RECEIPTS_ENABLED!=="false";}
export async function makeTestReceipt(env,intent,booking,session){
 if(!receiptsEnabled(env)||!intent||booking.status!=="paid"||session.currency!=="eur"||session.amount_total!==intent.amount_cents||!session.id.startsWith("cs_test_"))throw Error("Invalid receipt");
 const db=env.BOOKINGS;
 for(let i=0;i<8;i++){
   const found=await db.prepare("SELECT number FROM test_receipts WHERE booking_id=?").bind(booking.id).first();if(found)return found.number;
   const issuer=String(env.RECEIPT_ISSUER_ADDRESS||"").split("|").map(v=>v.trim());
   if(issuer.length!==2||issuer.some(v=>!v||v.length>42||/[\x00-\x1f\x7f]/.test(v)))throw Error("Receipt issuer address not configured");
   const next=await db.prepare("SELECT COALESCE(MAX(number),6)+1 AS number FROM test_receipts").first();
   const row={number:next.number,booking_id:booking.id,customer_name:booking.name,issuer_address:issuer,billing:booking.billing||null,offer:booking.offer,offer_name:intent.offer_name,amount_cents:intent.amount_cents,paid_at:booking.paid_at,issued_at:new Date().toISOString()};
   const pdf=bytes64(receiptPDF(row)); 
   const result=await db.prepare("INSERT INTO test_receipts(number,booking_id,customer_name,offer_name,amount_cents,paid_at,issued_at,pdf_base64) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING").bind(row.number,row.booking_id,row.customer_name,row.offer_name,row.amount_cents,row.paid_at,row.issued_at,pdf).run();
   if(result.meta?.changes===1||result.changes===1)return row.number;
 }
 throw Error("Receipt allocation must be retried");
}



