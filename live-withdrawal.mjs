import {sendLiveMessage,validMailAddress} from "./smtp.mjs";
const path="/vertrag-widerrufen", inbox="/verwaltung/widerrufe";
const esc=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const idOK=s=>typeof s==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const changes=r=>Number(r?.meta?.changes??r?.changes??0);
const formatDate=s=>new Intl.DateTimeFormat("de-DE",{dateStyle:"full",timeStyle:"long",timeZone:"Europe/Berlin"}).format(new Date(s));
const alternative='<p>Du kannst deinen Widerruf auch jederzeit an <a href="mailto:resoul99@web.de">resoul99@web.de</a> senden.</p>';
const declaration=r=>"Hiermit widerrufe ich den folgenden Vertrag mit ReSoul: "+r.contract;
export async function ensureWithdrawalSchema(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS live_withdrawal_requests(id TEXT PRIMARY KEY,name TEXT NOT NULL,contract TEXT NOT NULL,email TEXT NOT NULL,received_at TEXT NOT NULL,mail_state TEXT NOT NULL CHECK(mail_state IN ('pending','sending','sent','failed','unknown')),mail_updated_at TEXT NOT NULL,handled_at TEXT)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS live_withdrawal_rate(key TEXT PRIMARY KEY,bucket INTEGER NOT NULL,n INTEGER NOT NULL)").run();
}
export function liveWithdrawalForm(page,{preview=false,error="",status=200,head=false,values={}}={}){
 const disabled=preview?" disabled":"";
 return page("Vertrag widerrufen",(preview?'<p class="panel">Geschützte Vorschau – noch keine Übermittlung möglich.</p>':'<p>Hier kannst du deinen Vertrag mit ReSoul widerrufen.</p>')+(error?'<p role="alert">'+esc(error)+'</p>':"")+'<form class="panel" method="post" action="'+path+'"><input type="hidden" name="id" value="'+esc(values.id||crypto.randomUUID())+'"><label for="wd-name">Name</label><input id="wd-name" name="name" autocomplete="name" maxlength="120" required value="'+esc(values.name)+'"'+disabled+'><label for="wd-contract">Welchen Vertrag möchtest du widerrufen?</label><textarea id="wd-contract" name="contract" maxlength="500" required placeholder="Buchungsnummer (falls bekannt), Angebot oder Buchungsdatum"'+disabled+'>'+esc(values.contract)+'</textarea><label for="wd-email">E-Mail-Adresse für die Eingangsbestätigung</label><input id="wd-email" name="email" type="email" autocomplete="email" maxlength="254" required value="'+esc(values.email)+'"'+disabled+'><button type="submit"'+disabled+'>Widerruf bestätigen</button></form><p><a href="/widerruf.html">Widerrufsbelehrung und Musterformular</a></p>'+alternative,status,head);
}
const b64=s=>btoa(Array.from(new TextEncoder().encode(s),n=>String.fromCharCode(n)).join(""));
export function makeWithdrawalMessage(r){
 if(!validMailAddress(r.email)||!idOK(r.id))throw Error("Invalid receipt");
 const body="Dein Widerruf ist bei ReSoul eingegangen.\n\n"+declaration(r)+"\nName: "+r.name+"\nE-Mail: "+r.email+"\nEingang: "+formatDate(r.received_at)+"\nZeitstempel (UTC): "+r.received_at+"\nVorgangsnummer: "+r.id+"\n\nDiese Nachricht bestätigt den Eingang deiner Erklärung. ReSoul bearbeitet deinen Widerruf und klärt gegebenenfalls die Rückzahlung.\n\nReSoul · Johanna Hamann\nresoul99@web.de";
 return ["From: ReSoul <resoul99@web.de>","To: "+r.email,"Subject: =?UTF-8?B?"+b64("ReSoul – Eingangsbestätigung deines Widerrufs")+"?=","Date: "+new Date().toUTCString(),"Message-ID: <withdrawal-"+r.id+"@web.de>","MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",b64(body).match(/.{1,76}/g).join("\r\n"),""].join("\r\n");
}
async function sendReceipt(env,r,h,retry=false){
 const db=env.BOOKINGS,now=new Date().toISOString();
 const claim=await db.prepare("UPDATE live_withdrawal_requests SET mail_state='sending',mail_updated_at=? WHERE id=? AND mail_state "+(retry?"IN ('pending','failed')":"='pending'")).bind(now,r.id).run();
 if(!changes(claim))return;
 let state="failed";
 try{
  if(env.WEBDE_APP_PASSWORD){const result=await (h.send||sendLiveMessage)(h.connect,env.WEBDE_APP_PASSWORD,makeWithdrawalMessage(r),r.email);state=["sent","failed","unknown"].includes(result?.state)?result.state:"unknown";}
 }catch{state="unknown";}
 await db.prepare("UPDATE live_withdrawal_requests SET mail_state=?,mail_updated_at=? WHERE id=? AND mail_state='sending'").bind(state,new Date().toISOString(),r.id).run();
}
async function rateOK(db,env,req,email){
 const bucket=Math.floor(Date.now()/600000);
 const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode((env.ADMIN_PASSWORD||"")+":"+bucket+":"+s))),v=>v.toString(16).padStart(2,"0")).join("");
 await db.prepare("DELETE FROM live_withdrawal_rate WHERE bucket<?").bind(bucket-1).run();
 for(const [key,limit] of [[await hash("email:"+email.toLowerCase()),6],[await hash("ip:"+(req.headers.get("CF-Connecting-IP")||"unknown")),12]]){
  const r=await db.prepare("INSERT INTO live_withdrawal_rate(key,bucket,n) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET n=n+1 WHERE n<?").bind(key,bucket,limit).run();
  if(!changes(r))return false;
 }
 return true;
}
async function readForm(req,limit){
 if(Number(req.headers.get("Content-Length")||0)>limit)throw Error("size");
 const reader=req.body?.getReader();let n=0, parts=[];
 if(!reader)return new URLSearchParams();
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();throw Error("size");}parts.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let off=0;for(const p of parts){bytes.set(p,off);off+=p.byteLength;}
 return new URLSearchParams(new TextDecoder().decode(bytes));
}
export async function liveWithdrawalRoute(req,env,h){
 const page=h.page,url=new URL(req.url),received=new Date().toISOString();
 if(env.TEST_MODE!=="false"||env.LIVE_WITHDRAWAL_ENABLED!=="true"||!await h.isolatedLiveDB(env))return page("Vertrag widerrufen","<p>Die Online-Funktion ist derzeit nicht verfügbar.</p>"+alternative,503,req.method==="HEAD");
 if(["GET","HEAD"].includes(req.method))return liveWithdrawalForm(page,{head:req.method==="HEAD"});
 if(req.method!=="POST")return page("Vertrag widerrufen","<p>Ungültige Anfrage.</p>"+alternative,405);
 if(req.headers.get("Origin")!==url.origin||!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return liveWithdrawalForm(page,{error:"Anfrage nicht erlaubt.",status:403});
 let data;try{data=await readForm(req,4096);}catch{return liveWithdrawalForm(page,{error:"Anfrage zu groß.",status:413});}
 const r={id:data.get("id"),name:(data.get("name")||"").trim(),contract:(data.get("contract")||"").trim(),email:(data.get("email")||"").trim(),received_at:received};
 if(!idOK(r.id)||!r.name||r.name.length>120||/[\x00-\x1f\x7f]/.test(r.name)||!r.contract||r.contract.length>500||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(r.contract)||!validMailAddress(r.email))return liveWithdrawalForm(page,{error:"Bitte überprüfe deine Angaben.",status:400,values:{...r,id:crypto.randomUUID()}});
 const db=env.BOOKINGS;
 let saved;
 try{
  await ensureWithdrawalSchema(db);
  const lookup=()=>db.prepare("SELECT * FROM live_withdrawal_requests WHERE id=?").bind(r.id).first();
  saved=await lookup();
  if(!saved){
   if(!await rateOK(db,env,req,r.email))return liveWithdrawalForm(page,{error:"Zu viele Anfragen. Bitte versuche es später erneut oder sende deinen Widerruf direkt per E-Mail.",status:429,values:r});
   await db.prepare("INSERT INTO live_withdrawal_requests(id,name,contract,email,received_at,mail_state,mail_updated_at) VALUES(?,?,?,?,?,'pending',?) ON CONFLICT(id) DO NOTHING").bind(r.id,r.name,r.contract,r.email,received,received).run();
   saved=await lookup();
  }
  if(!saved||saved.name!==r.name||saved.email!==r.email||saved.contract!==r.contract)return liveWithdrawalForm(page,{error:"Bitte sende das Formular erneut.",status:409,values:{...r,id:crypto.randomUUID()}});
 }catch{return liveWithdrawalForm(page,{error:"Der Eingang konnte nicht sicher gespeichert werden. Bitte sende deinen Widerruf direkt per E-Mail.",status:503,values:r});}
 // The declaration is durable before attempting SMTP. A repeated POST never resends an accepted message.
 try{await sendReceipt(env,saved,h);saved=await db.prepare("SELECT * FROM live_withdrawal_requests WHERE id=?").bind(r.id).first()||saved;}catch{}
 return page("Widerruf eingegangen",'<section class="panel"><p>Dein Widerruf ist eingegangen.</p><p>'+esc(declaration(saved)).replaceAll("\n","<br>")+'</p><p>Name: '+esc(saved.name)+'<br>Eingang: '+esc(formatDate(saved.received_at))+'<br>Vorgangsnummer: '+esc(saved.id)+'</p><p>'+(saved.mail_state==="sent"?"Die Eingangsbestätigung wurde an deine E-Mail-Adresse versendet.":"Die Eingangsbestätigung konnte noch nicht sicher per E-Mail versendet werden. Bitte bewahre diese Bestätigung auf. ReSoul kann den Versand im Verwaltungsbereich prüfen.")+'</p></section>'+alternative,200);
}
export async function liveWithdrawalAdmin(req,env,h){
 const {adminResponse,adminLayout,adminRedirect}=h,db=env.BOOKINGS,url=new URL(req.url);
 const page=(body,status=200)=>adminResponse(adminLayout("Widerrufe",'<p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Widerrufe</h1>'+body),status);
 if(!await h.isolatedLiveDB(env))return page("<p>Nicht verfügbar.</p>",503);
 await ensureWithdrawalSchema(db);
 if(req.method==="POST"){
  if(req.headers.get("Origin")!==url.origin||!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return page("<p>Ungültige Anfrage.</p>",403);
  let d;try{d=await readForm(req,2048);}catch{return page("<p>Ungültige Anfrage.</p>",400);}
  const id=d.get("id");if(!idOK(id))return page("<p>Ungültige Anfrage.</p>",400);
  const r=await db.prepare("SELECT * FROM live_withdrawal_requests WHERE id=?").bind(id).first();if(!r)return page("<p>Nicht gefunden.</p>",404);
  if(url.pathname===inbox+"/erledigt")await db.prepare("UPDATE live_withdrawal_requests SET handled_at=COALESCE(handled_at,?) WHERE id=?").bind(new Date().toISOString(),id).run();
  else if(url.pathname===inbox+"/erneut-senden")await sendReceipt(env,r,h,true);
  else return page("<p>Nicht gefunden.</p>",404);
  return adminRedirect(inbox);
 }
 if(req.method!=="GET"||url.pathname!==inbox)return page("<p>Nicht gefunden.</p>",404);
 const count=await db.prepare("SELECT COUNT(*) AS n FROM live_withdrawal_requests WHERE handled_at IS NULL").first();
 const rows=(await db.prepare("SELECT * FROM live_withdrawal_requests ORDER BY handled_at IS NOT NULL,received_at DESC LIMIT 100").all()).results||[];
 const states={pending:"Ausstehend",sending:"Versand läuft / bei längerem Status prüfen",sent:"Vom Mailserver angenommen",failed:"Nicht versendet – erneut senden",unknown:"Versand unklar – WEB.DE prüfen; ggf. manuell bestätigen"};
 const action=(r,s,t)=>'<form method="post" action="'+inbox+'/'+s+'"><input type="hidden" name="id" value="'+esc(r.id)+'"><button>'+t+'</button></form>';
 return page('<p>'+Number(count.n)+' offene Widerrufe. Die Rückzahlung erfolgt separat nach Prüfung; hier wird keine Zahlung ausgelöst.</p>'+(!rows.length?'<p>Noch keine Widerrufe eingegangen.</p>':rows.map(r=>'<section class="panel"><h2>'+esc(r.name)+'</h2><p>'+esc(r.contract)+'</p><p>'+esc(r.email)+'<br>Eingang: '+esc(formatDate(r.received_at))+'<br>Vorgang: '+esc(r.id)+'</p><p>Eingangsbestätigung: '+esc(states[r.mail_state]||r.mail_state)+'</p>'+(['pending','failed'].includes(r.mail_state)?action(r,"erneut-senden","Eingangsbestätigung erneut senden"):"")+(r.handled_at?'<p>Erledigt: '+esc(formatDate(r.handled_at))+'</p>':action(r,"erledigt","Als erledigt markieren"))+'</section>').join(""))+'<p>Es werden die neuesten 100 Vorgänge angezeigt (offene zuerst).</p>');
}
