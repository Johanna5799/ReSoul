// Production PDF foundation, intentionally not exposed by any route.
// This module is for domestic Kleinunternehmer transactions only.
// Verified payment, tax eligibility, customer data and actual performance status
// remain the responsibility of the integrating caller.
import {renderBookingEmail} from "./booking-email.mjs";
const enc=new TextEncoder();
const euro=c=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(c/100).replace(/[\u00a0\u202f]/g," ");
const cp1252={"€":128,"‚":130,"„":132,"…":133,"‘":145,"’":146,"“":147,"”":148,"–":150,"—":151,"Š":138,"š":154,"Ž":142,"ž":158,"Œ":140,"œ":156,"Ÿ":159,"•":149};
function hexText(v){return Array.from(String(v).normalize("NFC"),c=>{const n=c.codePointAt(0);if(n>=32&&n<=126||n>=160&&n<=255)return n.toString(16).padStart(2,"0");if(cp1252[c])return cp1252[c].toString(16).padStart(2,"0");throw Error("Character unsupported by receipt font");}).join("");}
function field(v,max){if(typeof v!=="string")throw Error("Incomplete receipt data");const s=v.trim().normalize("NFC");if(!s||s.length>max||/[\x00-\x1f\x7f]/.test(s))throw Error("Incomplete receipt data");hexText(s);return s;}
function dateOnly(v){if(typeof v!=="string"||!/^20\d\d-\d\d-\d\d$/.test(v))throw Error("Invalid payment date");const x=new Date(v+"T12:00:00Z");if(!Number.isFinite(x.getTime())||x.toISOString().slice(0,10)!==v)throw Error("Invalid payment date");return v;}
const displayDay=v=>v.split("-").reverse().join(".");
const berlinDay=v=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));
const concat=parts=>{const out=new Uint8Array(parts.reduce((t,p)=>t+p.length,0));let n=0;for(const p of parts){out.set(p,n);n+=p.length}return out;};
export const taxNotice="Für diesen Umsatz gilt die Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG.";
export function prepareLiveReceiptSnapshot(env,input){
 if(env.TEST_MODE!=="false"||env.LIVE_RECEIPTS_ENABLED!=="true"||env.KLEINUNTERNEHMER_19!=="true")throw Error("Production receipts disabled");
 const lines=String(env.RECEIPT_ISSUER_ADDRESS||"").split("|");
 if(lines.length!==2)throw Error("Missing issuer address");
 const tax=field(env.RECEIPT_ISSUER_TAX_NUMBER,24);
 if(!/^(?:DE\d{9}|\d{13}|\d{2,3}\/\d{3,4}\/\d{4,5})$/.test(tax))throw Error("Missing or invalid business tax number");
 const customer={name:field(input.name,120),street:field(input.street,100),postalCode:field(input.postalCode,20),city:field(input.city,70),country:field(input.country,55)};
 if(!["Deutschland","Germany","DE"].includes(customer.country))throw Error("Cross-border receipt requires review");
 customer.country="Deutschland";
 const kind=input.kind;if(!["advance","paid","refund"].includes(kind))throw Error("Payment kind missing");
 const service=field(input.service,100),paymentMethod=field(input.paymentMethod,40),paymentDate=dateOnly(input.paymentDate);
 if(paymentDate>berlinDay(new Date()))throw Error("Payment date is in future");
 const serviceDate=kind==="paid"?dateOnly(input.serviceDate):null;
 if(serviceDate&&serviceDate>berlinDay(new Date()))throw Error("Service date is in future");
 return {issuer:{name:"Johanna Hamann",street:field(lines[0],48),place:field(lines[1],48),country:"Deutschland",taxNumber:tax},customer,kind,service,paymentMethod,paymentDate,serviceDate,taxNotice};
}
export function renderLiveReceipt({number,issuedAt,source,amountCents,originalNumber,snapshot:s}){
 if(!Number.isSafeInteger(number)||number<7||!Number.isSafeInteger(amountCents)||amountCents<1||amountCents>100000000||!s||s.taxNotice!==taxNotice||!["advance","paid","refund"].includes(s.kind)||((source==="correction")!==(s.kind==="refund"))||s.kind==="refund"&&!Number.isSafeInteger(originalNumber))throw Error("Invalid receipt document");
 const logo=Uint8Array.from(atob(renderBookingEmail({firstName:"",offer:"monatsausblick",receiptNo:7}).inlineLogo.base64),c=>c.charCodeAt(0));
 const chunks=[],text=(x,y,size,v,font="F1",color="0.08 0.13 0.19")=>chunks.push(color+" rg BT /"+font+" "+size+" Tf 1 0 0 1 "+x+" "+y+" Tm <"+hexText(v)+"> Tj ET");
 const rect=(x,y,w,h,c)=>chunks.push(c+" rg "+x+" "+y+" "+w+" "+h+" re f");
 const rule=y=>rect(46,y,503,0.8,"0.80 0.73 0.57");
 const wrap=(v,n=66)=>{const a=[];let rem=v;while(rem.length>n){let cut=rem.lastIndexOf(" ",n);if(cut<1)cut=n;a.push(rem.slice(0,cut));rem=rem.slice(cut).trimStart();}if(rem)a.push(rem);return a;};
 chunks.push("q 86 0 0 86 46 700 cm /Logo Do Q");
 text(152,763,23,"ReSoul","F2");text(152,740,11,s.issuer.name);
 let y=724;for(const v of [s.issuer.street,s.issuer.place,s.issuer.country])for(const line of wrap(v,50)){text(152,y,10,line);y-=12;}
 text(152,y,10,"resoul99@web.de");
 rule(680);
 text(46,662,10,(s.issuer.taxNumber.startsWith("DE")?"USt-IdNr.: ":"Steuernummer: ")+s.issuer.taxNumber);
 text(46,630,24,(s.kind==="refund"?"Korrekturbeleg ":"Zahlungsbeleg ")+number,"F2");
 text(46,604,11,"Ausgestellt am "+displayDay(berlinDay(issuedAt)));
 text(46,586,11,(s.kind==="refund"?"Rückzahlung am ":"Zahlung erhalten am ")+displayDay(s.paymentDate));
 if(s.kind==="refund")text(46,568,11,"Korrektur zu Zahlungsbeleg "+originalNumber);
 if(s.kind==="paid")text(46,568,11,"Leistung erbracht am "+displayDay(s.serviceDate));
 text(46,544,12,"Kundenangaben","F2");y=525;
 for(const v of [s.customer.name,s.customer.street,s.customer.postalCode+" "+s.customer.city,s.customer.country])for(const line of wrap(v)){text(46,y,10,line);y-=12;}
 y-=12;rect(46,y-22,503,26,"0.91 0.92 0.94");text(55,y-13,11,"Leistung","F2");text(344,y-13,11,"Anzahl","F2");text(460,y-13,11,"Betrag","F2");
 y-=42;const label=(s.kind==="advance"?"Vorauszahlung für ":s.kind==="refund"?"Rückerstattung: ":"")+s.service;
 const serviceLines=wrap(label,38);for(const line of serviceLines){text(55,y,11,line);y-=14;}
 text(357,y+14*serviceLines.length,11,"1");text(460,y+14*serviceLines.length,11,euro(s.kind==="refund"?-amountCents:amountCents));
 y-=8;rule(y);y-=26;text(285,y,12,s.kind==="refund"?"Erstattungsbetrag":"Bezahlte Gesamtsumme","F2");text(460,y,12,euro(amountCents),"F2");
 y-=24;text(46,y,11,"Zahlungsart: "+s.paymentMethod);
 y-=27;for(const line of wrap(taxNotice,72)){text(46,y,10,line);y-=14;}
 if(s.kind==="refund"){y-=8;text(46,y,10,"Der ursprüngliche Zahlungsbeleg bleibt erhalten.");}
 if(y<55)throw Error("Receipt content exceeds page");
 const content=enc.encode(chunks.join("\n"));

 const streams=(dict,bytes)=>concat([enc.encode(dict+" /Length "+bytes.length+" >>\nstream\n"),bytes,enc.encode("\nendstream")]);
 const objects=[enc.encode("<< /Type /Catalog /Pages 2 0 R >>"),enc.encode("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),enc.encode("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << /Logo 7 0 R >> >> /Contents 6 0 R >>"),enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"),enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"),streams("<<",content),streams("<< /Type /XObject /Subtype /Image /Width 400 /Height 400 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",logo)];
 let parts=[enc.encode("%PDF-1.4\n")],length=parts[0].length,offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(length);const p=concat([enc.encode((i+1)+" 0 obj\n"),objects[i],enc.encode("\nendobj\n")]);parts.push(p);length+=p.length;}
 parts.push(enc.encode("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+length+"\n%%EOF\n"));
 return concat(parts);
}
