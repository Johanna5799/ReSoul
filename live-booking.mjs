// Production booking pipeline. No live feature is active without explicit release flags.
import {issueLiveDocument} from "./live-document-series.mjs";
import {prepareLiveReceiptSnapshot,renderLiveReceipt} from "./live-receipt.mjs";
import {makeLiveMessage,sendLiveMessage,validMailAddress} from "./smtp.mjs";
import {monthlyPeriod} from "./monthly-period.mjs";
const berlinDay=v=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));
const liveKey=env=>/^(sk|rk)_live_[A-Za-z0-9_]+$/.test(env.STRIPE_SECRET_KEY||"");
const fulfillmentEnabled=env=>env.TEST_MODE==="false"&&env.LIVE_FULFILLMENT_ENABLED==="true"&&env.LIVE_RECEIPTS_ENABLED==="true"&&liveKey(env);
export const liveBookingEnabled=env=>fulfillmentEnabled(env)&&env.BOOKING_ENABLED==="true"&&env.LIVE_SITE_ENABLED==="true"&&env.LIVE_WITHDRAWAL_ENABLED==="true"&&env.LIVE_MAIL_ENABLED==="true"&&!!env.WEBDE_APP_PASSWORD&&/^whsec_[A-Za-z0-9_]+$/.test(env.STRIPE_WEBHOOK_SECRET||"")&&env.APP_ORIGIN==="https://re-soul.de"&&env.LEGAL_VERSION==="live-2027-01-01-v2";
async function ensureSchema(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS live_booking_contracts(booking_id TEXT PRIMARY KEY REFERENCES bookings(id),offer_name TEXT NOT NULL,amount_cents INTEGER NOT NULL,price_id TEXT NOT NULL,consent_version TEXT NOT NULL,snapshot_json TEXT NOT NULL,receipt_json TEXT NOT NULL,recorded_at TEXT NOT NULL)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS live_document_mail(number INTEGER PRIMARY KEY REFERENCES live_documents(number),state TEXT NOT NULL CHECK(state IN ('sending','sent','failed','unknown')),updated_at TEXT NOT NULL)").run();
}
export async function liveCheckout(req,env,h){
 const {json,validate,validateBilling,OFFERS,stripe,isolatedLiveDB,serviceConsentVersion,serviceConsentText,makeContractSnapshot,stripeTermsNotice}=h;
 if(!liveBookingEnabled(env)||!await isolatedLiveDB(env))return json({error:"Die Online-Buchung wird für den Launch vorbereitet."},503);
 if(req.headers.get("Origin")!==env.APP_ORIGIN)return json({error:"Anfrage nicht erlaubt."},403);
 if(!req.headers.get("Content-Type")?.startsWith("application/json"))return json({error:"Ungültige Anfrage."},415);
 if(Number(req.headers.get("Content-Length")||0)>10000)return json({error:"Anfrage zu groß."},413);
 let input,billing,booking,snapshot,offer;
 try{
  const raw=await req.text();if(raw.length>10000)return json({error:"Anfrage zu groß."},413);
  input=JSON.parse(raw);billing=validateBilling(input);input.name=billing.firstName+" "+billing.lastName;booking=validate(input);
  if(!validMailAddress(booking.email))throw Error("Bitte prüfe deine E-Mail-Adresse.");
  if(input.legalVersion!==env.LEGAL_VERSION||input.consentVersion!==serviceConsentVersion||input.startChoice!=="early"||input.earlyStart!==true||input.startAck!==true)throw Error("Bitte bestätige die Buchungsbedingungen und den sofortigen Leistungsbeginn.");
  offer=OFFERS[booking.offer];
  if(booking.offer==="monatsausblick"){
   const period=monthlyPeriod();
   if(input.readingMonth!==period.key)return json({error:"Der buchbare Monat hat sich geändert. Bitte lade die Seite neu und prüfe den Monat vor der Zahlung."},409);
   offer={...offer,name:"Monatsausblick – "+period.label,period:period.key,periodLabel:period.label};
  }
  snapshot=prepareLiveReceiptSnapshot(env,{name:booking.name,street:billing.street,postalCode:billing.postalCode,city:billing.city,country:billing.country,kind:"advance",service:offer.name,paymentMethod:"Stripe",paymentDate:berlinDay(new Date())});
 }catch{return json({error:"Bitte prüfe deine Angaben, Rechnungsanschrift (Deutschland) und Buchungsbestätigungen. Bei Fragen kontaktiere ReSoul."},400);}
 const db=env.BOOKINGS,id=crypto.randomUUID(),recordedAt=new Date().toISOString();
 try{
  const priceId=env[offer.price];if(!/^price_[A-Za-z0-9_]+$/.test(priceId||""))throw Error("Price missing");
  const price=await stripe(env,"prices/"+encodeURIComponent(priceId));
  if(price.id!==priceId||price.livemode!==true||price.active!==true||price.type!=="one_time"||price.currency!=="eur"||price.unit_amount!==offer.amount)throw Error("Price mismatch");
  const consent={terms:serviceConsentText.terms,termsAcceptance:"stripe-payment-button",stripeNotice:stripeTermsNotice(env)+(offer.periodLabel?" Dein Monatsausblick gilt für "+offer.periodLabel+".":""),choice:serviceConsentText.early,ack:serviceConsentText.ack};
  consent.contract=makeContractSnapshot(env,offer,id,consent,recordedAt);
  await ensureSchema(db);
  await db.batch([
   db.prepare("INSERT INTO bookings(id,offer,name,email,phone,birth_date,birth_time,birth_place,status,legal_version,early_start,created_at) VALUES(?,?,?,?,?,?,?,?,'pending',?,1,?)").bind(id,booking.offer,booking.name,booking.email,booking.phone,booking.birthDate,booking.birthTime,booking.birthPlace,env.LEGAL_VERSION,recordedAt),
   db.prepare("INSERT INTO booking_billing(booking_id,first_name,last_name,street,postal_code,city,country) VALUES(?,?,?,?,?,?,?)").bind(id,billing.firstName,billing.lastName,billing.street,billing.postalCode,billing.city,"Deutschland"),
   db.prepare("INSERT INTO live_booking_contracts(booking_id,offer_name,amount_cents,price_id,consent_version,snapshot_json,receipt_json,recorded_at) VALUES(?,?,?,?,?,?,?,?)").bind(id,offer.name,offer.amount,priceId,serviceConsentVersion,JSON.stringify(consent),JSON.stringify(snapshot),recordedAt)
  ]);
  const session=await stripe(env,"checkout/sessions",{
   mode:"payment","locale":"de","custom_text[submit][message]":consent.stripeNotice,"line_items[0][price]":priceId,"line_items[0][quantity]":"1",customer_email:booking.email,client_reference_id:id,"metadata[resoul_booking_id]":id,...(offer.period?{"metadata[reading_month]":offer.period}:{}),
   success_url:env.APP_ORIGIN+"/buchungsbestaetigung.html?session_id={CHECKOUT_SESSION_ID}",cancel_url:env.APP_ORIGIN+"/buchung.html?angebot="+encodeURIComponent(booking.offer),
   expires_at:String(Math.floor(Date.now()/1000)+3600)
  });
  const url=new URL(session.url);
  if(session.livemode!==true||!/^cs_live_[A-Za-z0-9_]+$/.test(session.id||"")||url.protocol!=="https:"||url.hostname!=="checkout.stripe.com"||session.custom_text?.submit?.message!==consent.stripeNotice)throw Error("Invalid checkout or missing terms notice");
  await db.prepare("UPDATE bookings SET stripe_session_id=? WHERE id=? AND status='pending'").bind(session.id,id).run();
  return json({url:session.url});
 }catch{return json({error:"Die Zahlung konnte nicht vorbereitet werden. Bitte versuche es später erneut."},503);}
}
async function deliver(env,number,booking,connect){
 if(env.LIVE_MAIL_ENABLED!=="true"||!env.WEBDE_APP_PASSWORD)return;
 const db=env.BOOKINGS;
 const doc=await db.prepare("SELECT pdf_base64 FROM live_documents WHERE number=? AND source='website' AND source_id=?").bind(number,booking.id).first();
 if(!doc)throw Error("Missing PDF");
 const message=makeLiveMessage({number,offer:booking.offer,first_name:booking.first_name,email:booking.email,pdf_base64:doc.pdf_base64,snapshot_json:booking.snapshot_json});
 const claim=await db.prepare("INSERT INTO live_document_mail(number,state,updated_at) VALUES(?,'sending',datetime('now')) ON CONFLICT DO NOTHING").bind(number).run();
 if((claim.meta?.changes??claim.changes)!==1)return;
 let state="unknown";try{state=(await sendLiveMessage(connect,env.WEBDE_APP_PASSWORD,message.message,booking.email)).state;}catch{}
 await db.prepare("UPDATE live_document_mail SET state=?,updated_at=datetime('now') WHERE number=? AND state='sending'").bind(state,number).run();
}
export async function liveFulfill(env,evt,ctx,h){
 const {json,stripe,connect,isolatedLiveDB}=h;
 if(!fulfillmentEnabled(env)||!await isolatedLiveDB(env))return json({error:"Live booking fulfillment not enabled"},503);
 const session=evt.data.object,id=session.metadata?.resoul_booking_id,db=env.BOOKINGS;
 if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id)||session.client_reference_id!==id)return json({error:"Invalid booking reference"},400);
 try{
  await ensureSchema(db);
  let row=await db.prepare("SELECT b.*,a.first_name,c.* FROM bookings b JOIN booking_billing a ON a.booking_id=b.id JOIN live_booking_contracts c ON c.booking_id=b.id WHERE b.id=? AND b.stripe_session_id=?").bind(id,session.id).first();
  if(!row)return json({error:"Booking not found"},503);
  if(["checkout.session.expired","checkout.session.async_payment_failed"].includes(evt.type)){
   await db.prepare("UPDATE bookings SET status='failed' WHERE id=? AND stripe_session_id=? AND status='pending'").bind(id,session.id).run();
   return json({received:true});
  }
  if(session.payment_status!=="paid")return json({received:true,pending:true});
  if(session.mode!=="payment"||session.currency!=="eur"||session.amount_total!==row.amount_cents)return json({error:"Unexpected payment"},400);
  const actual=await stripe(env,"checkout/sessions/"+encodeURIComponent(session.id)+"?expand%5B%5D=payment_intent");
  const pi=actual.payment_intent;
  if(actual.id!==session.id||actual.livemode!==true||actual.client_reference_id!==id||actual.metadata?.resoul_booking_id!==id||actual.mode!=="payment"||actual.payment_status!=="paid"||actual.currency!=="eur"||actual.amount_total!==row.amount_cents||pi?.livemode!==true||pi.status!=="succeeded"||pi.currency!=="eur"||pi.amount_received!==row.amount_cents)return json({error:"Payment verification failed"},503);
  if(!Number.isSafeInteger(evt.created)||evt.created<1||evt.created>Date.now()/1000+300)return json({error:"Invalid event date"},400);
  await db.prepare("UPDATE bookings SET status='paid',paid_at=COALESCE(paid_at,?) WHERE id=? AND stripe_session_id=?").bind(new Date(evt.created*1000).toISOString(),id,session.id).run();
  row.paid_at=(await db.prepare("SELECT paid_at FROM bookings WHERE id=?").bind(id).first()).paid_at;
  const snapshot=JSON.parse(row.receipt_json);snapshot.paymentDate=berlinDay(row.paid_at);
  const doc=await issueLiveDocument(env,{source:"website",sourceId:id,amountCents:row.amount_cents,snapshot},renderLiveReceipt);
  // A unique send claim prevents duplicate e-mails during Stripe retries. Failed, unknown or interrupted sends require owner review.
  // Wait for delivery state to be durable; SMTP failures must not reverse the captured payment.
  if(env.LIVE_MAIL_ENABLED==="true")await deliver(env,doc.number,row,connect);
  return json({received:true});
 }catch{return json({error:"Payment processing temporarily unavailable"},503);}
}
