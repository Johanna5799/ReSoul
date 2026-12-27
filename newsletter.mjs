import {sendLiveMessage,validMailAddress,newsletterSender} from "./smtp.mjs";
import {newsletterLogo} from "./booking-email.mjs";

const origin="https://re-soul.de";
const base="/verwaltung/newsletter";
export const consentText="Ich möchte den wöchentlichen ReSoul-Newsletter mit Bewusstseinsimpulsen, astrologischen Themen, Neuigkeiten und Angeboten per E-Mail erhalten. Ich kann mich jederzeit abmelden.";
const consentVersion="newsletter-2026-12-27-v1";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const now=()=>Math.floor(Date.now()/1000);
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,"0")).join("");
const validToken=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const schemas=[
 "CREATE TABLE IF NOT EXISTS newsletter_settings(id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 0, test_state TEXT, test_at INTEGER)",
 "CREATE TABLE IF NOT EXISTS newsletter_subscribers(id TEXT PRIMARY KEY,email TEXT UNIQUE,state TEXT NOT NULL,requested_at INTEGER NOT NULL,confirmed_at INTEGER,confirm_hash TEXT UNIQUE,unsubscribe_token TEXT UNIQUE,consent_version TEXT NOT NULL,consent_text TEXT NOT NULL,mail_state TEXT,unsubscribed_at INTEGER)",
 "CREATE TABLE IF NOT EXISTS newsletter_campaigns(id TEXT PRIMARY KEY,subject TEXT NOT NULL,body TEXT NOT NULL,state TEXT NOT NULL,created_at INTEGER NOT NULL,queued_at INTEGER)",
 "CREATE TABLE IF NOT EXISTS newsletter_deliveries(campaign_id TEXT NOT NULL,subscriber_id TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'queued',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,stage TEXT,PRIMARY KEY(campaign_id,subscriber_id))",
 "CREATE INDEX IF NOT EXISTS newsletter_delivery_queue ON newsletter_deliveries(state,created_at)",
 "CREATE TABLE IF NOT EXISTS newsletter_rate(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires_at INTEGER NOT NULL)"
];
const query=(db,sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
const run=(db,sql,...args)=>query(db,sql,...args).run();
const first=(db,sql,...args)=>query(db,sql,...args).first();
const rows=async(db,sql,...args)=>(await query(db,sql,...args).all()).results||[];
const changed=r=>Number(r.meta?.changes||0);
async function setup(db){
 await db.batch(schemas.map(s=>db.prepare(s)));
 await run(db,"INSERT OR IGNORE INTO newsletter_settings(id) VALUES(1)");
}
async function cleanup(db){
 await db.batch([
  query(db,"DELETE FROM newsletter_subscribers WHERE state='pending' AND requested_at<?",now()-172800),
  query(db,"DELETE FROM newsletter_rate WHERE expires_at<?",now()),
  query(db,"UPDATE newsletter_deliveries SET state='unknown',stage='interrupted',updated_at=? WHERE state='sending' AND updated_at<?",now(),now()-900)
 ]);
}
const settings=db=>first(db,"SELECT * FROM newsletter_settings WHERE id=1");
export async function newsletterStatus(env,{siteReady}){
 if(!await siteReady(env))return false;
 try{return (await settings(env.BOOKINGS))?.enabled===1&&!!env.WEBDE_APP_PASSWORD;}catch{return false;}
}
async function limited(db,key,limit,expires){
 const result=await first(db,"INSERT INTO newsletter_rate(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<? RETURNING count",key,expires,limit);
 return !result;
}
async function readForm(req,max=30000){
 if(!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return null;
 const n=Number(req.headers.get("Content-Length")||0);if(n>max)return null;
 const reader=req.body?.getReader();if(!reader)return null;
 const dec=new TextDecoder();let raw="",size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return null;}raw+=dec.decode(value,{stream:true});}raw+=dec.decode();}finally{reader.releaseLock();}
 return new URLSearchParams(raw);
}
const b64=s=>{let out="";const b=new TextEncoder().encode(s);for(let i=0;i<b.length;i+=8192)out+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(out)};
const wrap=s=>s.match(/.{1,76}/g)?.join("\r\n")||"";
const paragraphs=s=>esc(s).split(/\n\s*\n/).map(x=>'<p style="margin:0 0 16px;line-height:1.6">'+x.replace(/\n/g,"<br>")+"</p>").join("");
export function makeNewsletterMail({to,subject,body,link,kind="campaign"}){
 if(!validMailAddress(to)||typeof subject!=="string"||/[\r\n\x00]/.test(subject)||subject.length>160)throw Error("Invalid e-mail");
 if(!link.startsWith(origin+"/newsletter/"))throw Error("Invalid newsletter link");
 const confirmation=kind==="confirm";
 const mailId=crypto.randomUUID(),logoCid="resoul-logo."+mailId+"@re-soul.de",htmlCid="resoul-html."+mailId+"@re-soul.de";
 const action=confirmation?"Anmeldung bestätigen":kind==="test"?"Nur Vorschau – keine Abmeldung":"Newsletter abmelden";
 const html='<html lang="de"><body style="margin:0;background:#f3efe6;font:16px Arial;color:#142338"><div style="max-width:620px;margin:auto;background:#fff"><div style="background:#061528;text-align:center;padding:20px"><img src="cid:'+logoCid+'" width="144" height="144" alt="ReSoul" style="display:block;margin:auto;color:#edcc86;font:normal 26px Georgia,serif"></div><div style="padding:24px"><h1 style="font:normal 26px Georgia;color:#664a25">'+esc(subject)+'</h1>'+paragraphs(body)+(confirmation?'<p style="margin:22px 0"><a style="color:#664a25;text-decoration:underline" href="'+esc(link)+'">'+action+'</a></p>':'')+'<div style="font-size:12px;line-height:1.6;color:#516174;margin-top:28px;padding-top:12px;border-top:1px solid #e6dfd1"><div>ReSoul · Johanna Hamann · <a style="color:#516174;text-decoration:underline" href="'+origin+'/impressum.html">Impressum</a> · <a style="color:#516174;text-decoration:underline" href="'+origin+'/datenschutz.html">Datenschutz</a></div>'+(confirmation?'':kind==="test"?'<div style="margin-top:5px">Newsletter abmelden (Vorschau)</div>':'<div style="margin-top:5px"><a style="font-size:12px;color:#516174;text-decoration:underline" href="'+esc(link)+'">Newsletter abmelden</a></div>')+'</div></div></div></body></html>';
 const plain=subject+"\n\n"+body+"\n\n"+action+": "+link+"\n\nReSoul · Johanna Hamann\n"+origin+"/impressum.html\n"+origin+"/datenschutz.html";
 const related="rs_"+token(),alt="rs_"+token();
 const part=(type,text,cid="")=>"Content-Type: "+type+"; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n"+(cid?"Content-ID: <"+cid+">\r\n":"")+"\r\n"+wrap(b64(text));
 return ["From: ReSoul <"+newsletterSender+">","To: "+to,"Subject: =?UTF-8?B?"+b64(subject)+"?=","Date: "+new Date().toUTCString(),"Message-ID: <"+mailId+"@web.de>","MIME-Version: 1.0",...(kind==="campaign"?["List-Unsubscribe: <"+link+">"]:[]),
 'Content-Type: multipart/alternative; boundary="'+alt+'"',"",
 "--"+alt,part("text/plain",plain),
 "--"+alt,'Content-Type: multipart/related; boundary="'+related+'"; type="text/html"; start="<'+htmlCid+'>"',"",
 "--"+related,part("text/html",html,htmlCid),
 "--"+related,'Content-Type: image/jpeg; name="resoul-logo.jpg"',"Content-Transfer-Encoding: base64","Content-ID: <"+logoCid+">",'Content-Disposition: inline; filename="resoul-logo.jpg"',"",wrap(newsletterLogo),"--"+related+"--",
 "--"+alt+"--",""].join("\r\n");
}
const page=(title,body,status=200,extraHeaders={})=>new Response('<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(title)+' | ReSoul</title><style>body{background:#020812;color:#f5ecdc;font:16px/1.6 Arial,sans-serif;margin:0}main{max-width:540px;margin:12vh auto;padding:24px}h1{font:normal 30px Georgia;color:#edcc86}button{background:#edcc86;color:#071321;border:0;border-radius:22px;padding:12px 20px;font:bold 16px Arial;cursor:pointer}a{color:#edcc86}</style><main><h1>'+esc(title)+'</h1>'+body+'<p><a href="/">Zurück zu ReSoul</a></p></main></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",...extraHeaders}});
const signupResult=()=>page("Fast geschafft!", "<p>Bitte bestätige deine Anmeldung über den Link in deiner Bestätigungsmail.</p><p>Schau auch im Spam-Ordner nach, falls du die E-Mail nicht findest. Wenn du bereits angemeldet bist, musst du nichts weiter tun.</p>");
export async function newsletterPublic(req,env,url,{connect,siteReady,isolated}){
 if(!await isolated(env)||url.origin!==origin)return page("Newsletter","<p>Der Newsletter ist noch nicht verfügbar.</p>",503);
 const path=url.pathname;if(!["/newsletter/anmelden","/newsletter/bestaetigen","/newsletter/abmelden"].includes(path))return page("Newsletter","<p>Seite nicht gefunden.</p>",404);
 const db=env.BOOKINGS;try{if(!await settings(db))return page("Newsletter","<p>Die Anmeldung ist noch nicht freigeschaltet.</p>",503);}catch{return page("Newsletter","<p>Die Anmeldung ist noch nicht freigeschaltet.</p>",503);}
 if(path==="/newsletter/anmelden"&&req.method==="POST"){
  if(!await siteReady(env)||(await settings(db)).enabled!==1||!env.WEBDE_APP_PASSWORD)return page("Newsletter","<p>Die Anmeldung ist noch nicht freigeschaltet.</p>",503);
  if(req.headers.get("Origin")!==origin)return page("Newsletter","<p>Bitte nutze das Formular auf ReSoul.</p>",403);
  const f=await readForm(req,2048);if(!f||f.get("consent")!=="yes"||f.get("website"))return page("Newsletter","<p>Bitte fülle das Anmeldeformular aus.</p>",400);
  const email=(f.get("email")||"").trim().toLowerCase();if(!validMailAddress(email))return page("Newsletter","<p>Bitte gib eine gültige E-Mail-Adresse ein.</p>",400);
  const t=now(),hour=Math.floor(t/3600),ip=req.headers.get("CF-Connecting-IP")||"unknown";
  const ipKey=await hash(env.ADMIN_PASSWORD+"|newsletter|"+hour+"|"+ip);
  if(await limited(db,"ip:"+ipKey,3,(hour+1)*3600)||await limited(db,"hour:"+hour,12,(hour+1)*3600)||await limited(db,"day:"+Math.floor(t/86400),30,(Math.floor(t/86400)+1)*86400))return signupResult();
  const confirm=token(),ch=await hash(confirm),uid=crypto.randomUUID(),unsub=token();
  const result=await run(db,"INSERT INTO newsletter_subscribers(id,email,state,requested_at,confirm_hash,unsubscribe_token,consent_version,consent_text,mail_state) VALUES(?,?,'pending',?,?,?,?,?,'sending') ON CONFLICT(email) DO UPDATE SET requested_at=excluded.requested_at,confirm_hash=excluded.confirm_hash,consent_version=excluded.consent_version,consent_text=excluded.consent_text,mail_state='sending' WHERE newsletter_subscribers.state='pending' AND newsletter_subscribers.requested_at<?",uid,email,t,ch,unsub,consentVersion,consentText,t-3600);
  if(changed(result)){
   const message=makeNewsletterMail({to:email,subject:"Bitte bestätige deine ReSoul-Anmeldung",body:"Du hast den ReSoul-Newsletter angefragt. Bitte bestätige deine E-Mail-Adresse über den folgenden Link.\n\nFalls du dich nicht angemeldet hast, ignoriere diese Nachricht einfach.",link:origin+"/newsletter/bestaetigen?t="+confirm,kind:"confirm"});
   const sent=await sendLiveMessage(connect,env.WEBDE_APP_PASSWORD,message,email);
   await run(db,"UPDATE newsletter_subscribers SET mail_state=? WHERE confirm_hash=?",sent.state,ch);
  }
  return signupResult();
 }
 const confirm=path==="/newsletter/bestaetigen",unsub=path==="/newsletter/abmelden";
 if(!confirm&&!unsub)return page("Newsletter","<p>Seite nicht gefunden.</p>",404);
 if(req.method!=="GET"&&req.method!=="POST")return page("Newsletter","<p>Anfrage nicht erlaubt.</p>",405);
 const f=req.method==="POST"?await readForm(req,2048):null;
 // The unguessable single-use confirmation token is the credential; some mail webviews omit or null the Origin header.
 if(req.method==="POST"&&!f)return page("Newsletter","<p>Anfrage nicht erlaubt.</p>",403);
 const t=req.method==="POST"?f.get("t"):url.searchParams.get("t");
 if(!validToken(t))return page("Newsletter","<p>Dieser Link ist ungültig oder abgelaufen.</p>",400);
 const v=confirm?await hash(t):t;
 // Browser-issued user-navigation signals distinguish a real click from ordinary URL prefetches.
 const userNavigation=req.method==="GET"&&req.headers.get("Sec-Fetch-User")==="?1"&&req.headers.get("Sec-Fetch-Mode")==="navigate"&&req.headers.get("Sec-Fetch-Dest")==="document";
 if(confirm&&(req.method==="POST"||userNavigation)){
  const r=await run(db,"UPDATE newsletter_subscribers SET state='active',confirmed_at=?,confirm_hash=NULL WHERE confirm_hash=? AND state='pending' AND requested_at>=?",now(),v,now()-172800);
  return page(changed(r)?"Willkommen bei ReSoul":"Newsletter",changed(r)?"<p>Deine Anmeldung ist bestätigt. Schön, dass du dabei bist!</p>":"<p>Dieser Link ist abgelaufen oder bereits verwendet.</p>");
 }
 if(req.method==="GET"){
  const row=confirm?await first(db,"SELECT id FROM newsletter_subscribers WHERE confirm_hash=? AND state='pending' AND requested_at>=?",v,now()-172800):await first(db,"SELECT id FROM newsletter_subscribers WHERE unsubscribe_token=? AND email IS NOT NULL",v);
  if(!row)return page("Newsletter","<p>Dieser Link ist nicht mehr gültig oder wurde bereits verwendet.</p>");
  if(confirm){
   // A passive GET by a mail gateway must not change subscription state.
   // In a visible browser, submit the confirmation automatically, with an explicit fallback for clients without JavaScript.
   const nonce=token();
   return page("Einen Moment bitte",'<p>Deine Anmeldung wird bestätigt …</p><form method="post" action="/newsletter/bestaetigen" id="newsletter-confirm"><input type="hidden" name="t" value="'+esc(t)+'"><button>Falls nötig, Anmeldung abschließen</button></form><script nonce="'+nonce+'">function complete(){if(document.visibilityState==="visible"&&!navigator.webdriver){document.getElementById("newsletter-confirm").submit();}}if(document.visibilityState==="visible"){complete();}else{document.addEventListener("visibilitychange",complete,{once:true});}</script>',200,{"Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
  }
  return page("Newsletter abmelden",'<p>Möchtest du dich vom ReSoul-Newsletter abmelden?</p><form method="post" action="/newsletter/abmelden"><input type="hidden" name="t" value="'+esc(t)+'"><button>Jetzt abmelden</button></form>');
 }
 const row=await first(db,"SELECT id FROM newsletter_subscribers WHERE unsubscribe_token=?",v);
 if(row)await db.batch([query(db,"UPDATE newsletter_subscribers SET state='unsubscribed',email=NULL,confirm_hash=NULL,unsubscribe_token=NULL,unsubscribed_at=? WHERE id=?",now(),row.id),query(db,"UPDATE newsletter_deliveries SET state='skipped',updated_at=? WHERE subscriber_id=? AND state='queued'",now(),row.id)]);
 return page("Abmeldung","<p>Du bist abgemeldet und erhältst keine weiteren ReSoul-Newsletter.</p>");
}
const time=t=>t?new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Berlin"}).format(t*1000):"–";
const button=(action,label,hidden="")=>'<form method="post" action="'+base+'/'+action+'">'+hidden+'<button>'+label+'</button></form>';
const hidden=(name,value)=>'<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">';
const field=(name,value="")=>hidden(name,value);
export async function newsletterAdmin(req,env,url,{connect,layout,response,redirect,siteReady}){
 const db=env.BOOKINGS;await setup(db);await cleanup(db);
 const action=url.pathname.slice(base.length).replace(/^\//,""),reqMethod=req.method;
 const render=(body,status=200)=>response(layout("Newsletter",'<p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Newsletter</h1><div class="newsletter-admin">'+body+'</div>').replace("</style>",".newsletter-admin .order{margin:0 0 18px}.newsletter-admin label{display:block}.newsletter-admin label:has(input[type=checkbox]){display:flex;align-items:flex-start;gap:9px;margin:12px 0}.newsletter-admin input[type=checkbox]{width:17px;height:17px;margin:3px 0 0;flex:none;accent-color:#edcc86}.newsletter-admin button:disabled{opacity:.5;cursor:default}.newsletter-admin h2{color:#edcc86}</style>"),status);
 const err=message=>render('<p class="notice">'+esc(message)+'</p><p><a style="color:#edcc86" href="'+base+'">Zurück zum Newsletter</a></p>',400);
 const S=await settings(db);
 if(reqMethod==="POST"){
  const f=await readForm(req);if(!f)return err("Ungültige Eingabe.");
  if(action==="test"){
   if(!env.WEBDE_APP_PASSWORD)return err("Die ReSoul-Mailanbindung ist nicht eingerichtet.");
   if(S.test_at&&now()-S.test_at<60)return err("Bitte warte einen Moment bis zum nächsten Test.");
   await run(db,"UPDATE newsletter_settings SET test_at=?,test_state='sending' WHERE id=1",now());
   const msg=makeNewsletterMail({to:newsletterSender,subject:"ReSoul-Newsletter · Testmail",body:"Das ist deine private Newsletter-Testmail. Sie wurde nur an deine eigene ReSoul-Adresse verschickt. Prüfe Logo, Darstellung und Text.",link:origin+"/newsletter/abmelden?t="+token(),kind:"test"});
   const sent=await sendLiveMessage(connect,env.WEBDE_APP_PASSWORD,msg,newsletterSender);
   await run(db,"UPDATE newsletter_settings SET test_state=? WHERE id=1",sent.state);
  }else if(action==="test-abmeldung"){
   if(!env.WEBDE_APP_PASSWORD||!S.enabled||f.get("confirm")!=="yes")return err("Bitte aktiviere den Newsletter und bestätige den einzelnen Testversand.");
   const sub=await first(db,"SELECT email,unsubscribe_token FROM newsletter_subscribers WHERE id=? AND state='active' AND email IS NOT NULL",f.get("id"));
   if(!sub?.email||!validToken(sub.unsubscribe_token))return err("Diese Adresse ist nicht mehr als bestätigt angemeldet.");
   const hour=Math.floor(now()/3600);
   if(await limited(db,"admin-test:"+hour,5,(hour+1)*3600))return err("Das Testlimit ist erreicht. Bitte versuche es später erneut.");
   const message=makeNewsletterMail({to:sub.email,subject:"ReSoul-Newsletter · Abmeldetest",body:"Dies ist eine einzelne Testnachricht. Über den Link in der Fußzeile kannst du deine Newsletter-Anmeldung wirklich beenden.",link:origin+"/newsletter/abmelden?t="+sub.unsubscribe_token,kind:"campaign"});
   const sent=await sendLiveMessage(connect,env.WEBDE_APP_PASSWORD,message,sub.email);
   return render('<p class="notice">'+(sent.state==="sent"?"Die Testnachricht wurde vom Mailserver angenommen. Bitte prüfe dein Postfach und den Abmeldelink.":"Der Versand konnte nicht eindeutig bestätigt werden. Bitte prüfe dein Postfach, bevor du den Test wiederholst.")+'</p><p><a style="color:#edcc86" href="'+base+'">Zurück zum Newsletter</a></p>');
  }else if(action==="aktivieren"){
   if(S.test_state!=="sent"||f.get("received")!=="yes"||!env.WEBDE_APP_PASSWORD)return err("Bestätige zunächst den erfolgreichen Empfang deiner Testmail.");
   await run(db,"UPDATE newsletter_settings SET enabled=1 WHERE id=1");
  }else if(action==="pausieren"){
   await run(db,"UPDATE newsletter_settings SET enabled=0 WHERE id=1");
  }else if(action==="abmelden"){
   if(f.get("confirm")!=="yes")return err("Bitte bestätige die Abmeldung.");
   const id=f.get("id");
   await db.batch([query(db,"UPDATE newsletter_subscribers SET state='unsubscribed',email=NULL,confirm_hash=NULL,unsubscribe_token=NULL,unsubscribed_at=? WHERE id=? AND email IS NOT NULL",now(),id),query(db,"UPDATE newsletter_deliveries SET state='skipped',updated_at=? WHERE subscriber_id=? AND state='queued'",now(),id)]);
  }else if(action==="entwurf"){
   const subject=(f.get("subject")||"").trim(),body=(f.get("body")||"").trim();
   if(!subject||subject.length>120||/[\r\n\x00]/.test(subject)||!body||body.length>10000)return err("Betreff und Text fehlen oder sind zu lang.");
   const id=f.get("id");
   if(id){const r=await run(db,"UPDATE newsletter_campaigns SET subject=?,body=? WHERE id=? AND state='draft'",subject,body,id);if(!changed(r))return err("Der Entwurf ist nicht mehr verfügbar.");return redirect(base+"?draft="+encodeURIComponent(id));}
   const newId=crypto.randomUUID();await run(db,"INSERT INTO newsletter_campaigns(id,subject,body,state,created_at) VALUES(?,?,?,'draft',?)",newId,subject,body,now());return redirect(base+"?draft="+newId);
  }else if(action==="versenden"){
   if(!S.enabled||!await siteReady(env)||f.get("confirm")!=="yes")return err("Freigabe fehlt oder Newsletter befindet sich noch in Vorbereitung.");
   const id=f.get("id"),c=await first(db,"SELECT id FROM newsletter_campaigns WHERE id=? AND state='draft'",id);
   if(!c)return err("Dieser Entwurf ist bereits freigegeben oder nicht verfügbar.");
   const active=await first(db,"SELECT COUNT(*) AS n FROM newsletter_subscribers WHERE state='active' AND email IS NOT NULL");
   if(!active.n)return err("Es gibt noch keine bestätigten Abonnenten.");
   const t=now();
   await db.batch([query(db,"INSERT OR IGNORE INTO newsletter_deliveries(campaign_id,subscriber_id,state,created_at,updated_at) SELECT ?,id,'queued',?,? FROM newsletter_subscribers WHERE state='active' AND email IS NOT NULL AND EXISTS (SELECT 1 FROM newsletter_campaigns WHERE id=? AND state='draft')",id,t,t,id),query(db,"UPDATE newsletter_campaigns SET state='queued',queued_at=? WHERE id=? AND state='draft'",t,id)]);
  }else return err("Aktion nicht gefunden.");
  return redirect(base);
 }
 if(reqMethod!=="GET"||action)return err("Seite nicht gefunden.");
 const counts=await rows(db,"SELECT state,COUNT(*) AS n FROM newsletter_subscribers GROUP BY state"),count=state=>Number(counts.find(r=>r.state===state)?.n||0);
 const subs=await rows(db,"SELECT id,email,state,requested_at,confirmed_at,mail_state FROM newsletter_subscribers WHERE email IS NOT NULL ORDER BY requested_at DESC LIMIT 200");
 const campaigns=await rows(db,"SELECT c.*, (SELECT COUNT(*) FROM newsletter_deliveries WHERE campaign_id=c.id AND state='queued') AS pending,(SELECT COUNT(*) FROM newsletter_deliveries WHERE campaign_id=c.id AND state='sent') AS sent,(SELECT COUNT(*) FROM newsletter_deliveries WHERE campaign_id=c.id AND state IN ('failed','unknown')) AS failed,(SELECT COUNT(*) FROM newsletter_deliveries WHERE campaign_id=c.id AND state='sending') AS sending,(SELECT COUNT(*) FROM newsletter_deliveries WHERE campaign_id=c.id AND state='skipped') AS skipped FROM newsletter_campaigns c ORDER BY created_at DESC LIMIT 50");
 const draft=campaigns.find(c=>c.id===url.searchParams.get("draft")&&c.state==="draft");
 const testLabel=({sent:"Vom Mailserver angenommen",failed:"Fehlgeschlagen",unknown:"Unklar – bitte prüfen",sending:"Versand läuft"})[S.test_state]||"Noch nicht getestet";
 let body='<p class="muted">Schreibe deinen wöchentlichen ReSoul-Impuls und gib ihn bewusst zum Versand frei.</p><div class="stats">'+[["Bestätigt",count("active")],["Warten auf Bestätigung",count("pending")],["Abgemeldet",count("unsubscribed")]].map(([l,n])=>'<div class="stat"><b>'+n+'</b>'+l+'</div>').join("")+'</div>';
 body+='<div class="order"><h2>Versandeinrichtung</h2><p>Status: '+(S.enabled?"Anmeldung und Versand freigegeben":"Noch deaktiviert")+' · Test: '+esc(testLabel)+'</p><p class="muted">Die Testmail geht ausschließlich an deine ReSoul-Adresse. Aktiviere erst, wenn sie angekommen ist und du den Versand über diese Mailanbindung geprüft hast.</p>'+button("test","Private Testmail senden")+(S.enabled?button("pausieren","Anmeldung und Versand pausieren"):'<form method="post" action="'+base+'/aktivieren"><label><input type="checkbox" name="received" value="yes" required> Ich habe die Testmail erhalten und möchte den Newsletter freigeben.</label><button '+(S.test_state==="sent"?"":"disabled")+' >Aktivieren</button></form>')+'</div>';
 const activeSubs=subs.filter(s=>s.state==="active");
 if(activeSubs.length)body+='<div class="order"><h2>Abmeldung testen</h2><p class="muted">Sende eine einzelne Nachricht mit einem echten Abmeldelink an deine eigene bestätigte Testadresse. Ein Klick auf diesen Link und die Bestätigung beenden die Anmeldung tatsächlich.</p><form method="post" action="'+base+'/test-abmeldung"><label for="newsletter-test-id">Bestätigte Testadresse</label><select id="newsletter-test-id" name="id" required style="width:100%;margin:8px 0 12px"><option value="">Bitte auswählen</option>'+activeSubs.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.email)+'</option>').join("")+'</select><label><input type="checkbox" name="confirm" value="yes" required> Ich bestätige, dass dies meine eigene Testadresse ist.</label><button '+(S.enabled?"":"disabled")+'>Abmeldetest senden</button></form></div>';
 body+='<div class="order"><h2>'+(draft?"Entwurf bearbeiten":"Newsletter schreiben")+'</h2><form method="post" action="'+base+'/entwurf">'+(draft?field("id",draft.id):"")+'<label for="subject">Betreff</label><input id="subject" name="subject" required maxlength="120" value="'+esc(draft?.subject||"")+'"><label for="body">Dein Newsletter</label><textarea id="body" name="body" rows="12" maxlength="10000" required style="width:100%;margin:8px 0 16px;padding:12px;background:#071321;color:#f5ecdc;border:1px solid #665637;border-radius:8px;font:inherit">'+esc(draft?.body||"")+'</textarea><button>Entwurf speichern und ansehen</button></form></div>';
 if(draft)body+='<div class="order"><h2>Vorschau</h2><h3>'+esc(draft.subject)+'</h3>'+paragraphs(draft.body)+'<p class="muted">Logo, Impressum und individueller Abmeldelink werden automatisch ergänzt.</p><form method="post" action="'+base+'/versenden">'+field("id",draft.id)+'<p>Empfänger: '+count("active")+' bestätigte Abonnenten</p><label><input type="checkbox" name="confirm" value="yes" required> Ich möchte diesen Newsletter an die bestätigten Abonnenten freigeben.</label><button '+(S.enabled&&count("active")>0?"":"disabled")+'>Versand freigeben</button></form></div>';
 body+='<h2>Newsletter-Archiv</h2>'+ (campaigns.map(c=>'<div class="order"><strong>'+esc(c.subject)+'</strong><p class="muted">'+time(c.created_at)+' · '+(c.state==="draft"?'Entwurf · <a style="color:#edcc86" href="'+base+'?draft='+esc(c.id)+'">Bearbeiten</a>':"Angenommen: "+c.sent+" · Wartend: "+c.pending+" · Läuft: "+c.sending+" · Fehler/unklar: "+c.failed+" · Übersprungen: "+c.skipped)+'</p></div>').join("")||"<p>Noch keine Newsletter.</p>");
 body+='<h2>Abonnenten</h2><p class="muted">Die letzten 200 Anmeldungen. Nur bestätigte Adressen werden berücksichtigt.</p>'+(subs.map(s=>'<div class="order"><strong>'+esc(s.email)+'</strong><p class="muted">'+(s.state==="active"?"Bestätigt am "+time(s.confirmed_at):"Wartet seit "+time(s.requested_at)+" · Bestätigungsmail: "+esc(s.mail_state||"–"))+'</p><details><summary>Abmelden</summary><form method="post" action="'+base+'/abmelden">'+field("id",s.id)+'<label><input type="checkbox" name="confirm" value="yes" required> Adresse abmelden</label><button>Abmeldung speichern</button></form></details></div>').join("")||"<p>Noch keine Abonnenten.</p>");
 return render(body);
}
export async function newsletterTick(env,{connect,siteReady,isolated}){
 if(!await isolated(env)||!await siteReady(env)||!env.WEBDE_APP_PASSWORD)return;
 const db=env.BOOKINGS;let state;try{state=await settings(db);}catch{return;}if(!state?.enabled)return;
 await cleanup(db);
 const t=now();
 // One delivery per cron and at most 50 campaign attempts per rolling day.
 // No automatic resend of ambiguous SMTP or interrupted attempts.
 const total=await first(db,"SELECT COUNT(*) AS n FROM newsletter_deliveries WHERE state IN ('sending','sent','failed','unknown') AND updated_at>=?",t-86400);
 if(total.n>=50)return;
 if(await first(db,"SELECT campaign_id FROM newsletter_deliveries WHERE state='sending' LIMIT 1"))return;
 const claimed=await first(db,"UPDATE newsletter_deliveries SET state='sending',updated_at=? WHERE rowid=(SELECT d.rowid FROM newsletter_deliveries d JOIN newsletter_subscribers s ON d.subscriber_id=s.id WHERE d.state='queued' AND s.state='active' AND s.email IS NOT NULL ORDER BY d.created_at,d.rowid LIMIT 1) AND state='queued' AND NOT EXISTS (SELECT 1 FROM newsletter_deliveries WHERE state='sending') RETURNING campaign_id,subscriber_id",t);
 if(!claimed)return;
 const data=await first(db,"SELECT c.subject,c.body,s.email,s.unsubscribe_token,s.state FROM newsletter_campaigns c JOIN newsletter_subscribers s ON s.id=? WHERE c.id=?",claimed.subscriber_id,claimed.campaign_id);
 let result={state:"skipped"};
 if(data?.state==="active"&&data.email&&data.unsubscribe_token&&(await settings(db)).enabled){
  try{const msg=makeNewsletterMail({to:data.email,subject:data.subject,body:data.body,link:origin+"/newsletter/abmelden?t="+data.unsubscribe_token});result=await sendLiveMessage(connect,env.WEBDE_APP_PASSWORD,msg,data.email);}catch{result={state:"unknown",stage:"internal"};}
 }else if(data?.state==="active"&&data.email){result={state:"queued"};}
 await run(db,"UPDATE newsletter_deliveries SET state=?,stage=?,updated_at=? WHERE campaign_id=? AND subscriber_id=? AND state='sending'",result.state,result.stage||null,now(),claimed.campaign_id,claimed.subscriber_id);
 if(result.state==="failed"&&["auth","connect","greeting","ehlo"].includes(result.stage))await run(db,"UPDATE newsletter_settings SET enabled=0 WHERE id=1");
}
