import {renderBookingEmail} from "./booking-email.mjs";
const encoder=new TextEncoder();
const sender="resoul99@web.de";
function utf8b64(s){const bytes=encoder.encode(s);let raw="";for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(raw);}
const wrap64=s=>s.match(/.{1,76}/g)?.join("\r\n")||"";
export function makeTestMessage({number,offer,first_name,pdf_base64,manual=false,offer_name="",consent=null}){
 const snapshot=consent?JSON.parse(consent.snapshot_json):null;
 const contract=!manual&&typeof snapshot?.contract?.legalHtml==="string"?snapshot.contract:null;
 const mail=renderBookingEmail({firstName:first_name,offer,receiptNo:number,manual,offerName:offer_name,contract});
 const yearTest=!manual&&offer==="jahreskompass";
 const testSubject=yearTest?"[TEST] ReSoul – Jahreskompass (199 €) · Buchungsbestätigung":"[TEST] "+mail.subject;
 const testReceipt=yearTest?"ReSoul_TEST_Jahreskompass_Beleg_"+number+".pdf":"ReSoul_TEST_Beleg_"+number+".pdf";
 const esc=s=>String(s??"").replace(/[&<>"\x27]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","\x27":"&#39;"}[c]));
 let proof="";if(consent&&!contract){const s=snapshot;proof=["Nachweis der Buchungsbestätigungen (TEST)",s.terms,s.choice,s.ack, "Fassung: "+consent.consent_version,"Erfasst: "+consent.recorded_at].filter(Boolean).join("\n");}
 const proofHtml=proof?'<div style="padding:16px;background:#f6f1e8;color:#142338;white-space:pre-wrap">'+esc(proof)+'</div>':"";
 const b=()=> "resoul_"+crypto.randomUUID().replaceAll("-","");
 const mixed=b(),related=b(),alt=b();
 const part=(type,body)=>"Content-Type: "+type+"; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"+wrap64(utf8b64(body));
 const id="<"+crypto.randomUUID()+"@web.de>";
 const lines=[
 "From: ReSoul <"+sender+">","To: "+sender,"Subject: =?UTF-8?B?"+utf8b64(testSubject)+"?=","Date: "+new Date().toUTCString(),"Message-ID: "+id,"MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+mixed+'"',"",
 "--"+mixed,'Content-Type: multipart/related; boundary="'+related+'"',"",
 "--"+related,'Content-Type: multipart/alternative; boundary="'+alt+'"',"",
 "--"+alt,part("text/plain","TESTNACHRICHT – keine echte Buchung.\n\n"+mail.text+(proof?"\n\n"+proof:"")),
 "--"+alt,part("text/html",mail.html.replace(/<\/body>/i,proofHtml+"</body>").replace("<body ","<body ").replace(/(<body[^>]*>)/,'$1<p style="text-align:center;color:#8b2018;font-family:Arial">TESTNACHRICHT – keine echte Buchung.</p>')),
 "--"+alt+"--",
 "--"+related,'Content-Type: image/jpeg; name="resoul-email-logo.jpg"',"Content-Transfer-Encoding: base64","Content-ID: <resoul-logo>",'Content-Disposition: inline; filename="resoul-email-logo.jpg"',"",wrap64(mail.inlineLogo.base64),
 "--"+related+"--",
 "--"+mixed,'Content-Type: application/pdf; name="'+testReceipt+'"',"Content-Transfer-Encoding: base64",'Content-Disposition: attachment; filename="'+testReceipt+'"',"",wrap64(pdf_base64),
 ...(contract?["--"+mixed,'Content-Type: text/html; charset=UTF-8; name="ReSoul_TEST_Vertragsunterlagen.html"',"Content-Transfer-Encoding: base64",'Content-Disposition: attachment; filename="ReSoul_TEST_Vertragsunterlagen.html"',"",wrap64(utf8b64(contract.legalHtml))]:[]),
 "--"+mixed+"--",""];
 return {message:lines.join("\r\n"),id};
}
export async function sendTestMessage(connect,password,message){return sendMessageTo(connect,password,message,sender);}
export const validMailAddress=s=>typeof s==="string"&&s.length<=254&&/^[A-Za-z0-9.!#$%&\x27*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s);
export async function sendLiveMessage(connect,password,message,to){if(!validMailAddress(to))throw Error("Invalid recipient");return sendMessageTo(connect,password,message,to);}
async function sendMessageTo(connect,password,message,to){
 let socket,reader,writer,stage="connect",mayHaveSent=false,timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("timeout")),18000)});
 const bounded=p=>Promise.race([p,timeout]);
 try{
 socket=connect({hostname:"smtp.web.de",port:465},{secureTransport:"on",allowHalfOpen:false});
 await bounded(socket.opened);reader=socket.readable.getReader();writer=socket.writable.getWriter();
 let buf="";const dec=new TextDecoder();
 async function line(){while(!buf.includes("\n")){const {value,done}=await bounded(reader.read());if(done)throw Error("closed");buf+=dec.decode(value,{stream:true});if(buf.length>32768)throw Error("response too long");}const i=buf.indexOf("\n");const s=buf.slice(0,i).replace(/\r$/,"");buf=buf.slice(i+1);return s;}
 async function response(expected){let l,lines=[];do{l=await line();if(!/^\d{3}[- ]/.test(l)||lines.length>100)throw Error("invalid response");lines.push(l);}while(l[3]==="-");const code=Number(l.slice(0,3));if(!expected.includes(code))throw Error("SMTP "+code);return lines.join("\n");}
 async function cmd(s,codes){await bounded(writer.write(encoder.encode(s+"\r\n")));return response(codes);}
 stage="greeting";await response([220]);
 stage="ehlo";const caps=await cmd("EHLO resoul99.workers.dev",[250]);
 stage="auth";
 if(/\bAUTH\b[^\n]*\bPLAIN\b/i.test(caps))await cmd("AUTH PLAIN "+utf8b64("\0"+sender+"\0"+password),[235]);
 else if(/\bAUTH\b[^\n]*\bLOGIN\b/i.test(caps)){await cmd("AUTH LOGIN",[334]);await cmd(utf8b64(sender),[334]);await cmd(utf8b64(password),[235]);}
 else throw Error("No supported authentication");
 stage="envelope";await cmd("MAIL FROM:<"+sender+">",[250]);await cmd("RCPT TO:<"+to+">",[250,251]);
 stage="data";await cmd("DATA",[354]);mayHaveSent=true;
 const stuffed=message.replace(/(^|\r\n)\./g,"$1..");
 await bounded(writer.write(encoder.encode(stuffed+"\r\n.\r\n")));await response([250]);return {state:"sent"};
 }catch{return {state:mayHaveSent?"unknown":"failed",stage};}
 finally{clearTimeout(timer);try{reader?.releaseLock()}catch{}try{writer?.releaseLock()}catch{}try{socket?.close().catch(()=>{})}catch{}}
}



export function makeLiveMessage({number,offer,first_name,pdf_base64,snapshot_json,email}){
 if(!validMailAddress(email)||!Number.isSafeInteger(number)||number<7||typeof pdf_base64!=="string"||!pdf_base64)throw Error("Invalid live mail");
 const contract=JSON.parse(snapshot_json).contract;
 if(typeof contract?.legalHtml!=="string"||!contract.legalHtml||contract.legalHtml.includes("TEST – keine echte Buchung"))throw Error("Missing live contract");
 const mail=renderBookingEmail({firstName:first_name,offer,receiptNo:number,contract});
 const b=()=> "resoul_"+crypto.randomUUID().replaceAll("-","");
 const mixed=b(),related=b(),alt=b(),id="<"+crypto.randomUUID()+"@web.de>";
 const part=(type,body)=>"Content-Type: "+type+"; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"+wrap64(utf8b64(body));
 const lines=["From: ReSoul <"+sender+">","To: "+email,"Subject: =?UTF-8?B?"+utf8b64(mail.subject)+"?=","Date: "+new Date().toUTCString(),"Message-ID: "+id,"MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+mixed+'"',"",
 "--"+mixed,'Content-Type: multipart/related; boundary="'+related+'"',"",
 "--"+related,'Content-Type: multipart/alternative; boundary="'+alt+'"',"",
 "--"+alt,part("text/plain",mail.text),"--"+alt,part("text/html",mail.html),"--"+alt+"--",
 "--"+related,'Content-Type: image/jpeg; name="resoul-email-logo.jpg"',"Content-Transfer-Encoding: base64","Content-ID: <resoul-logo>",'Content-Disposition: inline; filename="resoul-email-logo.jpg"',"",wrap64(mail.inlineLogo.base64),"--"+related+"--",
 "--"+mixed,'Content-Type: application/pdf; name="ReSoul_Beleg_'+number+'.pdf"',"Content-Transfer-Encoding: base64",'Content-Disposition: attachment; filename="ReSoul_Beleg_'+number+'.pdf"',"",wrap64(pdf_base64),
 "--"+mixed,'Content-Type: text/html; charset=UTF-8; name="ReSoul_Vertragsunterlagen.html"',"Content-Transfer-Encoding: base64",'Content-Disposition: attachment; filename="ReSoul_Vertragsunterlagen.html"',"",wrap64(utf8b64(contract.legalHtml)),
 "--"+mixed+"--",""];
 return {message:lines.join("\r\n"),id};
}

export {sender as newsletterSender};
