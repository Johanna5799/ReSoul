// ReSoul booking backend draft. Never place secrets or customer data in Git.
const OFFERS = Object.freeze({
  essenz: {name:"Essenz-Reading",amount:17700,birth:true,price:"STRIPE_PRICE_ESSENZ"},
  vertiefung: {name:"Vertiefungsreading",amount:20400,birth:true,price:"STRIPE_PRICE_VERTIEFUNG"},
  session: {name:"1:1-Session",amount:18800,birth:false,price:"STRIPE_PRICE_SESSION"},
  monatsausblick: {name:"Monatsausblick",amount:5500,birth:true,price:"STRIPE_PRICE_MONAT"}
});
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const trim=(v,max)=>typeof v==="string"?v.trim().slice(0,max+1):"";
export function validate(data,today=new Date().toISOString().slice(0,10)){
  if(!data||typeof data!=="object"||!Object.hasOwn(OFFERS,data.offer))throw Error("Bitte wähle ein Angebot.");
  const offer=OFFERS[data.offer],name=trim(data.name,120),email=trim(data.email,254);
  if(name.length<2||name.length>120||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("Bitte prüfe deine Kontaktdaten.");
  const phone=trim(data.phone,40)||null;
  if(phone!==null&&(phone.length>40||!/^[+0-9() .\/-]+$/.test(phone)||phone.replace(/\D/g,"").length<5))throw Error("Bitte prüfe deine Telefonnummer oder lasse das freiwillige Feld leer.");
  let birthDate=null,birthTime=null,birthPlace=null;
  if(offer.birth){
    birthDate=trim(data.birthDate,10);birthTime=trim(data.birthTime,12);birthPlace=trim(data.birthPlace,180);
    const date=new Date(birthDate+"T00:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==birthDate)throw Error("Bitte prüfe dein Geburtsdatum: Es muss ein gültiges Datum mit vierstelliger Jahreszahl sein.");
    if(birthDate>today||birthDate.slice(0,4)<"1900")throw Error("Bitte prüfe dein Geburtsdatum: Es muss zwischen 01.01.1900 und heute liegen.");
    // Some mobile time pickers include seconds even when selecting minutes.
    if(/^([01]\d|2[0-3]):[0-5]\d:00(?:\.0+)?$/.test(birthTime))birthTime=birthTime.slice(0,5);
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(birthTime))throw Error("Bitte prüfe deine Geburtsuhrzeit (Stunden und Minuten).");
    if(birthPlace.length<2||birthPlace.length>180)throw Error("Bitte ergänze deinen Geburtsort.");
    if(data.offer==="monatsausblick"&&data.birthConfirmed!==true)throw Error("Bitte bestätige, dass deine genaue Geburtsuhrzeit bekannt ist.");
  }

  else{
    // Voluntary 1:1 birth details: accept missing fields independently; validate supplied values.
    birthDate=trim(data.birthDate,10)||null;
    birthTime=trim(data.birthTime,12)||null;
    birthPlace=trim(data.birthPlace,180)||null;
    if(birthDate!==null){
      const date=new Date(birthDate+"T00:00:00Z");
      if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==birthDate||birthDate>today||birthDate.slice(0,4)<"1900")throw Error("Bitte prüfe dein Geburtsdatum.");
    }
    if(birthTime!==null){
      if(/^([01]\d|2[0-3]):[0-5]\d:00(?:\.0+)?$/.test(birthTime))birthTime=birthTime.slice(0,5);
      if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(birthTime))throw Error("Bitte prüfe deine Geburtsuhrzeit (Stunden und Minuten).");
    }
    if(birthPlace!==null&&(birthPlace.length<2||birthPlace.length>180))throw Error("Bitte prüfe deinen Geburtsort.");
  }
  return {offer:data.offer,name,email,phone,birthDate,birthTime,birthPlace};
}
// This remains disabled until legal copy, deployment settings, tax settings and a test checkout are approved.
function enabled(env){
 return (env.TEST_MODE!=="true"||(/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||"")&&env.LEGAL_VERSION==="test-only-2026-12-18"))&&env.BOOKING_ENABLED==="true"&&!!env.LEGAL_VERSION&&!!env.STRIPE_SECRET_KEY&&!!env.STRIPE_WEBHOOK_SECRET&&!!env.BOOKINGS&&!!env.APP_ORIGIN&&Object.values(OFFERS).every(o=>/^price_/.test(env[o.price]||""));
}
async function stripe(env,path,params=null){
  const res=await fetch("https://api.stripe.com/v1/"+path,{method:params?"POST":"GET",headers:{Authorization:"Bearer "+env.STRIPE_SECRET_KEY,...(params?{"Content-Type":"application/x-www-form-urlencoded"}:{})},...(params?{body:new URLSearchParams(params)}:{})});
  if(!res.ok)throw Error("Stripe request failed");
  return res.json();
}
async function checkout(req,env){
  if(!enabled(env))return json({error:"Die Online-Buchung wird für den Launch vorbereitet."},503);
  if(req.headers.get("Origin")!==env.APP_ORIGIN)return json({error:"Anfrage nicht erlaubt."},403);
  if(!req.headers.get("Content-Type")?.startsWith("application/json"))return json({error:"Ungültige Anfrage."},415);
  if(Number(req.headers.get("Content-Length")||0)>10000)return json({error:"Anfrage zu groß."},413);
  let input;
  try{const raw=await req.text();if(raw.length>10000)return json({error:"Anfrage zu groß."},413);input=JSON.parse(raw);}catch{return json({error:"Ungültige Anfrage."},400);}
  let booking;try{booking=validate(input);}catch(e){return json({error:e.message},400);}
  // Legal consent UI will be integrated only after review. Fail closed without version and explicit acceptance.
  if(input.termsAccepted!==true||input.legalVersion!==env.LEGAL_VERSION)return json({error:"Bitte bestätige die gültigen Buchungsbedingungen."},400);
  const offer=OFFERS[booking.offer],id=crypto.randomUUID();
  try{
    const price=await stripe(env,"prices/"+encodeURIComponent(env[offer.price]));
    if((env.TEST_MODE==="true"&&price.livemode!==false)||price.unit_amount!==offer.amount||price.currency!=="eur"||price.type!=="one_time"||!price.active)return json({error:"Das Angebot ist momentan nicht verfügbar."},503);
    await env.BOOKINGS.prepare("INSERT INTO bookings(id,offer,name,email,phone,birth_date,birth_time,birth_place,status,legal_version,early_start,created_at) VALUES(?,?,?,?,?,?,?,?,'pending',?,?,datetime('now'))").bind(id,booking.offer,booking.name,booking.email,booking.phone,booking.birthDate,booking.birthTime,booking.birthPlace,env.LEGAL_VERSION,input.earlyStart===true?1:0).run();
    const session=await stripe(env,"checkout/sessions",{
      mode:"payment","line_items[0][price]":env[offer.price],"line_items[0][quantity]":"1",customer_email:booking.email,client_reference_id:id,"metadata[resoul_booking_id]":id,
      success_url:env.APP_ORIGIN+"/buchungsbestaetigung.html?session_id={CHECKOUT_SESSION_ID}",cancel_url:env.APP_ORIGIN+"/buchung.html?angebot="+encodeURIComponent(booking.offer),
      expires_at:String(Math.floor(Date.now()/1000)+3600)
    });
    if((env.TEST_MODE==="true"&&session.livemode!==false)||!session.url||!session.id)throw Error("No checkout session");
    await env.BOOKINGS.prepare("UPDATE bookings SET stripe_session_id=? WHERE id=?").bind(session.id,id).run();
    return json({url:session.url});
  }catch{
    // Do not log request content or personally identifying data.
    try{await env.BOOKINGS.prepare("UPDATE bookings SET status='failed' WHERE id=? AND status='pending'").bind(id).run();}catch{}
    return json({error:"Die Zahlung konnte nicht vorbereitet werden. Bitte versuche es später erneut."},503);
  }
}
async function confirmation(req,env){
 if(!env.BOOKINGS)return json({status:"unavailable"},503);
 if(req.headers.get("Origin")!==env.APP_ORIGIN||!req.headers.get("Content-Type")?.startsWith("application/json"))return json({status:"unavailable"},403);
 let data;try{const raw=await req.text();if(raw.length>1000)return json({status:"unavailable"},400);data=JSON.parse(raw);}catch{return json({status:"unavailable"},400);}
 const id=data?.sessionId;
 if(typeof id!=="string"||id.length>200||!/^cs_(test|live)_[A-Za-z0-9_]+$/.test(id)||(env.TEST_MODE==="true"?!id.startsWith("cs_test_"):!id.startsWith("cs_live_")))return json({status:"unavailable"},400);
 try{const row=await env.BOOKINGS.prepare("SELECT status FROM bookings WHERE stripe_session_id=? LIMIT 1").bind(id).first();
  return json({status:row&&["pending","paid","failed"].includes(row.status)?row.status:"unavailable",testMode:env.TEST_MODE==="true"});
 }catch{return json({status:"unavailable"},503);}
}
function constantEqual(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function signatureOK(raw,header,secret){
 if(!header||!secret)return false;const parts=header.split(",").map(x=>x.split("="));const ts=parts.find(x=>x[0]==="t")?.[1];const sigs=parts.filter(x=>x[0]==="v1").map(x=>x[1]||"");
 if(!/^\d+$/.test(ts||"")||Math.abs(Date.now()/1000-Number(ts))>300)return false;
 const encoder=new TextEncoder(),key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=await crypto.subtle.sign("HMAC",key,encoder.encode(ts+"."+raw));
 const hex=[...new Uint8Array(mac)].map(n=>n.toString(16).padStart(2,"0")).join("");
 return sigs.some(s=>constantEqual(s,hex));
}
async function webhook(req,env){
 if(!env.STRIPE_WEBHOOK_SECRET||!env.BOOKINGS)return json({error:"Webhook unavailable"},503);
 const raw=await req.text();if(raw.length>1000000||!await signatureOK(raw,req.headers.get("Stripe-Signature"),env.STRIPE_WEBHOOK_SECRET))return json({error:"Invalid signature"},400);
 let evt;try{evt=JSON.parse(raw);}catch{return json({error:"Invalid payload"},400);}
 if(env.TEST_MODE==="true"&&evt.livemode!==false)return json({error:"Live event not accepted in sandbox"},400);
 const session=evt.data?.object;if(!session||session.object!=="checkout.session")return json({received:true});
 const id=session.metadata?.resoul_booking_id;
 if(!id||session.client_reference_id!==id)return json({received:true});
 if(["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(evt.type)&&session.payment_status==="paid"){
   await env.BOOKINGS.prepare("UPDATE bookings SET status='paid',paid_at=COALESCE(paid_at,datetime('now')) WHERE id=? AND stripe_session_id=? AND status!='paid'").bind(id,session.id).run();
 }else if(["checkout.session.expired","checkout.session.async_payment_failed"].includes(evt.type)){
   await env.BOOKINGS.prepare("UPDATE bookings SET status='failed' WHERE id=? AND stripe_session_id=? AND status='pending'").bind(id,session.id).run();
 }
 return json({received:true});
}
function testAccess(req,env){
 if(typeof env.TEST_ACCESS_PASSWORD!=="string"||env.TEST_ACCESS_PASSWORD.length<16)return false;
 const header=req.headers.get("Authorization")||"";
 if(!header.startsWith("Basic "))return false;
 try{const bytes=Uint8Array.from(atob(header.slice(6)),c=>c.charCodeAt(0));const utf8=new TextDecoder().decode(bytes);return constantEqual(utf8,"resoul:"+env.TEST_ACCESS_PASSWORD)||constantEqual(atob(header.slice(6)),"resoul:"+env.TEST_ACCESS_PASSWORD);}catch{return false;}
}
function testAuthResponse(){return new Response("Geschützter ReSoul-Testzugang",{status:401,headers:{"WWW-Authenticate":'Basic realm="ReSoul Test", charset="UTF-8"',"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}});}
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(env.TEST_MODE==="true"&&!(url.pathname==="/api/stripe-webhook"&&req.method==="POST")){
  if(typeof env.TEST_ACCESS_PASSWORD!=="string"||env.TEST_ACCESS_PASSWORD.length<16)return new Response("Testzugang ist noch nicht konfiguriert. Bitte das Secret TEST_ACCESS_PASSWORD im Test-Worker prüfen.",{status:503,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Content-Type":"text/plain; charset=utf-8"}});
  if(!testAccess(req,env))return testAuthResponse();
 }
 if(url.pathname==="/api/booking-status"&&req.method==="GET")return json({enabled:enabled(env),testMode:env.TEST_MODE==="true",...(env.TEST_MODE==="true"?{legalVersion:env.LEGAL_VERSION||null}:{})});
 if(url.pathname==="/api/checkout"&&req.method==="POST")return checkout(req,env);
 if(url.pathname==="/api/confirmation"&&req.method==="POST")return confirmation(req,env);
 if(url.pathname==="/api/stripe-webhook"&&req.method==="POST")return webhook(req,env);
 if(url.pathname.startsWith("/api/"))return json({error:"Not found"},404);
 const response=await env.ASSETS.fetch(req);
 if(env.TEST_MODE!=="true")return response;
 const headers=new Headers(response.headers);headers.set("X-Robots-Tag","noindex, nofollow");headers.set("Cache-Control","private, no-store");return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}};
