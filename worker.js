import {makeLaunchPreview,issuerAddress,launchTaxNotice} from "./invoice-series.mjs";
import {connect} from "cloudflare:sockets";
import {liveCheckout,liveFulfill,liveBookingEnabled} from "./live-booking.mjs";
import {monthlyPeriod} from "./monthly-period.mjs";
import {liveWithdrawalRoute,liveWithdrawalAdmin,liveWithdrawalForm} from "./live-withdrawal.mjs";
import {makeTestMessage,sendTestMessage} from "./smtp.mjs";
import {receiptsEnabled,makeTestReceipt,receiptPDF} from "./receipt.mjs";
import {newsletterPublic,newsletterAdmin,newsletterTick,newsletterStatus} from "./newsletter.mjs";
// ReSoul booking backend draft. Never place secrets or customer data in Git.
const OFFERS = Object.freeze({
  essenz: {name:"Essenz-Reading",amount:17700,birth:true,price:"STRIPE_PRICE_ESSENZ"},
  vertiefung: {name:"Vertiefungsreading",amount:20400,birth:true,price:"STRIPE_PRICE_VERTIEFUNG"},
  session: {name:"1:1-Session",amount:18800,birth:false,price:"STRIPE_PRICE_SESSION"},
  monatsausblick: {name:"Monatsausblick",amount:5500,birth:true,price:"STRIPE_PRICE_MONAT"},
  jahreskompass: {name:"Jahreskompass",amount:19900,birth:true,price:"STRIPE_PRICE_JAHRESKOMPASS"}
});
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const trim=(v,max)=>typeof v==="string"?v.trim().slice(0,max+1):"";
// The dedicated test database already has billing tables; no dashboard flag is required.
const billingEnabled=env=>env.TEST_MODE==="true"&&env.BILLING_ADDRESS_ENABLED!=="false";
export function validateBilling(data){
 const limits={firstName:60,lastName:60,street:100,postalCode:20,city:70,country:55},b={};
 for(const [k,max] of Object.entries(limits)){const v=trim(data[k],max);if(!v||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw Error("Bitte vervollständige deine Rechnungsanschrift.");b[k]=v;}
 return b;
}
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
 return env.TEST_MODE==="true"&&/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||"")&&env.LEGAL_VERSION==="test-only-2026-12-18"&&env.BOOKING_ENABLED==="true"&&!!env.LEGAL_VERSION&&!!env.STRIPE_SECRET_KEY&&!!env.STRIPE_WEBHOOK_SECRET&&!!env.BOOKINGS&&!!env.APP_ORIGIN&&Object.values(OFFERS).filter(o=>o.price!=="STRIPE_PRICE_JAHRESKOMPASS").every(o=>/^price_/.test(env[o.price]||""));
}
async function stripe(env,path,params=null){
  const res=await fetch("https://api.stripe.com/v1/"+path,{method:params?"POST":"GET",headers:{Authorization:"Bearer "+env.STRIPE_SECRET_KEY,...(params?{"Content-Type":"application/x-www-form-urlencoded"}:{})},...(params?{body:new URLSearchParams(params)}:{})});
  if(!res.ok){const error=Error("Stripe request failed");error.stripeStatus=res.status;throw error;}
  return res.json();
}
const serviceConsentVersion="service-start-2026-12-26-v8";
const serviceConsentText=Object.freeze({"terms":"Mit Abschluss deiner Zahlung akzeptierst du die AGB. Es gilt die Widerrufsbelehrung.","early":"Ich stimme dem sofortigen Leistungsbeginn zu.","wait":"Für eine abweichend vereinbarte Leistung ohne ausdrückliche Zustimmung beginnt die Bearbeitung erst nach Ablauf der Widerrufsfrist.","ack":"Mir ist bekannt, dass mein Widerrufsrecht bei vollständiger Leistungserbringung erlischt."});

// The terms notice is shown at the binding payment action, not accepted in advance.
function stripeTermsNotice(env){const origin=new URL(env.APP_ORIGIN).origin;return "Mit Abschluss deiner Zahlung akzeptierst du die [AGB]("+origin+"/agb.html). Es gilt die [Widerrufsbelehrung]("+origin+"/widerruf.html).";}
const contractTermsHtml="<section class=\"panel\"><h2>1. Geltungsbereich</h2><p>Diese Allgemeinen Geschäftsbedingungen gelten für Verträge über astrologische Readings, individuelle PDF-Analysen, persönliche 1:1-Sessions und individuell vereinbarte Leistungen, die über ReSoul angeboten werden. Das reguläre Online-Buchungsangebot richtet sich an Verbraucher im Sinne des § 13 BGB.</p><p>Vertragspartnerin ist Johanna Hamann, Einzelunternehmen ReSoul, ADDRESS_PLACEHOLDER, Deutschland. Kontakt: <a href=\"mailto:resoul99@web.de\">resoul99@web.de</a> oder <a href=\"tel:+4917676490249\">+49 176 76490249</a>.</p></section><section class=\"panel\"><h2>2. Vertragsschluss und Korrekturmöglichkeiten</h2><p>Die auf der Website dargestellten Angebote beschreiben die buchbaren Leistungen. Du wählst das gewünschte Angebot aus und gibst die für die Buchung erforderlichen Daten ein. Vor dem verbindlichen Abschluss kannst du deine Eingaben kontrollieren, korrigieren oder den Vorgang abbrechen.</p><p>Die Weiterleitung zum Zahlungsdienstleister allein stellt noch keine verbindliche Bestellung dar. Mit der ausdrücklich zahlungspflichtigen Bestätigung der Bestellung im Checkout gibst du ein verbindliches Angebot ab. Der Vertrag kommt mit meiner per E-Mail erklärten Annahme der Bestellung nach erfolgreichem Abschluss des Zahlungsvorgangs zustande. Du erhältst dabei eine Vertragsbestätigung mit den wesentlichen Vertragsangaben und den zum Zeitpunkt des Vertragsschlusses geltenden Vertragsbedingungen. Bei individuellen Aufträgen gelten die vor Annahme ausdrücklich vereinbarten Leistungen und Preise.</p></section><section class=\"panel\"><h2>3. Vertragssprache und Vertragsunterlagen</h2><p>Die Vertragssprache ist Deutsch. Die Buchungs- und Vertragsdaten werden zu Abwicklungs- und Nachweiszwecken gespeichert. Die zum Zeitpunkt des Vertragsschlusses geltenden Vertragsbedingungen und die gesetzlich vorgeschriebenen Informationen erhältst du auf einem dauerhaften Datenträger, in der Regel per E-Mail. Ein Kundenkonto ist für die Buchung nicht erforderlich.</p></section><section class=\"panel\"><h2>4. Leistungen und Bearbeitungszeiten</h2><p>Der konkrete Umfang ergibt sich aus der bei Vertragsschluss geltenden Angebotsbeschreibung und gegebenenfalls deiner individuellen Vereinbarung.</p><ul><li>Essenz-Reading: persönliche PDF-Analyse und 30-minütiges 1:1-Gespräch; Bearbeitungszeit der Analyse 3–5 Tage.</li><li>Vertiefungsreading: persönliche PDF-Tiefenanalyse und 30-minütiges 1:1-Gespräch; Bearbeitungszeit der Analyse 3–5 Tage.</li><li>Monatsausblick: individuelle astrologische PDF-Analyse für den bei der Buchung festgelegten Kalendermonat; Bearbeitungszeit 1–3 Tage. Vom 1. bis einschließlich 4. eines Monats ist der aktuelle Monat buchbar, ab dem 5. der Folgemonat (Zeitzone Europe/Berlin).</li><li>Jahreskompass: individuelle PDF-Analyse für die kommenden zwölf Monate ab vereinbartem Leistungsbeginn, ganzjährig buchbar; Bearbeitungszeit 5–7 Tage.</li><li>1:1-Session: 60 Minuten persönlicher Austausch; Termin wird individuell vereinbart.</li></ul><p>Die angegebenen Bearbeitungszeiten beginnen, sobald der Vertrag zustande gekommen ist, die vereinbarte Zahlung vorliegt, die notwendigen Angaben vollständig sind und mit der Leistung vereinbarungsgemäß begonnen werden darf. Das reguläre Online-Buchungsangebot ist auf den sofortigen Leistungsbeginn ausgerichtet. Ein abweichender Leistungsbeginn kann vor der Buchung individuell angefragt werden. Ein Leistungsbeginn innerhalb der Widerrufsfrist setzt die ausdrückliche Zustimmung voraus; die gesetzlichen Widerrufsrechte bleiben unberührt.</p><p>Analysen werden digital als PDF per E-Mail oder auf deinen Wunsch über WhatsApp übermittelt. Ein physischer Warenversand findet nicht statt. Du benötigst ein PDF-fähiges Gerät bzw. eine geeignete PDF-Anwendung. Gesprächstermine werden per E-Mail oder WhatsApp vereinbart. Sollte eine erforderliche Angabe fehlen oder eine Verzögerung auftreten, informiere ich dich.</p></section><section class=\"panel\"><h2>5. Preise und Zahlung</h2><p>Es gelten die bei Buchung angezeigten Gesamtpreise in Euro. ReSoul nutzt die Steuerbefreiung für Kleinunternehmer nach § 19 UStG; Umsatzsteuer wird nicht gesondert berechnet. Die regulären Angebote werden einmalig bezahlt und begründen kein Abonnement. Es fallen keine physischen Versandkosten an.</p><p>Online-Zahlungen erfolgen über Stripe. Die tatsächlich verfügbaren Zahlungsarten werden dir im Buchungsvorgang angezeigt. Individuelle Aufträge können über eine gesondert vereinbarte Zahlungsart abgewickelt werden. Vorbehaltlich einer abweichenden Vereinbarung ist der Gesamtbetrag bei Vertragsschluss fällig. Du erhältst einen Zahlungsbeleg bzw. eine Rechnung entsprechend der gesetzlichen Anforderungen.</p></section><section class=\"panel\"><h2>6. Termine und notwendige Angaben</h2><p>Für astrologische Analysen benötige ich richtige und vollständige Geburtsdaten. Bei den entsprechenden Readings sind insbesondere Geburtsdatum, Geburtsort und die erforderliche genaue Geburtszeit anzugeben. Für eine 1:1-Session sind Geburtsdaten freiwillig, soweit nicht ausdrücklich etwas anderes vereinbart wird. Bei fehlenden Angaben klären wir diese vor der Bearbeitung.</p><p>Falls du einen vereinbarten Termin nicht wahrnehmen kannst, informiere mich bitte möglichst frühzeitig, damit wir eine Lösung finden können. Eine Terminverschiebung erfolgt nach individueller Absprache. Zwingende gesetzliche Ansprüche bleiben unberührt; diese AGB sehen keine pauschale Storno- oder Ausfallgebühr vor.</p></section><section class=\"panel\"><h2>7. Widerrufsrecht</h2><p>Verbrauchern steht bei Fernabsatzverträgen grundsätzlich ein gesetzliches Widerrufsrecht zu. Einzelheiten ergeben sich aus der gesonderten <a href=\"/widerruf.html\">Widerrufsbelehrung und dem Muster-Widerrufsformular</a>. Ein individuelles Reading oder eine persönlich zusammengestellte PDF-Datei schließt das Widerrufsrecht nicht allein wegen der Individualisierung aus. Ein vorzeitiges Erlöschen oder ein gesetzlicher Wertersatz richtet sich nach der Art der Leistung und den jeweils anwendbaren gesetzlichen Voraussetzungen. Eine vorzeitige Ausführung setzt die erforderlichen ausdrücklichen Erklärungen voraus.</p></section><section class=\"panel\"><h2>8. Nutzung der Analysen</h2><p>Die dir überlassenen Analysen sind für deine persönliche Nutzung bestimmt. Du darfst sie für diesen Zweck speichern und ausdrucken. Eine kommerzielle Vervielfältigung, Weiterveräußerung oder Veröffentlichung urheberrechtlich geschützter Inhalte bedarf, soweit gesetzlich erforderlich, der vorherigen Zustimmung. Gesetzliche Nutzungsbefugnisse sowie deine Rechte an eigenen personenbezogenen Daten bleiben unberührt.</p></section><section class=\"panel\"><h2>9. Gewährleistung und Charakter der Leistungen</h2><p>Es gelten die gesetzlichen Rechte bei nicht vertragsgemäßer Leistung bzw. bei Mängeln, einschließlich der einschlägigen gesetzlichen Regelungen für digitale Produkte, soweit sie auf die konkrete Leistung anwendbar sind. Bei Beschwerden erreichst du mich unter <a href=\"mailto:resoul99@web.de\">resoul99@web.de</a>.</p><p>Meine astrologischen Analysen und Begleitungen dienen der persönlichen Reflexion und Bewusstseinsentwicklung. Sie versprechen keine bestimmten zukünftigen Ereignisse, Heilung oder individuellen Erfolge. Sie ersetzen keine medizinische, psychotherapeutische, rechtliche oder steuerliche Beratung. Eigenständige Entscheidungen bleiben in deiner Verantwortung. Die vertraglich geschuldete sorgfältige Leistung sowie gesetzliche Rechte und Haftungsansprüche werden dadurch nicht eingeschränkt.</p></section><section class=\"panel\"><h2>10. Haftung</h2><p>Ich hafte unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei schuldhafter Verletzung von Leben, Körper oder Gesundheit, im Umfang einer übernommenen Garantie und nach zwingenden gesetzlichen Haftungsbestimmungen.</p><p>Bei leicht fahrlässiger Verletzung wesentlicher Vertragspflichten ist die Haftung für sonstige Schäden auf den bei Vertragsschluss vorhersehbaren, vertragstypischen Schaden begrenzt. Wesentliche Vertragspflichten sind solche, die eine ordnungsgemäße Durchführung des Vertrags erst ermöglichen und auf deren Einhaltung du regelmäßig vertrauen darfst. Im Übrigen ist die Haftung für sonstige Schäden aus leichter Fahrlässigkeit ausgeschlossen, soweit gesetzlich zulässig. Diese Regelungen gelten auch für gesetzliche Vertreter und Erfüllungsgehilfen. Gesetzliche Gewährleistungs- und Verbraucherrechte bleiben unberührt.</p></section><section class=\"panel\"><h2>11. Verbraucherstreitbeilegung</h2><p>Ich bin nicht verpflichtet und nicht bereit, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p></section>";
const contractWithdrawalHtml="<section class=\"panel\"><h2>Widerrufsrecht</h2><p>Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses.</p><p>Um Ihr Widerrufsrecht auszuüben, müssen Sie mich (Johanna Hamann, ReSoul, ADDRESS_PLACEHOLDER, Deutschland, Telefon: +49 176 76490249, E-Mail: <a href=\"mailto:resoul99@web.de\">resoul99@web.de</a>) mittels einer eindeutigen Erklärung, etwa per Brief oder E-Mail, über Ihren Entschluss informieren. Sie können das untenstehende Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.</p><p>Bei auf der Website geschlossenen Fernabsatzverträgen ist außerdem die elektronische Funktion <a href=\"/vertrag-widerrufen\">Vertrag widerrufen</a> vorgesehen. Über diese können Sie Ihre Erklärung abgeben und erhalten eine Eingangsbestätigung auf einem dauerhaften Datenträger. Die Funktion befindet sich in dieser geschützten Umgebung noch im Testbetrieb.</p><p>Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.</p></section><section class=\"panel\"><h2>Folgen des Widerrufs</h2><p>Wenn Sie diesen Vertrag widerrufen, zahle ich Ihnen alle Zahlungen, die ich von Ihnen erhalten habe, unverzüglich und spätestens binnen vierzehn Tagen ab Eingang Ihrer Widerrufsmitteilung zurück. Für diese Rückzahlung verwende ich grundsätzlich das Zahlungsmittel der ursprünglichen Zahlung, sofern nicht ausdrücklich etwas anderes vereinbart wurde. Für die Rückzahlung werden Ihnen keine Entgelte berechnet.</p><p>Haben Sie verlangt, dass Dienstleistungen während der Widerrufsfrist beginnen sollen, müssen Sie unter den gesetzlichen Voraussetzungen einen angemessenen Betrag zahlen, der dem Anteil der bis zur Mitteilung des Widerrufs erbrachten Dienstleistungen am Gesamtumfang der vereinbarten Dienstleistungen entspricht (§ 357a Abs. 2 BGB).</p></section><section class=\"panel\"><h2>Vorzeitiger Leistungsbeginn</h2><p>Bei entgeltlichen Dienstleistungen erlischt das Widerrufsrecht mit vollständiger Erbringung der Dienstleistung, wenn Sie vor Beginn ausdrücklich dem vorzeitigen Leistungsbeginn zugestimmt und bestätigt haben, dass Ihnen das Erlöschen des Widerrufsrechts mit vollständiger Erfüllung bekannt ist (§ 356 Abs. 5 BGB). Der Beginn der Bearbeitung allein führt bei Dienstleistungen nicht zum Erlöschen. Sind die gesetzlichen Voraussetzungen für das Erlöschen bei vollständiger Vertragserfüllung erfüllt, erfolgt keine Rückerstattung aufgrund eines Widerrufs. Andere gesetzliche Ansprüche bleiben unberührt.</p><p>Bei entgeltlichen digitalen Inhalten, die nicht auf einem körperlichen Datenträger bereitgestellt werden, erlischt das Widerrufsrecht vorzeitig nur bei Beginn der Vertragserfüllung und wenn Sie diesem vorzeitigen Beginn ausdrücklich zugestimmt, Ihre Kenntnis vom Erlöschen des Widerrufsrechts bestätigt und die vorgeschriebene Vertragsbestätigung erhalten haben (§ 356 Abs. 6 BGB). Bei einem wirksamen Widerruf eines solchen Vertrags schulden Sie keinen Wertersatz (§ 357a Abs. 3 BGB). Individuelle Erstellung allein schließt das Widerrufsrecht nicht aus. Maßgeblich sind die tatsächlich gebuchte Leistung und die gesetzlichen Voraussetzungen.</p></section><section class=\"panel\"><h2>Muster-Widerrufsformular</h2><p>Wenn Sie den Vertrag widerrufen wollen, können Sie dieses Formular ausfüllen und zurücksenden:</p><p>An Johanna Hamann, ReSoul, ADDRESS_PLACEHOLDER, Deutschland, <a href=\"mailto:resoul99@web.de\">resoul99@web.de</a></p><p>Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*) / die Erbringung der folgenden Dienstleistung (*):</p><p>Bestellt am (*) / erhalten am (*):<br>Name des/der Verbraucher(s):<br>Anschrift des/der Verbraucher(s):<br>Unterschrift (nur bei Mitteilung auf Papier):<br>Datum:</p><p>(*) Unzutreffendes streichen.</p></section>";
function makeContractSnapshot(env,offer,id,consent,recordedAt){
 const address=issuerAddress(env);
 if(!address)throw Error("Geschäftsanschrift fehlt");
 const origin=new URL(env.APP_ORIGIN).origin;
 const legal=html=>html.replaceAll("ADDRESS_PLACEHOLDER",address.map(adminEsc).join(", ")).replaceAll('href="/','href="'+adminEsc(origin)+'/');
 const price=new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(offer.amount/100);
 const legalHtml=`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>ReSoul – Vertragsunterlagen${env.TEST_MODE==='true'?' (TEST)':''}</title><style>body{font:16px/1.6 Arial,sans-serif;color:#142332;max-width:760px;margin:32px auto;padding:0 20px}h1,h2{color:#142332}section{margin:24px 0}a{color:#235482}header{border-bottom:2px solid #d2b56e} @media print{body{margin:0}}</style></head><body><header>${env.TEST_MODE==='true'?'<p>TEST – keine echte Buchung</p>':''}<h1>ReSoul – Vertragsunterlagen</h1></header><h2>Deine Buchung</h2><p>Leistung: ${adminEsc(offer.name)}<br>Gesamtpreis: ${adminEsc(price)}${offer.periodLabel?"<br>Reading-Monat: "+adminEsc(offer.periodLabel):""}<br>Buchungsreferenz: ${adminEsc(id)}<br>Erfasst: ${adminEsc(recordedAt)}<br>Fassung: ${adminEsc(env.LEGAL_VERSION)} / ${adminEsc(serviceConsentVersion)}</p><h2>Deine Bestätigungen</h2>${[consent.terms,consent.choice,consent.ack].filter(Boolean).map(t=>"<p>"+adminEsc(t)+"</p>").join("")}<h1>Allgemeine Geschäftsbedingungen</h1>${legal(contractTermsHtml)}<h1>Widerrufsbelehrung</h1>${legal(env.TEST_MODE==="true"?contractWithdrawalHtml:contractWithdrawalHtml.replace(" Die Funktion befindet sich in dieser geschützten Umgebung noch im Testbetrieb.",""))}</body></html>`;
 return {product:offer.name,amountCents:offer.amount,legalHtml,...(offer.periodLabel?{period:offer.period,periodLabel:offer.periodLabel}:{})};
}

const consentSchema="CREATE TABLE IF NOT EXISTS test_booking_consents (booking_id TEXT PRIMARY KEY REFERENCES bookings(id), consent_version TEXT NOT NULL, terms_version TEXT NOT NULL, choice TEXT NOT NULL CHECK(choice IN ('early','wait')), acknowledged INTEGER NOT NULL CHECK(acknowledged IN (0,1)), snapshot_json TEXT NOT NULL, recorded_at TEXT NOT NULL)";
async function checkout(req,env){
  if(env.TEST_MODE==="false")return liveCheckout(req,env,{json,validate,validateBilling,OFFERS,stripe,isolatedLiveDB,serviceConsentVersion,serviceConsentText,makeContractSnapshot,stripeTermsNotice});
  if(!enabled(env))return json({error:"Die Online-Buchung wird für den Launch vorbereitet."},503);
  if(req.headers.get("Origin")!==env.APP_ORIGIN)return json({error:"Anfrage nicht erlaubt."},403);
  if(!req.headers.get("Content-Type")?.startsWith("application/json"))return json({error:"Ungültige Anfrage."},415);
  if(Number(req.headers.get("Content-Length")||0)>10000)return json({error:"Anfrage zu groß."},413);
  let input;
  try{const raw=await req.text();if(raw.length>10000)return json({error:"Anfrage zu groß."},413);input=JSON.parse(raw);}catch{return json({error:"Ungültige Anfrage."},400);}
  let booking,billing=null;try{if(billingEnabled(env)){billing=validateBilling(input);input.name=billing.firstName+" "+billing.lastName;if(input.name.length>120)throw Error("Vor- und Nachname sind zusammen zu lang.");}booking=validate(input);}catch(e){return json({error:e.message},400);}
  // Legal consent UI will be integrated only after review. Fail closed without version and explicit acceptance.
  if(input.testConfirmed!==true||input.legalVersion!==env.LEGAL_VERSION||input.consentVersion!==serviceConsentVersion)return json({error:"Bitte bestätige die gültigen Buchungsbedingungen."},400);
  if(input.startChoice!=="early"||input.earlyStart!==true||input.startAck!==true)return json({error:"Bitte bestätige den sofortigen Leistungsbeginn und die Kenntnis vom Widerrufsrecht. Bei einem abweichenden Leistungsbeginn kontaktiere ReSoul vor der Buchung."},400);
  const offer=OFFERS[booking.offer],id=crypto.randomUUID();
  if(!/^price_[A-Za-z0-9_]+$/.test(env[offer.price]||""))return json({error:"Das Angebot ist momentan nicht verfügbar."},503);
  try{
    await env.BOOKINGS.prepare(consentSchema).run();
    const price=await stripe(env,"prices/"+encodeURIComponent(env[offer.price]));
    if((env.TEST_MODE==="true"&&price.livemode!==false)||price.unit_amount!==offer.amount||price.currency!=="eur"||price.type!=="one_time"||!price.active)return json({error:"Das Angebot ist momentan nicht verfügbar."},503);
    const consentSnapshot={terms:serviceConsentText.terms,termsAcceptance:"stripe-payment-button",stripeNotice:stripeTermsNotice(env),choice:serviceConsentText[input.startChoice],ack:input.startAck?serviceConsentText.ack:null};
    const consentRecordedAt=new Date().toISOString();
    consentSnapshot.contract=makeContractSnapshot(env,offer,id,consentSnapshot,consentRecordedAt);
    await env.BOOKINGS.prepare("INSERT INTO bookings(id,offer,name,email,phone,birth_date,birth_time,birth_place,status,legal_version,early_start,created_at) VALUES(?,?,?,?,?,?,?,?,'pending',?,?,datetime('now'))").bind(id,booking.offer,booking.name,booking.email,booking.phone,booking.birthDate,booking.birthTime,booking.birthPlace,env.LEGAL_VERSION,input.earlyStart===true?1:0).run();
    await env.BOOKINGS.prepare("INSERT INTO test_booking_consents (booking_id,consent_version,terms_version,choice,acknowledged,snapshot_json,recorded_at) VALUES (?,?,?,?,?,?,?)").bind(id,serviceConsentVersion,env.LEGAL_VERSION,input.startChoice,input.startAck?1:0,JSON.stringify(consentSnapshot),consentRecordedAt).run();
    if(billing)await env.BOOKINGS.prepare("INSERT INTO booking_billing(booking_id,first_name,last_name,street,postal_code,city,country) VALUES(?,?,?,?,?,?,?)").bind(id,billing.firstName,billing.lastName,billing.street,billing.postalCode,billing.city,billing.country).run();
    if(receiptsEnabled(env)){
      await env.BOOKINGS.prepare("INSERT INTO test_receipt_intents(booking_id,offer_name,amount_cents) VALUES(?,?,?)").bind(id,offer.name,offer.amount).run();
      if(await testAutoMailReady(env))await env.BOOKINGS.prepare("INSERT INTO test_auto_mail_intents(booking_id) VALUES(?)").bind(id).run();
    }
    const session=await stripe(env,"checkout/sessions",{
      mode:"payment","locale":"de","custom_text[submit][message]":consentSnapshot.stripeNotice,"line_items[0][price]":env[offer.price],"line_items[0][quantity]":"1",customer_email:booking.email,client_reference_id:id,"metadata[resoul_booking_id]":id,
      success_url:env.APP_ORIGIN+"/buchungsbestaetigung.html?session_id={CHECKOUT_SESSION_ID}",cancel_url:env.APP_ORIGIN+"/buchung.html?angebot="+encodeURIComponent(booking.offer),
      expires_at:String(Math.floor(Date.now()/1000)+3600)
    });
    if((env.TEST_MODE==="true"&&session.livemode!==false)||!session.url||!session.id||session.custom_text?.submit?.message!==consentSnapshot.stripeNotice)throw Error("No checkout session with terms notice");
    await env.BOOKINGS.prepare("UPDATE bookings SET stripe_session_id=? WHERE id=?").bind(session.id,id).run();
    return json({url:session.url});
  }catch{
    // Do not log request content or personally identifying data.
    try{await env.BOOKINGS.prepare("UPDATE bookings SET status='failed' WHERE id=? AND status='pending'").bind(id).run();}catch{}
    return json({error:"Die Zahlung konnte nicht vorbereitet werden. Bitte versuche es später erneut."},503);
  }
}
async function confirmation(req,env){
 if(env.TEST_MODE!=="true"&&!(env.TEST_MODE==="false"&&await isolatedLiveDB(env)))return json({status:"unavailable"},503);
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
const testMailReady=env=>env.TEST_MODE==="true"&&typeof env.WEBDE_APP_PASSWORD==="string"&&!!env.WEBDE_APP_PASSWORD.trim();
async function testAutoMailReady(env){
 if(!testMailReady(env))return false;
 return !!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_auto_mail_intents'").first();
}
async function deliverTestReceipt(env,number,manual=false){
 if(!testMailReady(env))return "not_configured";
 const row=await env.BOOKINGS.prepare("SELECT r.number,r.pdf_base64,b.offer,COALESCE(a.first_name,'Testkunde') AS first_name FROM test_receipts r JOIN bookings b ON r.booking_id=b.id LEFT JOIN booking_billing a ON b.id=a.booking_id WHERE r.number=? AND b.status='paid' AND b.stripe_session_id LIKE 'cs_test_%'").bind(number).first();
 if(!row)return "not_found";
 let consent=null;
 if(await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type=\u0027table\u0027 AND name=\u0027test_booking_consents\u0027").first()){consent=await env.BOOKINGS.prepare("SELECT c.consent_version,c.snapshot_json,c.recorded_at FROM test_booking_consents c JOIN test_receipts r ON r.booking_id=c.booking_id WHERE r.number=?").bind(number).first();}
 const mail=makeTestMessage({...row,consent});
 const claimSql="INSERT INTO test_receipt_mail(receipt_number,state,message_id,updated_at,stage) VALUES(?,'sending',?,datetime('now'),NULL) "+(manual?"ON CONFLICT(receipt_number) DO UPDATE SET state='sending',message_id=excluded.message_id,updated_at=excluded.updated_at,stage=NULL WHERE test_receipt_mail.state='failed'":"ON CONFLICT(receipt_number) DO NOTHING");
 const claim=await env.BOOKINGS.prepare(claimSql).bind(row.number,mail.id).run();
 if(!(claim.meta?.changes===1||claim.changes===1))return "already_claimed";
 const result=await sendTestMessage(connect,env.WEBDE_APP_PASSWORD,mail.message);
 await env.BOOKINGS.prepare("UPDATE test_receipt_mail SET state=?,stage=?,updated_at=datetime('now') WHERE receipt_number=? AND message_id=?").bind(result.state,result.stage||null,row.number,mail.id).run();
 return result.state;
}


/* Receive and verify the production event destination without fulfilling bookings before launch. */
const liveWebhookEventTypes=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"]);
const liveWebhookSecretOK=env=>/^whsec_[A-Za-z0-9_]+$/.test(String(env.STRIPE_WEBHOOK_SECRET||"").trim());
const liveWebhookStatusSchema="CREATE TABLE IF NOT EXISTS live_webhook_verification (id INTEGER PRIMARY KEY CHECK(id=1), secret_hash TEXT NOT NULL, verified_at TEXT NOT NULL, event_type TEXT NOT NULL)";
async function liveWebhookPreparation(req,env,ctx){
 if(!liveWebhookSecretOK(env)||!await isolatedLiveDB(env))return json({error:"Live webhook not configured"},503);
 const header=req.headers.get("Stripe-Signature");
 if(!header||header.length>4096)return json({error:"Invalid signature"},400);
 if(Number(req.headers.get("Content-Length")||0)>1000000)return json({error:"Payload too large"},413);
 let raw;
 try{
  const reader=req.body?.getReader();if(!reader)return json({error:"Invalid payload"},400);
  const dec=new TextDecoder();let size=0;raw="";
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1000000){await reader.cancel();return json({error:"Payload too large"},413);}raw+=dec.decode(value,{stream:true});}raw+=dec.decode();}
  finally{reader.releaseLock();}
 }catch{return json({error:"Invalid payload"},400);}
 const secret=env.STRIPE_WEBHOOK_SECRET.trim();
 if(!await signatureOK(raw,header,secret))return json({error:"Invalid signature"},400);
 let evt;try{evt=JSON.parse(raw);}catch{return json({error:"Invalid payload"},400);}
 if(evt?.livemode!==true)return json({error:"Only live Stripe events are accepted"},400);
 const session=evt.data?.object;
 if(!liveWebhookEventTypes.has(evt.type)||session?.object!=="checkout.session")return json({received:true,ignored:true});
 if(session.livemode!==true||typeof session.id!=="string"||!/^cs_live_[A-Za-z0-9_]+$/.test(session.id))return json({error:"Invalid live session"},400);
 try{
  await env.BOOKINGS.prepare(liveWebhookStatusSchema).run();
  await env.BOOKINGS.prepare("INSERT INTO live_webhook_verification(id,secret_hash,verified_at,event_type) VALUES(1,?,datetime('now'),?) ON CONFLICT(id) DO UPDATE SET secret_hash=excluded.secret_hash,verified_at=excluded.verified_at,event_type=excluded.event_type").bind(await adminHash(secret),evt.type).run();
 }catch{return json({error:"Verification temporarily unavailable"},503);}
 // Do not acknowledge ReSoul checkout events as processed while production fulfillment is disabled.
 // Other Stripe account activity is intentionally ignored; no event payload/customer data is stored.
 if(session.metadata?.resoul_booking_id)return liveFulfill(env,evt,ctx,{json,stripe,connect,isolatedLiveDB});
 return json({received:true,verified:true,preparation:true});
}
async function liveWebhookVerification(env,names){
 if(!liveWebhookSecretOK(env)||!names.has("live_webhook_verification"))return null;
 const row=await env.BOOKINGS.prepare("SELECT verified_at,event_type FROM live_webhook_verification WHERE id=1 AND secret_hash=?").bind(await adminHash(env.STRIPE_WEBHOOK_SECRET.trim())).first();
 return row||null;
}

async function webhook(req,env,ctx){
 // This draft must never process live events until production bookkeeping and receipts exist.
 if(env.TEST_MODE!=="true")return await liveWebhookPreparation(req,env,ctx);
 if(!env.STRIPE_WEBHOOK_SECRET||!env.BOOKINGS)return json({error:"Webhook unavailable"},503);
 const raw=await req.text();if(raw.length>1000000||!await signatureOK(raw,req.headers.get("Stripe-Signature"),env.STRIPE_WEBHOOK_SECRET))return json({error:"Invalid signature"},400);
 let evt;try{evt=JSON.parse(raw);}catch{return json({error:"Invalid payload"},400);}
 if(env.TEST_MODE==="true"&&evt.livemode!==false)return json({error:"Live event not accepted in sandbox"},400);
 const session=evt.data?.object;if(!session||session.object!=="checkout.session")return json({received:true});
 const id=session.metadata?.resoul_booking_id;
 if(!id||session.client_reference_id!==id)return json({received:true});
 if(["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(evt.type)&&session.payment_status==="paid"){
   try{
   const intent=receiptsEnabled(env)?await env.BOOKINGS.prepare("SELECT i.offer_name,i.amount_cents FROM test_receipt_intents i JOIN bookings b ON b.id=i.booking_id WHERE b.id=? AND b.stripe_session_id=?").bind(id,session.id).first():null;
   if(intent&&(evt.livemode!==false||typeof session.id!=="string"||!session.id.startsWith("cs_test_")||session.currency!=="eur"||session.amount_total!==intent.amount_cents))return json({error:"Unexpected payment amount or currency"},400);
   await env.BOOKINGS.prepare("UPDATE bookings SET status='paid',paid_at=COALESCE(paid_at,datetime('now')) WHERE id=? AND stripe_session_id=? AND status!='paid'").bind(id,session.id).run();
   if(intent){const booking=await env.BOOKINGS.prepare("SELECT id,name,offer,status,paid_at FROM bookings WHERE id=? AND stripe_session_id=?").bind(id,session.id).first();if(booking){if(billingEnabled(env))booking.billing=await env.BOOKINGS.prepare("SELECT first_name,last_name,street,postal_code,city,country FROM booking_billing WHERE booking_id=?").bind(id).first();const number=await makeTestReceipt(env,intent,booking,session);
     if(await testAutoMailReady(env)&&await env.BOOKINGS.prepare("SELECT booking_id FROM test_auto_mail_intents WHERE booking_id=?").bind(id).first()){
       const delivery=deliverTestReceipt(env,number,false).catch(()=>{});
       if(ctx?.waitUntil)ctx.waitUntil(delivery);else await delivery;
     }
   }}
   if(env.TEST_MODE==="true"){const finance=autoFinance(env,id,session.id).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(finance);else await finance;}
   }catch{return json({error:"Payment processing temporarily unavailable"},503);}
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

/* Owner-only administration. All private information is rendered only after server-side authentication. */
const adminCookie="__Host-resoul-admin";
const adminStates=Object.freeze({offen:"Offen",bearbeitung:"In Bearbeitung",abgeschlossen:"Abgeschlossen"});
const adminEsc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const adminHex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
const adminHash=async s=>adminHex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const adminHeaders={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store, private","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const adminLayout=(title,body)=>'<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+adminEsc(title)+' | ReSoul</title><style> *{box-sizing:border-box}body{margin:0;background:#071321;color:#f5ecdc;font:16px/1.5 Arial,sans-serif}main{max-width:980px;margin:auto;padding:28px 18px 60px}h1,h2,h3{font-family:Georgia,serif;font-weight:400;margin:0 0 12px}h1{font-size:30px;color:#edcc86}h2{font-size:23px}h3{font-size:20px}.brand{color:#edcc86;font:28px Georgia,serif}.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:26px;gap:12px}.muted{color:#b8c0ca}.panel,.order,.stat{background:#112338;border:1px solid #665637;border-radius:13px;padding:18px}.panel{max-width:480px;margin:35px auto}.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px 0 28px}.stat{padding:15px;min-width:0}.stat b{display:block;color:#edcc86;font-size:26px}.filters{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}.filters a{border:1px solid #665637;border-radius:22px;padding:9px 13px;color:#eee;text-decoration:none}.filters .active{background:#edcc86;color:#071321}.order{margin:12px 0;overflow-wrap:anywhere}.order summary{cursor:pointer;list-style:none}.order summary::-webkit-details-marker{display:none}.order summary strong{font:22px Georgia,serif;color:#edcc86}.order summary:after{content:"＋";float:right;color:#edcc86}.order[open] summary:after{content:"−"}.label{font-size:14px;color:#b8c0ca}.details{display:grid;gap:12px;grid-template-columns:1fr 1fr;margin:18px 0}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.paid{color:#a7e0b7;font-size:14px}.order form{border-top:1px solid #665637;padding-top:14px}input,select,button{font:inherit;border:1px solid #665637;border-radius:8px;padding:12px;color:#f5ecdc;background:#061322}input{width:100%;margin:7px 0 16px}button{background:#edcc86;color:#071321;border:none;cursor:pointer;font-weight:600;min-height:44px}.secondary{background:transparent;color:#edcc86;border:1px solid #665637}.error{color:#ffb4a9}.notice{color:#b8c0ca;border:1px solid #665637;padding:12px;border-radius:8px;margin-bottom:20px}.bottom{margin-top:30px;border-top:1px solid #665637;padding-top:18px}.next{display:grid;grid-template-columns:1fr 1fr;gap:10px}.next .panel{margin:0;max-width:none}@media(max-width:520px){.stat{padding:11px}.stat b{font-size:22px}.stat span{font-size:12px}.details,.next{grid-template-columns:1fr}.head{align-items:flex-start}main{padding:20px 14px}.order{padding:15px}}</style></head><body><main>'+body+'</main></body></html>';
const adminResponse=(html,status=200,extra={})=>new Response(html,{status,headers:{...adminHeaders,...extra}});
const adminRedirect=(location,extra={})=>new Response(null,{status:303,headers:{...adminHeaders,Location:location,...extra}});
function adminLogin(message=""){
  return adminLayout("Anmelden",'<div class="panel"><div class="brand">ReSoul</div><h1>Verwaltung</h1><p class="muted">Nur für Johanna. Bitte melde dich an.</p>'+(message?'<p class="error" role="alert">'+adminEsc(message)+'</p>':'')+'<form method="post" action="/verwaltung/login"><label for="password">Passwort</label><input id="password" type="password" name="password" autocomplete="current-password" maxlength="256" required><button type="submit">Anmelden</button></form></div>');
}
async function adminSession(req,env){
  const token=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(adminCookie+"="))?.slice(adminCookie.length+1);
  if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
  const hash=await adminHash(env.ADMIN_PASSWORD+"|"+token);
  const row=await env.BOOKINGS.prepare("SELECT token_hash FROM admin_sessions WHERE token_hash=? AND expires_at>?").bind(hash,Math.floor(Date.now()/1000)).first();
  return row?hash:null;
}
async function adminAuthenticate(req,env){
  if(Number(req.headers.get("Content-Length")||0)>4096)return adminResponse(adminLogin("Ungültige Anfrage."),400);
  const raw=await req.text();if(raw.length>4096)return adminResponse(adminLogin("Ungültige Anfrage."),400);
  const password=new URLSearchParams(raw).get("password")||"";
  const now=Math.floor(Date.now()/1000);
  const ip=req.headers.get("CF-Connecting-IP")||"unknown";
  const attemptKey=await adminHash(env.ADMIN_PASSWORD+"|"+ip);
  const attempt=await env.BOOKINGS.prepare("INSERT INTO admin_attempts(attempt_key,attempts,window_start) VALUES(?,1,?) ON CONFLICT(attempt_key) DO UPDATE SET attempts=CASE WHEN window_start<? THEN 1 ELSE attempts+1 END,window_start=CASE WHEN window_start<? THEN excluded.window_start ELSE window_start END RETURNING attempts").bind(attemptKey,now,now-900,now-900).first();
  if(!attempt||attempt.attempts>5)return adminResponse(adminLogin("Zu viele Anmeldeversuche. Bitte warte 15 Minuten."),429,{"Retry-After":"900"});
  if(password.length>256||!constantEqual(await adminHash(password),await adminHash(env.ADMIN_PASSWORD)))return adminResponse(adminLogin("Passwort nicht korrekt."),401);
  const token=adminHex(crypto.getRandomValues(new Uint8Array(32))),hash=await adminHash(env.ADMIN_PASSWORD+"|"+token);
  await env.BOOKINGS.batch([env.BOOKINGS.prepare("DELETE FROM admin_attempts WHERE attempt_key=? OR window_start<?").bind(attemptKey,now-86400),env.BOOKINGS.prepare("DELETE FROM admin_sessions WHERE expires_at<=?").bind(now),env.BOOKINGS.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").bind(hash,now+28800)]);
  return adminRedirect("/verwaltung",{"Set-Cookie":adminCookie+"="+token+"; Path=/; Max-Age=28800; HttpOnly; Secure; SameSite=Strict"});
}
const adminDisplayDate=v=>{if(!v)return "—";const d=new Date(String(v).replace(" ","T")+(String(v).includes("Z")?"":"Z"));return Number.isNaN(d.getTime())?adminEsc(v):new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeZone:"Europe/Berlin"}).format(d);};
function adminDashboard(rows,filter="alle",preview=false,more=false,receiptEnabled=false,live=false){
  const counts=Object.fromEntries(Object.keys(adminStates).map(k=>[k,rows.filter(r=>(r.work_status||"offen")===k).length]));
  const visible=rows.filter(r=>filter==="alle"||(r.work_status||"offen")===filter);
  const rowHtml=visible.map(r=>{const state=r.work_status||"offen",offer=r.booked_offer_name||OFFERS[r.offer]?.name||r.offer;
  const opts=Object.entries(adminStates).map(([v,l])=>'<option value="'+v+'"'+(v===state?' selected':'')+'>'+l+'</option>').join("");
  const detail=[["E-Mail",r.email],["Telefon",r.phone],["Rechnungsanschrift",r.billing_address],["Geburtsdatum",r.birth_date?adminDisplayDate(r.birth_date):""],["Geburtszeit",r.birth_time],["Geburtsort",r.birth_place],...(!live&&!preview?[["Leistungsbeginn",r.start_consent?(r.start_consent.choice==="early"?"Vorzeitig gewünscht und Folgen bestätigt":"Kein vorzeitiger Beginn bestätigt"):"Kein neuer Zustimmungsnachweis vorhanden"],["Zustimmung erfasst",r.start_consent?.recorded_at],["Fassung der Zustimmung",r.start_consent?.consent_version]]:[])].map(([l,v])=>'<div><div class="label">'+l+'</div>'+adminEsc(v||"Nicht angegeben")+'</div>').join("");
  return '<details class="order"><summary><strong>'+adminEsc(r.name)+'</strong><div>'+adminEsc(offer)+' · <span class="paid">Bezahlt</span></div><div class="label">'+adminEsc(adminDisplayDate(r.paid_at))+' · '+adminEsc(adminStates[state])+'</div></summary><div class="details">'+detail+'</div>'+(preview?'':'<form method="post" action="/verwaltung/status" class="row"><input type="hidden" name="bookingId" value="'+adminEsc(r.id)+'"><label for="st-'+adminEsc(r.id)+'">Bearbeitungsstatus</label><select id="st-'+adminEsc(r.id)+'" name="status">'+opts+'</select><button type="submit">Speichern</button></form>')+'</details>';
  }).join("");
  return adminLayout("Verwaltung",'<div class="head"><div class="brand">ReSoul</div>'+(preview?'<span class="label">Private Designvorschau</span>':'<form method="post" action="/verwaltung/logout"><button class="secondary">Abmelden</button></form>')+'</div><h1>Deine Buchungsübersicht</h1>'+(!preview&&live?'<p><a style="color:#edcc86" href="/verwaltung/newsletter">Newsletter verwalten</a></p>':'')+(live?'<p class="notice">Live-Verwaltung in Vorbereitung. Online-Buchungen und Versand sind noch gesperrt.</p><p><a style="color:#edcc86" href="/verwaltung/einrichtung">Live-Einrichtung prüfen</a></p>':'')+(preview?'<p class="notice">Nur Beispieldaten. Keine echten Kundendaten und keine Anmeldung erforderlich.</p>':'<p class="muted">Bestätigte Zahlungen und deine Aufträge.</p>')+(!preview&&!live?'<p><a style="color:#edcc86" href="/verwaltung/widerrufe">Test-Widerrufe ansehen</a></p>':'')+'<div class="stats">'+Object.entries(adminStates).map(([k,v])=>'<div class="stat"><b>'+counts[k]+'</b><span>'+v+'</span></div>').join("")+'</div><h2>Aufträge</h2>'+(preview?'':'<div class="filters">'+[["alle","Alle"],...Object.entries(adminStates)].map(([k,v])=>'<a class="'+(filter===k?'active':'')+'" href="/verwaltung?status='+k+'">'+v+'</a>').join("")+'</div>')+(rowHtml||'<p class="muted">Noch keine bezahlten Buchungen in dieser Ansicht.</p>')+(more?'<p class="notice">Nur die jüngsten 250 Aufträge werden angezeigt. Eine vollständige Exportfunktion folgt.</p>':'')+'<div class="bottom"><h2>Deine Buchhaltung</h2>'+(live?'<div class="panel"><h3>Widerrufe</h3><p><a style="color:#edcc86" href="/verwaltung/widerrufe">Widerrufe öffnen</a></p></div>':'')+'<div class="next"><div class="panel"><h3>Belegarchiv</h3><div class="muted">'+(live?'<a style="color:#edcc86" href="/verwaltung/belege">Belegarchiv öffnen</a><p>Gespeicherte Live-Belege.</p>':receiptEnabled?'<a style="color:#edcc86" href="/verwaltung/belege">Test-Belegarchiv öffnen</a><p>PDF-Zahlungsbelege aus neuen Testzahlungen.</p>':'PDF-Belege werden nach Einrichtung des Testarchivs angezeigt.')+'</div></div><div class="panel"><h3>Finanzen</h3><div class="muted">'+(live?'<a style="color:#edcc86" href="/verwaltung/finanzen">Finanzen öffnen</a><p><a style="color:#edcc86" href="/verwaltung/finanzen/buchhaltung">Buchhaltung &amp; Jahresübersicht</a></p><p><a style="color:#edcc86" href="/verwaltung/finanzen/erstattungen">Rückerstattungen</a></p><p><a style="color:#edcc86" href="/verwaltung/steuerprofil">Steuerprofil</a></p>':receiptEnabled?'<a style="color:#edcc86" href="/verwaltung/finanzen">Test-Finanzen öffnen</a><p>Zahlungen, Stripe-Gebühren und Monatsübersicht.</p><p><a style="color:#edcc86" href="/verwaltung/steuerprofil">Steuerliche Einrichtung öffnen</a></p>':'Umsätze, Gebühren und Export werden anschließend eingerichtet.')+'</div></div></div></div>');
}
/* Test-only finance snapshots. Booking and receipt processing never depend on finance. */
const financePath="/verwaltung/finanzen";
const financeReady=async env=>env.TEST_MODE==="true"&&!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_finance_transactions'").first();
const financeKeyOK=env=>env.TEST_MODE==="true"&&/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||"");
async function syncFinance(env,b){
  if(!financeKeyOK(env)||b.status!=="paid"||!/^cs_test_[A-Za-z0-9_]+$/.test(b.stripe_session_id||""))return false;
  const s=await stripe(env,"checkout/sessions/"+encodeURIComponent(b.stripe_session_id)+"?expand%5B%5D=payment_intent.latest_charge.balance_transaction");
  const p=s.payment_intent,c=p?.latest_charge,t=c?.balance_transaction;
  if(s.id!==b.stripe_session_id||s.livemode!==false||s.mode!=="payment"||s.payment_status!=="paid"||s.metadata?.resoul_booking_id!==b.id||s.client_reference_id!==b.id||s.currency!=="eur"||!Number.isSafeInteger(s.amount_total)||s.amount_total<=0)return false;
  if(p?.object!=="payment_intent"||p.livemode!==false||p.status!=="succeeded"||p.currency!=="eur"||p.amount_received!==s.amount_total)return false;
  if(c?.object!=="charge"||c.livemode!==false||c.payment_intent!==p.id||c.currency!=="eur"||c.paid!==true||c.captured!==true||c.amount_captured!==s.amount_total||!Number.isSafeInteger(c.amount_refunded)||c.amount_refunded<0||c.amount_refunded>s.amount_total||typeof c.disputed!=="boolean")return false;
  if(t?.object!=="balance_transaction"||typeof t.id!=="string"||typeof c.id!=="string"||t.source!==c.id||!["charge","payment"].includes(t.type)||t.currency!=="eur"||t.amount!==s.amount_total||!Number.isSafeInteger(t.fee)||t.fee<0||!Number.isSafeInteger(t.net)||t.net!==t.amount-t.fee)return false;
  await env.BOOKINGS.prepare("INSERT INTO test_finance_transactions(booking_id,charge_id,transaction_id,amount_cents,fee_cents,net_cents,refunded_cents,disputed,synced_at) VALUES(?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(booking_id) DO UPDATE SET charge_id=excluded.charge_id,transaction_id=excluded.transaction_id,amount_cents=excluded.amount_cents,fee_cents=excluded.fee_cents,net_cents=excluded.net_cents,refunded_cents=excluded.refunded_cents,disputed=excluded.disputed,synced_at=excluded.synced_at").bind(b.id,c.id,t.id,t.amount,t.fee,t.net,c.amount_refunded,c.disputed?1:0).run();
  return true;
}
async function autoFinance(env,id,sessionId){
  if(!financeKeyOK(env)||!await financeReady(env))return;
  const b=await env.BOOKINGS.prepare("SELECT id,status,stripe_session_id FROM bookings WHERE id=? AND stripe_session_id=? AND status='paid'").bind(id,sessionId).first();
  if(b)await syncFinance(env,b);
}
const financeMonthFmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit"});
const financeDayFmt=new Intl.DateTimeFormat("de-DE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"});
const financeDate=v=>new Date(String(v||"").replace(" ","T")+(String(v||"").endsWith("Z")?"":"Z"));
const financeMonth=v=>{const d=financeDate(v);return Number.isNaN(d.getTime())?"":financeMonthFmt.format(d);};
const financeEuro=v=>v==null?"—":new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(v/100);
const financeMonthOK=m=>typeof m==="string"&&/^20\d\d-(0[1-9]|1[0-2])$/.test(m);
function financeRange(m){
  const [y,mo]=m.split("-").map(Number);
  // UTC interval padded on both sides, then filtered by Berlin calendar month.
  return [new Date(Date.UTC(y,mo-1,0)).toISOString().slice(0,10),new Date(Date.UTC(y,mo,2)).toISOString().slice(0,10)];
}
async function financeRows(env,month){
  const [start,end]=financeRange(month);
  const r=await env.BOOKINGS.prepare("SELECT b.id,b.status,b.stripe_session_id,b.name,b.offer,b.paid_at,r.number,f.amount_cents,f.fee_cents,f.net_cents,f.refunded_cents,f.disputed,f.synced_at FROM bookings b LEFT JOIN test_receipts r ON r.booking_id=b.id LEFT JOIN test_finance_transactions f ON f.booking_id=b.id WHERE b.status='paid' AND substr(b.stripe_session_id,1,8)='cs_test_' AND b.paid_at>=? AND b.paid_at<? ORDER BY b.paid_at DESC,b.id").bind(start,end).all();
  return (r.results||[]).filter(b=>financeMonth(b.paid_at)===month);
}
const financeMoneyCSV=v=>v==null?"":(v/100).toFixed(2).replace(".",",");
function financeCSV(rows){
  const cell=v=>{let s=String(v??"");if(/^[\s\uFEFF]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const header=["Testmodus","Zahlungsdatum (Berlin)","Buchungs-ID","Test-Beleg","Name","Angebot","Zahlung EUR","Stripe-Gebühr EUR","Nach Zahlungsgebühr EUR","Erstattungen laut Charge EUR","Angefochten","Abgleich (UTC)","Status"];
  return "\uFEFF"+[header,...rows.map(b=>["TEST",financeDayFmt.format(financeDate(b.paid_at)),b.id,b.number,b.name,OFFERS[b.offer]?.name||b.offer,financeMoneyCSV(b.amount_cents),financeMoneyCSV(b.fee_cents),financeMoneyCSV(b.net_cents),financeMoneyCSV(b.refunded_cents),b.disputed==null?"":b.disputed?"Ja":"Nein",b.synced_at,b.synced_at?"Abgeglichen":"Nicht abgeglichen"])].map(r=>r.map(cell).join(";")).join("\r\n")+"\r\n";
}
async function financeRoute(req,env,url){
  const head='<p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Test-Finanzen</h1><p class="notice">Nur Testzahlungen. Keine echten Einnahmen oder Auszahlungen.</p><p><a style="color:#edcc86" href="/verwaltung/finanzen/buchhaltung">Manuelle Buchhaltung &amp; Jahresübersicht öffnen</a></p><p><a style="color:#edcc86" href="/verwaltung/finanzen/erstattungen">Rückerstattungen öffnen</a></p>';
  const page=(body,status=200)=>adminResponse(adminLayout("Test-Finanzen",head+body),status);
  if(req.method==="POST"&&url.pathname===financePath+"/einrichten"){
    await env.BOOKINGS.prepare("CREATE TABLE IF NOT EXISTS test_finance_transactions (\n booking_id TEXT PRIMARY KEY REFERENCES bookings(id),\n charge_id TEXT NOT NULL UNIQUE,\n transaction_id TEXT NOT NULL UNIQUE,\n amount_cents INTEGER NOT NULL CHECK(amount_cents>0),\n fee_cents INTEGER NOT NULL CHECK(fee_cents>=0),\n net_cents INTEGER NOT NULL CHECK(net_cents=amount_cents-fee_cents),\n refunded_cents INTEGER NOT NULL CHECK(refunded_cents>=0 AND refunded_cents<=amount_cents),\n disputed INTEGER NOT NULL CHECK(disputed IN (0,1)),\n synced_at TEXT NOT NULL\n)").run();
    return adminRedirect(financePath);
  }
  if(!await financeReady(env))return page('<p>Die Finanzdatenbank ist noch nicht eingerichtet.</p><form method="post" action="'+financePath+'/einrichten"><button>Test-Finanzen einrichten</button></form>');
  const month=url.searchParams.get("monat")||financeMonthFmt.format(new Date());
  if(!financeMonthOK(month))return page('<p class="error">Ungültiger Monat.</p>',400);
  const rows=await financeRows(env,month);
  if(req.method==="GET"&&url.pathname===financePath+"/export.csv"){
    return new Response(financeCSV(rows),{headers:{...adminHeaders,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="ReSoul_TEST_Finanzen_'+month+'.csv"'}});
  }
  if(req.method==="POST"&&url.pathname===financePath+"/abgleich"){
    if(!financeKeyOK(env))return page('<p class="error">Der Stripe-Testzugang ist nicht eingerichtet.</p>',503);
    const raw=await req.text();if(raw.length>1024)return page('<p>Ungültige Anfrage.</p>',400);
    const id=new URLSearchParams(raw).get("bookingId");
    const candidates=id?rows.filter(b=>b.id===id):[...rows].sort((a,b)=>(a.synced_at||"").localeCompare(b.synced_at||"")).slice(0,12);
    let ok=0,failed=0;
    for(const b of candidates){try{if(await syncFinance(env,b))ok++;else failed++;}catch{failed++;}}
    return adminRedirect(financePath+"?monat="+month+"&ok="+ok+"&offen="+failed);
  }
  if(req.method!=="GET"||url.pathname!==financePath)return page("Seite nicht gefunden.",404);
  const known=rows.filter(b=>b.synced_at),sum=k=>known.reduce((n,b)=>n+b[k],0);
  const total=k=>known.length?financeEuro(sum(k)):"—";
  const stat=(l,v)=>'<div class="stat"><b style="font-size:clamp(16px,4.4vw,25px)">'+adminEsc(v)+'</b><span>'+l+'</span></div>';
  const ok=url.searchParams.get("ok"),failed=url.searchParams.get("offen");
  const feedback=ok!==null&&/^\d{1,4}$/.test(ok)&&/^\d{1,4}$/.test(failed||"")?'<p class="notice">'+ok+' aktualisiert, '+failed+' nicht abgleichbar. Fehlende Angaben bleiben offen; vorhandene Werte zeigen den letzten erfolgreichen Abgleich.</p>':"";
  const link=financePath+"?monat="+month,action=financePath+"/abgleich?monat="+month;
  const cards=rows.map(b=>'<div class="order"><strong>'+adminEsc(OFFERS[b.offer]?.name||b.offer)+'</strong><div>'+adminEsc(b.name)+' · '+adminEsc(adminDisplayDate(b.paid_at))+(b.number?' · Test-Beleg '+b.number:'')+'</div><div class="details">'+[["Zahlung",financeEuro(b.amount_cents)],["Stripe-Gebühr",financeEuro(b.fee_cents)],["Nach Zahlungsgebühr",financeEuro(b.net_cents)],["Erstattungen laut Charge",financeEuro(b.refunded_cents)]].map(([l,v])=>'<div><div class="label">'+l+'</div>'+adminEsc(v)+'</div>').join("")+'</div>'+(b.disputed?'<p class="error">Zahlung angefochten.</p>':'')+'<p class="label">'+(b.synced_at?'Letzter Abgleich: '+adminEsc(b.synced_at)+' UTC':'Noch nicht abgeglichen')+'</p><form method="post" action="'+action+'"><input type="hidden" name="bookingId" value="'+adminEsc(b.id)+'"><button class="secondary">Aktualisieren</button></form></div>').join("");
  return page('<form class="row" method="get" action="'+financePath+'"><label for="monat">Monat</label><input style="width:auto;margin:0" id="monat" type="month" name="monat" value="'+month+'" required><button>Anzeigen</button></form>'+feedback+'<div class="stats">'+stat("Zahlungen",total("amount_cents"))+stat("Stripe-Gebühren",total("fee_cents"))+stat("Nach Gebühren",total("net_cents"))+'</div><p>Erstattungen laut Charge: '+adminEsc(total("refunded_cents"))+'</p><p class="muted">'+known.length+' von '+rows.length+' bezahlten Testbuchungen abgeglichen. Summen enthalten nur abgeglichene Zahlungen, vor Erstattungen. Erstattungen werden der ursprünglichen Buchung zugeordnet; Auszahlung, weitere Gebühren, Rückbuchungen und Steuern sind nicht abgerechnet.</p><form method="post" action="'+action+'"><button>Stripe-Daten abgleichen</button></form><p class="label">Pro Vorgang bis zu 12 Buchungen, fehlende zuerst.</p><p><a style="color:#edcc86" href="'+financePath+'/export.csv?monat='+month+'">Monatsübersicht als CSV herunterladen</a></p><h2>Einzelne Zahlungen</h2>'+(cards||'<p class="muted">Keine bezahlten Testbuchungen in diesem Monat.</p>'));
}

/* Separate sandbox journal. Originals and test receipts are not overwritten. */
const ledgerPath=financePath+"/buchhaltung";
const ledgerSchema="CREATE TABLE IF NOT EXISTS test_ledger_entries (\n id TEXT PRIMARY KEY,\n entry_date TEXT NOT NULL,\n kind TEXT NOT NULL CHECK(kind IN ('income','expense')),\n category TEXT NOT NULL,\n description TEXT NOT NULL,\n counterparty TEXT NOT NULL,\n amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),\n payment_method TEXT NOT NULL,\n receipt_ref TEXT NOT NULL,\n attachment_name TEXT,\n attachment_type TEXT,\n attachment_base64 TEXT,\n attachment_sha256 TEXT,\n reversal_of TEXT UNIQUE REFERENCES test_ledger_entries(id),\n created_at TEXT NOT NULL,\n CHECK(reversal_of IS NULL OR attachment_base64 IS NULL)\n)";
const ledgerAttachmentSchema="CREATE TABLE IF NOT EXISTS test_ledger_attachments (\n id TEXT PRIMARY KEY,\n entry_id TEXT NOT NULL REFERENCES test_ledger_entries(id),\n attachment_name TEXT NOT NULL,\n attachment_type TEXT NOT NULL CHECK(attachment_type IN ('application/pdf','image/jpeg','image/png')),\n attachment_base64 TEXT NOT NULL,\n attachment_sha256 TEXT NOT NULL,\n created_at TEXT NOT NULL,\n UNIQUE(entry_id,attachment_sha256)\n)";
const ledgerAttachmentsReady=async env=>!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_ledger_attachments'").first();
const ledgerReady=async env=>!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_ledger_entries'").first();
const ledgerCategories={income:{reading:"Readings",session:"1:1-Sessions",individual:"Individuelle Aufträge",other:"Sonstige Einnahmen"},expense:{software:"Software / Website",marketing:"Werbung / Marketing",education:"Weiterbildung",office:"Büro / Arbeitsmittel",bank:"Bank- und Zahlungsgebühren (außer automatischem Stripe-Abgleich)",travel:"Fahrt- und Reisekosten",other:"Sonstige Ausgaben"}};
const ledgerMethods={transfer:"Überweisung",paypal:"PayPal",cash:"Bar",card:"Karte",other:"Sonstige"};
const ledgerToday=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const ledgerIdOK=id=>typeof id==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
function ledgerDateOK(s){if(typeof s!=="string"||!/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(s))return false;const d=new Date(s+"T00:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;}
function ledgerAmount(s){if(typeof s!=="string"||!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(s))return null;const [whole,frac=""]=s.replace(",",".").split(".");const cents=Number(whole)*100+Number(frac.padEnd(2,"0"));return cents>=1&&cents<=100000000?cents:null;}
function ledgerField(form,key,max,required=false){const v=form.get(key);if(typeof v!=="string"||v.length>max||/[\x00-\x1f\x7f]/.test(v)||required&&!v.trim())throw Error("Bitte überprüfe die Angaben.");return v.trim();}
async function ledgerForm(req){
  // Read a bounded body even if the request has no Content-Length.
  const limit=1100000,reader=req.body?.getReader();if(!reader)throw Error("Ungültige Anfrage.");
  const chunks=[];let n=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();throw Error("Die Datei ist zu groß. Maximal 1 MB.");}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(n);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length;}
  return await new Response(bytes,{headers:{"Content-Type":req.headers.get("Content-Type")||""}}).formData();
}
async function ledgerAttachment(file){
  if(!file||typeof file==="string"||file.size===0)return [null,null,null,null];
  if(file.size>1000000)throw Error("Die Datei ist zu groß. Maximal 1 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());let type=null;
  if(bytes.length>5&&String.fromCharCode(...bytes.slice(0,5))==="%PDF-")type="application/pdf";
  else if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))type="image/png";
  else if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type="image/jpeg";
  if(!type)throw Error("Bitte lade eine PDF-, JPG- oder PNG-Datei hoch.");
  const name=String(file.name||"Beleg").replace(/[\x00-\x1f\x7f]/g,"").slice(0,160);
  let raw="";for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return [name,type,btoa(raw),adminHex(await crypto.subtle.digest("SHA-256",bytes))];
}
const ledgerDateLabel=s=>s.split("-").reverse().join(".");
const ledgerSign=r=>r.reversal_of?-1:1;
const ledgerCategory=r=>ledgerCategories[r.kind]?.[r.category]||r.category;
const manualRefundSchema="CREATE TABLE IF NOT EXISTS test_manual_refunds (\n number INTEGER PRIMARY KEY,\n request_id TEXT NOT NULL UNIQUE,\n entry_id TEXT NOT NULL REFERENCES test_ledger_entries(id),\n refund_date TEXT NOT NULL,\n amount_cents INTEGER NOT NULL CHECK(amount_cents>0),\n payment_method TEXT NOT NULL,\n reference TEXT NOT NULL,\n reason TEXT NOT NULL,\n created_at TEXT NOT NULL,\n original_number INTEGER REFERENCES test_manual_invoices(number),\n pdf_base64 TEXT,\n UNIQUE(entry_id,reference)\n)";

const manualRefundReady=async env=>!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_manual_refunds'").first();
async function manualRefundPeriod(env,start,end){
  if(!await manualRefundReady(env))return {rows:[],totals:new Map()};
  const rows=(await env.BOOKINGS.prepare("SELECT r.number,r.entry_id,r.refund_date,r.amount_cents,r.payment_method,r.reference,r.reason,r.created_at,r.original_number,r.pdf_base64 IS NOT NULL AS has_pdf,e.description,e.counterparty,e.category FROM test_manual_refunds r JOIN test_ledger_entries e ON e.id=r.entry_id WHERE r.refund_date>=? AND r.refund_date<? ORDER BY r.refund_date DESC,r.number DESC").bind(start,end).all()).results||[];
  const totals=new Map(((await env.BOOKINGS.prepare("SELECT entry_id,SUM(amount_cents) AS amount FROM test_manual_refunds GROUP BY entry_id").all()).results||[]).map(r=>[r.entry_id,r.amount]));
  return {rows,totals};
}
function manualRefundForm(r,already){
 if(r.kind!=="income"||r.reversal_of)return "";
 const left=r.amount_cents-already;
 return (already?'<p class="label">Bereits zurückgezahlt: '+adminEsc(financeEuro(already))+'</p>':'')+(left>0?'<details><summary>Rückerstattung erfassen</summary><form method="post" action="'+ledgerPath+'/rueckzahlung"><input type="hidden" name="entryId" value="'+r.id+'"><input type="hidden" name="requestId" value="'+crypto.randomUUID()+'"><p class="notice">Nur bereits durchgeführte Test-Rückzahlungen erfassen. Hier wird kein Geld überwiesen. Maximal '+adminEsc(financeEuro(left))+'.</p><label>Rückzahlungsdatum<input type="date" name="date" min="'+r.entry_date+'" max="'+ledgerToday()+'" value="'+ledgerToday()+'" required></label><label>Betrag in Euro<input name="amount" inputmode="decimal" value="'+(left/100).toFixed(2).replace(".",",")+'" required maxlength="10"></label><label>Zahlungsart<select name="method">'+Object.entries(ledgerMethods).map(([v,l])=>'<option value="'+v+'"'+(v===r.payment_method?' selected':'')+'>'+adminEsc(l)+'</option>').join("")+'</select></label><label>Referenz der Rückzahlung (eindeutig)<input name="reference" maxlength="100" required placeholder="z. B. PayPal-Transaktionsnummer"></label><label>Grund<input name="reason" maxlength="150" required></label><label><input style="width:auto" type="checkbox" name="confirmed" value="yes" required> Test-Rückzahlung ist bereits erfolgt.</label><button>Rückerstattung speichern</button></form></details>':'');
}
async function createManualRefund(req,env){
 const raw=await req.text();if(raw.length>4096)throw Error("Ungültige Anfrage.");
 const f=new URLSearchParams(raw),id=f.get("entryId"),requestId=f.get("requestId"),date=f.get("date"),amount=ledgerAmount(f.get("amount")),method=f.get("method"),reference=ledgerField(f,"reference",100,true),reason=ledgerField(f,"reason",150,true);
 if(!ledgerIdOK(id)||!ledgerIdOK(requestId)||!ledgerDateOK(date)||date>ledgerToday()||amount===null||!Object.hasOwn(ledgerMethods,method)||f.get("confirmed")!=="yes")throw Error("Bitte überprüfe die Angaben zur Test-Rückzahlung.");
 const db=env.BOOKINGS;await db.prepare(manualInvoiceSchema).run();await db.prepare(manualRefundSchema).run();
 const entry=await db.prepare("SELECT * FROM test_ledger_entries WHERE id=? AND kind='income' AND reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM test_ledger_entries s WHERE s.reversal_of=?)").bind(id,id).first();
 if(!entry||date<entry.entry_date)throw Error("Keine passende aktive Einnahme oder ungültiges Rückzahlungsdatum.");
 const same=r=>r.entry_id===id&&r.refund_date===date&&r.amount_cents===amount&&r.payment_method===method&&r.reference===reference&&r.reason===reason;
 const existing=await db.prepare("SELECT * FROM test_manual_refunds WHERE request_id=? OR (entry_id=? AND reference=?)").bind(requestId,id,reference).first();
 if(existing){if(!same(existing))throw Error("Diese Rückzahlungsreferenz ist bereits vergeben.");return date;}
 const issuer=issuerAddress(env);
 const invoice=await manualInvoicesReady(env)?await db.prepare("SELECT * FROM test_manual_invoices WHERE entry_id=?").bind(id).first():null;
 if(invoice&&!issuer)throw Error("Geschäftsanschrift fehlt. Korrekturbeleg kann noch nicht erstellt werden.");
 for(let attempt=0;attempt<8;attempt++){
   const n=(await db.prepare("SELECT COALESCE(MAX(number),0)+1 AS n FROM test_manual_refunds").first()).n,issued=new Date().toISOString();
   let encoded=null;
   if(invoice){const pdf=receiptPDF({manual:true,refund:true,manual_refund:true,number:n,original_number:invoice.number,customer_name:invoice.customer_name,issuer_address:issuer,billing:invoice,offer_name:invoice.service_name,amount_cents:amount,payment_method:ledgerMethods[method],paid_at:date+"T12:00:00Z",issued_at:issued});let raw="";for(let i=0;i<pdf.length;i+=8192)raw+=String.fromCharCode(...pdf.subarray(i,i+8192));encoded=btoa(raw);}
   const result=await db.prepare("INSERT INTO test_manual_refunds(number,request_id,entry_id,refund_date,amount_cents,payment_method,reference,reason,created_at,original_number,pdf_base64) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM test_ledger_entries WHERE reversal_of=?) AND (SELECT COALESCE(SUM(amount_cents),0) FROM test_manual_refunds WHERE entry_id=?)+?<=? AND COALESCE((SELECT number FROM test_manual_invoices WHERE entry_id=?),0)=? ON CONFLICT DO NOTHING").bind(n,requestId,id,date,amount,method,reference,reason,issued,invoice?.number??null,encoded,id,id,amount,entry.amount_cents,id,invoice?.number??0).run();
   if(result.meta?.changes===1||result.changes===1)return date;
   const stored=await db.prepare("SELECT * FROM test_manual_refunds WHERE request_id=? OR (entry_id=? AND reference=?)").bind(requestId,id,reference).first();
   if(stored){if(!same(stored))throw Error("Diese Rückzahlungsreferenz ist bereits vergeben.");return date;}
 }
 throw Error("Rückzahlung überschreitet den offenen Betrag oder die Buchung wurde storniert.");
}

async function ledgerData(env,month,year){
  const prefix=month||year;
  const [y,m]=prefix.split("-").map(Number);
  const end=month?new Date(Date.UTC(y,m,1)).toISOString().slice(0,10):String(y+1)+"-01-01";
  const start=month?month+"-01":year+"-01-01";
  const manual=(await env.BOOKINGS.prepare("SELECT id,entry_date,kind,category,description,counterparty,amount_cents,payment_method,receipt_ref,attachment_name,attachment_sha256,reversal_of,created_at FROM test_ledger_entries WHERE entry_date>=? AND entry_date<? ORDER BY entry_date DESC,created_at DESC,id").bind(start,end).all()).results||[];
  const byEntry=new Map(manual.map(r=>[r.id,r]));
  for(const r of manual)r.extra_attachments=[];
  if(await ledgerAttachmentsReady(env)){
    const attachments=(await env.BOOKINGS.prepare("SELECT a.id,a.entry_id,a.attachment_name,a.attachment_sha256,a.created_at FROM test_ledger_attachments a JOIN test_ledger_entries e ON e.id=a.entry_id WHERE e.entry_date>=? AND e.entry_date<? ORDER BY a.created_at,a.id").bind(start,end).all()).results||[];
    for(const a of attachments)byEntry.get(a.entry_id)?.extra_attachments.push(a);
  }
  if(await manualInvoicesReady(env)){
    const invoices=(await env.BOOKINGS.prepare("SELECT i.entry_id,i.number,i.mail_state FROM test_manual_invoices i JOIN test_ledger_entries e ON e.id=i.entry_id WHERE e.entry_date>=? AND e.entry_date<?").bind(start,end).all()).results||[];
    for(const i of invoices){const r=byEntry.get(i.entry_id);if(r)r.manual_invoice=i;}
  }
  const months=month?[month]:Array.from({length:12},(_,i)=>year+"-"+String(i+1).padStart(2,"0"));
  const stripeRows=(await Promise.all(months.map(m=>financeRows(env,m)))).flat();
  const known=stripeRows.filter(b=>b.synced_at),sum=k=>known.reduce((n,b)=>n+b[k],0);
  const manualIncome=manual.filter(r=>r.kind==="income").reduce((n,r)=>n+ledgerSign(r)*r.amount_cents,0);
  const manualExpense=manual.filter(r=>r.kind==="expense").reduce((n,r)=>n+ledgerSign(r)*r.amount_cents,0);
  const refunds=await refundPeriod(env,prefix,start,end);
  const manualRefunds=await manualRefundPeriod(env,start,end);
  const manualRefundAmount=manualRefunds.rows.reduce((n,r)=>n+r.amount_cents,0);
  const refundAmount=refunds.rows.reduce((n,r)=>n+r.amount_cents,0),refundFee=refunds.rows.reduce((n,r)=>n+r.fee_cents,0);
  const unresolved=known.filter(b=>b.refunded_cents>(refunds.totals.get(b.id)||0)).length;
  return {manual,stripeRows,known,manualIncome,manualExpense,manualRefunds,manualRefundAmount,stripeIncome:sum("amount_cents"),stripeFee:sum("fee_cents"),refunded:sum("refunded_cents"),disputed:known.filter(r=>r.disputed).length,refundRows:refunds.rows,refundAmount,refundFee,unresolved};
}
function ledgerCSV(data){
  const {manual,stripeRows}=data;
  const header=["Testmodus","Zahlungsdatum (Berlin)","Art","Kategorie","Beschreibung","Geschäftspartner","Buchungs-ID","Belegreferenz","Zahlungsart","Betrag EUR","Erfasst / Abgleich UTC","Storno von","Dateiname","SHA-256","Status","Nachgereichte Dateibelege (ID, Name, SHA-256, UTC)"];
  const lines=manual.map(r=>["TEST",ledgerDateLabel(r.entry_date),r.kind==="income"?"Einnahme":"Ausgabe",ledgerCategory(r),r.description,r.counterparty,r.id,[r.receipt_ref,r.manual_invoice?"Test-Rechnung M-"+r.manual_invoice.number:""].filter(Boolean).join(" | "),ledgerMethods[r.payment_method]||r.payment_method,ledgerSign(r)*r.amount_cents,r.created_at,r.reversal_of,r.attachment_name,r.attachment_sha256,r.reversal_of?"Storno":r.attachment_name||r.extra_attachments.length?"Beleg gespeichert":"Kein Dateibeleg",r.extra_attachments.map(a=>[a.id,a.attachment_name,a.attachment_sha256,a.created_at].join(" | ")).join("\n")]);
  for(const b of stripeRows){
    const base=["TEST",financeDayFmt.format(financeDate(b.paid_at))],desc=OFFERS[b.offer]?.name||b.offer;
    lines.push([...base,"Einnahme","Stripe-Zahlung",desc,b.name,b.id,b.number?"Test-Beleg "+b.number:"","Stripe",b.amount_cents,b.synced_at,null,null,null,b.synced_at?"Abgeglichen":"Nicht abgeglichen"]);
    if(b.synced_at){lines.push([...base,"Ausgabe","Stripe-Gebühr",desc,b.name,b.id,b.number?"Test-Beleg "+b.number:"","Stripe",b.fee_cents,b.synced_at,null,null,null,"Abgeglichen"]);if(b.refunded_cents||b.disputed)lines.push([...base,"Prüfhinweis","Erstattung / Streitfall","Erstattung laut Charge (ursprüngliches Zahlungsdatum; kein EÜR-Buchungssatz)",b.name,b.id,null,"Stripe",null,b.synced_at,null,null,null,b.disputed?"Angefochten":"Erstattungsabgleich prüfen"]);}
  }
  for(const r of data.manualRefunds.rows){
    lines.push(["TEST",ledgerDateLabel(r.refund_date),"Einnahme","Manuelle Rückerstattung",r.description+" | "+r.reason,r.counterparty,r.entry_id,[r.reference,r.has_pdf?"Test-Korrektur MR-"+r.number:""].filter(Boolean).join(" | "),ledgerMethods[r.payment_method],-r.amount_cents,r.created_at,null,null,null,r.has_pdf?"Korrekturbeleg gespeichert":"Kein Original-Testbeleg vorhanden"]);
  }
  for(const r of data.refundRows||[]){
    const base=["TEST",financeDayFmt.format(financeDate(r.posted_at))],desc=OFFERS[r.offer]?.name||r.offer,ref=r.has_pdf?"Test-Korrektur R-"+r.number:"";
    lines.push([...base,"Einnahme","Stripe-Erstattung",desc,r.name,r.booking_id,ref,"Stripe",-r.amount_cents,r.synced_at,r.refund_id,null,null,"Bestätigte Stripe-Saldobuchung"]);
    if(r.fee_cents)lines.push([...base,"Ausgabe","Stripe-Erstattungsgebühr / Korrektur",desc,r.name,r.booking_id,ref,"Stripe",r.fee_cents,r.synced_at,r.refund_id,null,null,"Bestätigte Stripe-Saldobuchung"]);
  }
  const cell=(v,i)=>{if(v==null)return '""';let s=i===9&&typeof v==="number"?financeMoneyCSV(v):String(v);if(!(i===9&&typeof v==="number")&&/^[\s\uFEFF]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  return "\uFEFF"+[header,...lines].map(r=>r.map(cell).join(";")).join("\r\n")+"\r\n";
}
async function ledgerRoute(req,env,url){
  const head='<p><a style="color:#edcc86" href="'+financePath+'">Zurück zu Finanzen</a></p><h1>Test-Buchhaltung</h1><p class="notice">Ausschließlich erfundene Testdaten. Kein EÜR-Nachweis und keine echten Einnahmen, Ausgaben oder Belege.</p>';
  const page=(body,status=200)=>adminResponse(adminLayout("Test-Buchhaltung",head+body),status);
  const fail=(msg,status=400)=>page('<p class="error">'+adminEsc(msg)+'</p><p><a style="color:#edcc86" href="'+ledgerPath+'">Zurück zur Test-Buchhaltung</a></p>',status);
  try{
    if(req.method==="POST"&&url.pathname===ledgerPath+"/einrichten"){await env.BOOKINGS.prepare(ledgerSchema).run();return adminRedirect(ledgerPath);}
    if(!await ledgerReady(env))return page('<p>Die Test-Buchhaltung ist noch nicht eingerichtet.</p><form method="post" action="'+ledgerPath+'/einrichten"><button>Test-Buchhaltung einrichten</button></form>');
    if(req.method==="POST"&&url.pathname===ledgerPath+"/beleg-nachreichen"){
      let form;try{form=await ledgerForm(req);}catch(e){return fail(e.message==="Die Datei ist zu groß. Maximal 1 MB."?e.message:"Datei oder Formular konnte nicht gelesen werden.");}
      let id,attachment;
      try{
        id=ledgerField(form,"entryId",36,true);if(!ledgerIdOK(id))throw Error("Ungültige Buchung.");
        attachment=await ledgerAttachment(form.get("attachment"));if(!attachment[2])throw Error("Bitte wähle eine Datei aus.");
      }catch(e){return fail(e.message);}
      const original=await env.BOOKINGS.prepare("SELECT entry_date,attachment_sha256 FROM test_ledger_entries WHERE id=? AND reversal_of IS NULL").bind(id).first();
      if(!original)return fail("Buchung nicht gefunden.",404);
      // The authenticated upload creates the separate table if this is the first use.
      await env.BOOKINGS.prepare(ledgerAttachmentSchema).run();
      if(original.attachment_sha256!==attachment[3]){
        await env.BOOKINGS.prepare("INSERT INTO test_ledger_attachments(id,entry_id,attachment_name,attachment_type,attachment_base64,attachment_sha256,created_at) VALUES(?,?,?,?,?,?,datetime('now')) ON CONFLICT(entry_id,attachment_sha256) DO NOTHING").bind(crypto.randomUUID(),id,...attachment).run();
      }
      return adminRedirect(ledgerPath+"?monat="+original.entry_date.slice(0,7));
    }
    if(req.method==="GET"&&url.pathname.startsWith(ledgerPath+"/nachtrag/")){
      const id=url.pathname.slice((ledgerPath+"/nachtrag/").length);if(!ledgerIdOK(id)||!await ledgerAttachmentsReady(env))return fail("Beleg nicht gefunden.",404);
      const b=await env.BOOKINGS.prepare("SELECT attachment_type,attachment_base64 FROM test_ledger_attachments WHERE id=?").bind(id).first();if(!b?.attachment_base64)return fail("Beleg nicht gefunden.",404);
      const ext={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"}[b.attachment_type];if(!ext)return fail("Beleg nicht verfügbar.",404);
      return new Response(Uint8Array.from(atob(b.attachment_base64),c=>c.charCodeAt(0)),{headers:{...adminHeaders,"Content-Type":b.attachment_type,"Content-Disposition":'attachment; filename="ReSoul_TEST_Nachtrag_'+id+'.'+ext+'"'}});
    }
    if(req.method==="POST"&&url.pathname===ledgerPath+"/erfassen"){
      let form;try{form=await ledgerForm(req);}catch(e){return fail(e.message==="Die Datei ist zu groß. Maximal 1 MB."?e.message:"Datei oder Formular konnte nicht gelesen werden.");}
      let id,kind,entryDate,category,description,counterparty,amount,method,ref,attachment;
      try{
        id=ledgerField(form,"entryId",36,true);kind=ledgerField(form,"kind",10,true);entryDate=ledgerField(form,"entryDate",10,true);category=ledgerField(form,"category",20,true);description=ledgerField(form,"description",200,true);counterparty=ledgerField(form,"counterparty",120);method=ledgerField(form,"method",20,true);ref=ledgerField(form,"receiptRef",100);amount=ledgerAmount(form.get("amount"));
        if(!ledgerIdOK(id)||!Object.hasOwn(ledgerCategories,kind)||!Object.hasOwn(ledgerCategories[kind],category)||!ledgerDateOK(entryDate)||entryDate>ledgerToday()||amount===null||!Object.hasOwn(ledgerMethods,method))throw Error("Bitte prüfe Datum, Betrag und Kategorie.");
        attachment=await ledgerAttachment(form.get("attachment"));
      }catch(e){return fail(e.message);}
      await env.BOOKINGS.prepare("INSERT INTO test_ledger_entries(id,entry_date,kind,category,description,counterparty,amount_cents,payment_method,receipt_ref,attachment_name,attachment_type,attachment_base64,attachment_sha256,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(id) DO NOTHING").bind(id,entryDate,kind,category,description,counterparty,amount,method,ref,...attachment).run();
      return adminRedirect(ledgerPath+"?monat="+entryDate.slice(0,7));
    }
    if(req.method==="POST"&&url.pathname===ledgerPath+"/rueckzahlung"){
      try{const date=await createManualRefund(req,env);return adminRedirect(ledgerPath+"?monat="+date.slice(0,7));}catch(e){return fail(e.message&&/^(Bitte|Ungültige|Keine|Diese|Geschäftsanschrift|Rückzahlung)/.test(e.message)?e.message:"Test-Rückzahlung konnte nicht gespeichert werden.");}
    }
    const manualPdf=url.pathname.match(/^\/verwaltung\/finanzen\/buchhaltung\/rueckzahlung\/(\d{1,15})\.pdf$/);
    if(req.method==="GET"&&manualPdf&&await manualRefundReady(env)){
      const r=await env.BOOKINGS.prepare("SELECT pdf_base64 FROM test_manual_refunds WHERE number=?").bind(Number(manualPdf[1])).first();
      if(!r?.pdf_base64)return fail("Beleg nicht gefunden.",404);
      return new Response(Uint8Array.from(atob(r.pdf_base64),c=>c.charCodeAt(0)),{headers:{...adminHeaders,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="ReSoul_TEST_Korrektur_MR-'+manualPdf[1]+'.pdf"'}});
    }
    if(req.method==="POST"&&url.pathname===ledgerPath+"/storno"){
      const raw=await req.text();if(raw.length>2048)return fail("Ungültige Anfrage.");
      const form=new URLSearchParams(raw),id=form.get("id"),reason=(form.get("reason")||"").trim();
      if(!ledgerIdOK(id)||!reason||reason.length>150||/[\x00-\x1f\x7f]/.test(reason))return fail("Bitte gib einen Stornogrund an.");
      const original=await env.BOOKINGS.prepare("SELECT entry_date FROM test_ledger_entries WHERE id=? AND reversal_of IS NULL").bind(id).first();if(!original)return fail("Buchung nicht gefunden.",404);
      await env.BOOKINGS.prepare(manualRefundSchema).run();
      if(await env.BOOKINGS.prepare("SELECT number FROM test_manual_refunds WHERE entry_id=?").bind(id).first())return fail("Diese Einnahme hat eine Rückerstattung. Kein zusätzliches Storno möglich.");
      await env.BOOKINGS.prepare("INSERT INTO test_ledger_entries(id,entry_date,kind,category,description,counterparty,amount_cents,payment_method,receipt_ref,reversal_of,created_at) SELECT ?,entry_date,kind,category,?,counterparty,amount_cents,payment_method,receipt_ref,id,datetime('now') FROM test_ledger_entries WHERE id=? AND reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM test_manual_refunds WHERE entry_id=?) ON CONFLICT(reversal_of) DO NOTHING").bind(crypto.randomUUID(),"Storno: "+reason,id,id).run();
      return adminRedirect(ledgerPath+"?monat="+original.entry_date.slice(0,7));
    }
    if(req.method==="GET"&&url.pathname.startsWith(ledgerPath+"/beleg/")){
      const id=url.pathname.slice((ledgerPath+"/beleg/").length);if(!ledgerIdOK(id))return fail("Beleg nicht gefunden.",404);
      const b=await env.BOOKINGS.prepare("SELECT attachment_type,attachment_base64 FROM test_ledger_entries WHERE id=?").bind(id).first();if(!b?.attachment_base64)return fail("Beleg nicht gefunden.",404);
      const ext={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"}[b.attachment_type];if(!ext)return fail("Beleg nicht verfügbar.",404);
      return new Response(Uint8Array.from(atob(b.attachment_base64),c=>c.charCodeAt(0)),{headers:{...adminHeaders,"Content-Type":b.attachment_type,"Content-Disposition":'attachment; filename="ReSoul_TEST_Beleg_'+id+'.'+ext+'"'}});
    }
    const year=url.searchParams.get("jahr");const month=year?null:(url.searchParams.get("monat")||financeMonthFmt.format(new Date()));
    if(year&&!/^20\d\d$/.test(year)||month&&!financeMonthOK(month))return fail("Ungültiger Zeitraum.");
    const query=year?"?jahr="+year:"?monat="+month;
    if(req.method!=="GET")return fail("Seite nicht gefunden.",404);
    if(url.pathname!==ledgerPath&&url.pathname!==ledgerPath+"/export.csv"&&url.pathname!==ledgerPath+"/archiv.zip")return fail("Seite nicht gefunden.",404);
    const data=await ledgerData(env,month,year);
    if(url.pathname===ledgerPath+"/archiv.zip")return await ledgerArchive(env,data,month,year);
    if(url.pathname===ledgerPath+"/export.csv")return new Response(ledgerCSV(data),{headers:{...adminHeaders,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="ReSoul_TEST_Buchhaltung_'+(year||month)+'.csv"'}});
    const {manual,stripeRows,known,manualIncome,manualExpense,stripeIncome,stripeFee,refunded,disputed,refundAmount,refundFee,unresolved,manualRefunds,manualRefundAmount}=data;
    const complete=known.length===stripeRows.length&&!unresolved&&!disputed;
    const stat=(l,c)=>'<div class="stat"><b style="font-size:clamp(16px,4.2vw,24px)">'+adminEsc(c)+'</b><span>'+l+'</span></div>';
    const options=o=>Object.entries(o).map(([v,l])=>'<option value="'+v+'">'+adminEsc(l)+'</option>').join("");
    const currentYear=year||month.slice(0,4),selectedMonth=month||currentYear+"-01";
    const filter='<form class="row" method="get" action="'+ledgerPath+'"><label for="monat">Monat</label><input id="monat" style="width:auto;margin:0" type="month" name="monat" value="'+selectedMonth+'" required><button>Monat anzeigen</button></form><form class="row" style="margin-top:12px" method="get" action="'+ledgerPath+'"><label for="jahr">Jahr</label><input id="jahr" style="width:100px;margin:0" type="number" min="2000" max="2099" name="jahr" value="'+currentYear+'" required><button>Jahr anzeigen</button></form>';
    const forms=["income","expense"].map(kind=>'<details class="order"><summary><strong>'+ (kind==="income"?"Manuelle Einnahme erfassen":"Betriebsausgabe erfassen")+'</strong></summary><form method="post" enctype="multipart/form-data" action="'+ledgerPath+'/erfassen"><input type="hidden" name="entryId" value="'+crypto.randomUUID()+'"><input type="hidden" name="kind" value="'+kind+'"><label>Zahlungsdatum<input type="date" name="entryDate" value="'+ledgerToday()+'" max="'+ledgerToday()+'" required></label><label>Kategorie<br><select name="category" style="width:100%;margin-bottom:12px">'+options(ledgerCategories[kind])+'</select></label><label>Beschreibung<input name="description" maxlength="200" required></label><label>Geschäftspartner (optional)<input name="counterparty" maxlength="120"></label><label>Betrag in Euro<input name="amount" inputmode="decimal" placeholder="55,00" required maxlength="10"></label><label>Zahlungsart<br><select name="method" style="width:100%;margin-bottom:12px">'+options(ledgerMethods)+'</select></label><label>Belegnummer / Referenz (optional)<input name="receiptRef" maxlength="100"></label><label>Test-Beleg (PDF, JPG, PNG, max. 1 MB)<input type="file" name="attachment" accept=".pdf,.jpg,.jpeg,.png"></label><button>Testbuchung speichern</button></form></details>').join("");
    const reversed=new Set(manual.filter(r=>r.reversal_of).map(r=>r.reversal_of));
    const attachmentsHTML=r=>{
      const original=r.attachment_name?'<p><a style="color:#edcc86" href="'+ledgerPath+'/beleg/'+r.id+'">'+adminEsc(r.attachment_name)+' herunterladen</a></p>':"";
      const added=r.extra_attachments.map(a=>'<p><a style="color:#edcc86" href="'+ledgerPath+'/nachtrag/'+a.id+'">'+adminEsc(a.attachment_name)+' herunterladen</a><br><span class="label">Nachgereicht: '+adminEsc(a.created_at)+' UTC</span></p>').join("");
      if(r.reversal_of)return original+added;
      return original+added+(!original&&!added?'<p class="muted">Kein Dateibeleg gespeichert.</p>':'')+'<details><summary>Beleg nachreichen</summary><form method="post" enctype="multipart/form-data" action="'+ledgerPath+'/beleg-nachreichen"><input type="hidden" name="entryId" value="'+r.id+'"><label>Test-Datei (PDF, JPG, PNG, max. 1 MB)<input type="file" name="attachment" accept=".pdf,.jpg,.jpeg,.png" required></label><button>Beleg hinzufügen</button></form></details>';
    };
    const invoiceHTML=r=>r.reversal_of||r.kind!=="income"?"":r.manual_invoice?manualInvoiceLink(r.manual_invoice,reversed.has(r.id)):reversed.has(r.id)||manualRefunds.totals.has(r.id)?"":manualInvoiceForm(r);
    const cards=manual.map(r=>'<div class="order"><strong>'+adminEsc(r.description)+'</strong><p>'+adminEsc(ledgerDateLabel(r.entry_date))+' · '+adminEsc(r.kind==="income"?"Einnahme":"Ausgabe")+' · '+adminEsc(financeEuro(ledgerSign(r)*r.amount_cents))+'</p><p class="label">'+adminEsc(ledgerCategory(r))+' · '+adminEsc(ledgerMethods[r.payment_method])+(r.counterparty?' · '+adminEsc(r.counterparty):'')+'</p>'+(r.receipt_ref?'<p>Beleg: '+adminEsc(r.receipt_ref)+'</p>':'')+attachmentsHTML(r)+invoiceHTML(r)+(!reversed.has(r.id)?manualRefundForm(r,manualRefunds.totals.get(r.id)||0):"")+(r.reversal_of?'<p class="label">Storno der ursprünglichen Buchung.</p>':reversed.has(r.id)?'<p class="label">Storniert · Original bleibt gespeichert.</p>':manualRefunds.totals.has(r.id)?'<p class="label">Rückerstattung erfasst. Kein zusätzliches Storno.</p>':'<details><summary>Testbuchung korrigieren / stornieren</summary><form method="post" action="'+ledgerPath+'/storno"><input type="hidden" name="id" value="'+r.id+'"><label>Stornogrund<input name="reason" maxlength="150" required></label><button class="secondary">Stornobuchung erfassen</button></form></details>')+'<p class="label">Erfasst: '+adminEsc(r.created_at)+' UTC</p></div>').join("");
    const missing=manual.filter(r=>!r.reversal_of&&!reversed.has(r.id)&&!r.attachment_name&&!r.extra_attachments.length).length;
    return page(filter+'<h2 style="margin-top:22px">Übersicht '+adminEsc(year||month)+'</h2><div class="stats">'+stat("Einnahmen",financeEuro(manualIncome+stripeIncome-refundAmount-manualRefundAmount))+stat("Ausgaben inkl. Stripe",financeEuro(manualExpense+stripeFee+refundFee))+stat(complete?"Test-Überschuss":"Vorläufiger Saldo",financeEuro(manualIncome+stripeIncome-refundAmount-manualRefundAmount-manualExpense-stripeFee-refundFee))+'</div><p>Manuelle Einnahmen: '+adminEsc(financeEuro(manualIncome))+'<br>Stripe-Zahlungen: '+adminEsc(financeEuro(stripeIncome))+'<br>Manuelle Ausgaben: '+adminEsc(financeEuro(manualExpense))+'<br>Stripe-Gebühren: '+adminEsc(financeEuro(stripeFee))+'<br>Stripe-Erstattungen: '+adminEsc(financeEuro(refundAmount))+'<br>Manuelle Rückerstattungen: '+adminEsc(financeEuro(manualRefundAmount))+'<br>Gebührenänderungen bei Erstattungen: '+adminEsc(financeEuro(refundFee))+'</p><p><a style="color:#edcc86" href="/verwaltung/finanzen/erstattungen">Rückerstattungen abgleichen / Korrekturbelege</a></p><p class="muted">'+known.length+' von '+stripeRows.length+' Stripe-Testbuchungen abgeglichen. '+missing+' manuelle Buchungen ohne Dateibeleg. '+(!complete?'Erstattungen, Streitfälle oder fehlende Stripe-Daten müssen separat geprüft werden. ':'')+'Keine steuerliche Gewinnermittlung. Bestätigte Erstattungen werden nach Stripe-Saldobuchungsdatum berücksichtigt; Auszahlungen und Streitfälle sind noch nicht vollständig abgerechnet.</p><p><a style="color:#edcc86" href="'+ledgerPath+'/export.csv'+query+'">Buchhaltung als CSV herunterladen</a></p><p><a style="color:#edcc86" href="'+ledgerPath+'/archiv.zip'+query+'">'+(year?'Jahresarchiv':'Monatsarchiv')+' als ZIP herunterladen</a></p><h2>Manuelle Testbuchungen</h2><p class="label">Stripe-Zahlungen und deren Gebühren nicht erneut manuell erfassen.</p>'+forms+(cards||'<p class="muted">Keine manuellen Testbuchungen im gewählten Zeitraum.</p>')+(manualRefunds.rows.length?'<h2>Manuelle Rückerstattungen</h2>'+manualRefunds.rows.map(r=>'<div class="order"><strong>'+adminEsc(r.description)+'</strong><p>'+adminEsc(ledgerDateLabel(r.refund_date))+' · '+adminEsc(financeEuro(-r.amount_cents))+' · '+adminEsc(ledgerMethods[r.payment_method])+'</p><p class="label">'+adminEsc(r.reason)+' · '+adminEsc(r.reference)+'</p>'+(r.has_pdf?'<a style="color:#edcc86" href="'+ledgerPath+'/rueckzahlung/'+r.number+'.pdf">Korrekturbeleg MR-'+r.number+' herunterladen</a>':'<p class="label">Kein ursprünglicher Test-Beleg vorhanden. Rückzahlung ist erfasst.</p>')+'</div>').join(""):""));
  }catch{return fail("Die Test-Buchhaltung ist vorübergehend nicht verfügbar. Bitte versuche es erneut.",503);}
}

const manualInvoicePath=ledgerPath+"/rechnungen";
const manualInvoiceSchema="CREATE TABLE IF NOT EXISTS test_manual_invoices (\n number INTEGER PRIMARY KEY CHECK(number>=1),\n entry_id TEXT NOT NULL UNIQUE REFERENCES test_ledger_entries(id),\n customer_name TEXT NOT NULL,\n customer_email TEXT NOT NULL,\n first_name TEXT NOT NULL,\n street TEXT NOT NULL,\n postal_code TEXT NOT NULL,\n city TEXT NOT NULL,\n country TEXT NOT NULL,\n service_name TEXT NOT NULL,\n amount_cents INTEGER NOT NULL,\n payment_method TEXT NOT NULL,\n paid_at TEXT NOT NULL,\n issued_at TEXT NOT NULL,\n pdf_base64 TEXT NOT NULL,\n mail_state TEXT CHECK(mail_state IN ('sending','sent','failed','unknown')),\n mail_id TEXT,\n mail_updated_at TEXT,\n mail_stage TEXT\n)";
const manualInvoicesReady=async env=>!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_manual_invoices'").first();
async function sendManualInvoice(env,number){
  if(!testMailReady(env))return "not_configured";
  const invoice=await env.BOOKINGS.prepare("SELECT i.number,i.first_name,i.pdf_base64,i.entry_id,i.service_name FROM test_manual_invoices i WHERE i.number=? AND NOT EXISTS(SELECT 1 FROM test_ledger_entries e WHERE e.reversal_of=i.entry_id)").bind(number).first();
  if(!invoice)return "not_found";
  const mail=makeTestMessage({number:"M-"+invoice.number,first_name:invoice.first_name,pdf_base64:invoice.pdf_base64,manual:true,offer_name:invoice.service_name});
  const result=await env.BOOKINGS.prepare("UPDATE test_manual_invoices SET mail_state='sending',mail_id=?,mail_updated_at=datetime('now'),mail_stage=NULL WHERE number=? AND (mail_state IS NULL OR mail_state='failed')").bind(mail.id,number).run();
  if(!(result.meta?.changes===1||result.changes===1))return "already_claimed";
  const send=await sendTestMessage(connect,env.WEBDE_APP_PASSWORD,mail.message);
  await env.BOOKINGS.prepare("UPDATE test_manual_invoices SET mail_state=?,mail_stage=?,mail_updated_at=datetime('now') WHERE number=? AND mail_id=?").bind(send.state,send.stage||null,number,mail.id).run();
  return send.state;
}
function manualInvoiceForm(r){
  return '<details><summary>Test-Rechnung erstellen</summary><form method="post" action="'+manualInvoicePath+'/erstellen"><input type="hidden" name="entryId" value="'+r.id+'"><p class="notice">Nur erfundene Kundendaten verwenden. Die Test-E-Mail geht ausschließlich an Johanna.</p><label>Vorname<input name="firstName" required maxlength="45"></label><label>Nachname<input name="lastName" required maxlength="50"></label><label>Test-E-Mail-Adresse<input type="email" name="email" required maxlength="120" placeholder="kunde@example.invalid"></label><label>Straße und Hausnummer<input name="street" required maxlength="100"></label><label>Postleitzahl<input name="postalCode" required maxlength="20"></label><label>Ort<input name="city" required maxlength="70"></label><label>Land<input name="country" value="Deutschland" required maxlength="55"></label><label>Leistung<input name="service" value="'+adminEsc(r.description.slice(0,40))+'" maxlength="40" required></label><label style="display:block"><input style="width:auto" type="checkbox" name="confirmed" value="yes" required> Zahlungseingang (Test) bestätigt.</label><label style="display:block"><input style="width:auto" type="checkbox" name="send" value="yes" checked> Test-E-Mail mit Rechnung an mich senden.</label><button>Test-Rechnung erstellen</button></form></details>';
}
function manualInvoiceLink(i,reversed=false){
  const n=i.number;
  return '<p><a style="color:#edcc86" href="'+manualInvoicePath+'/'+n+'.pdf">Test-Rechnung M-'+n+' herunterladen</a></p>'+(reversed?'<p class="error">Buchung storniert; Rechnung bleibt archiviert. Kein erneuter Versand.</p>':i.mail_state==="sent"?'<p class="paid">Test-E-Mail von WEB.DE angenommen.</p>':i.mail_state==="sending"||i.mail_state==="unknown"?'<p class="notice">Versandstatus unklar. Bitte Postfach prüfen.</p>':(i.mail_state==="failed"?'<p class="error">Test-E-Mail fehlgeschlagen.</p>':'')+'<form method="post" action="'+manualInvoicePath+'/testmail"><input type="hidden" name="number" value="'+n+'"><button class="secondary">Test-E-Mail an mich senden</button></form>');
}
async function manualInvoiceRoute(req,env,url){
  const head='<p><a style="color:#edcc86" href="'+ledgerPath+'">Zurück zur Test-Buchhaltung</a></p><h1>Manuelle Test-Rechnungen</h1><p class="notice">Nur Testdokumente. Separate Testnummern M-1, M-2 usw. Keine echte Rechnung oder Zahlung.</p>';
  const page=(body,status=200)=>adminResponse(adminLayout("Manuelle Test-Rechnungen",head+body),status);
  const fail=(msg,status=400)=>page('<p class="error">'+adminEsc(msg)+'</p>',status);
  if(!await ledgerReady(env))return fail("Die Test-Buchhaltung ist noch nicht eingerichtet.",503);
  try{
    if(req.method==="POST"&&url.pathname===manualInvoicePath+"/erstellen"){
      const raw=await req.text();if(raw.length>4096)return fail("Ungültige Anfrage.");
      const f=new URLSearchParams(raw),id=f.get("entryId");if(!ledgerIdOK(id)||f.get("confirmed")!=="yes")return fail("Bitte bestätige den Test-Zahlungseingang.");
      const entry=await env.BOOKINGS.prepare("SELECT id,entry_date,kind,amount_cents,payment_method FROM test_ledger_entries WHERE id=? AND kind='income' AND reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM test_ledger_entries s WHERE s.reversal_of=?)").bind(id,id).first();
      if(!entry)return fail("Keine aktive manuelle Einnahme gefunden.",404);
      await env.BOOKINGS.prepare(manualRefundSchema).run();
      if(await env.BOOKINGS.prepare("SELECT number FROM test_manual_refunds WHERE entry_id=?").bind(id).first())return fail("Rückerstattung bereits erfasst. Kein neuer Originalbeleg möglich.");
      const issuer=String(env.RECEIPT_ISSUER_ADDRESS||"").split("|").map(v=>v.trim());
      if(issuer.length!==2||issuer.some(v=>!v||v.length>42||/[\x00-\x1f\x7f]/.test(v)))return fail("Die Geschäftsanschrift fehlt.",503);
      let first,last,email,street,postal,city,country,service;
      try{
        first=ledgerField(f,"firstName",45,true);last=ledgerField(f,"lastName",50,true);email=ledgerField(f,"email",120,true);
        street=ledgerField(f,"street",100,true);postal=ledgerField(f,"postalCode",20,true);city=ledgerField(f,"city",70,true);country=ledgerField(f,"country",55,true);service=ledgerField(f,"service",40,true);
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("Ungültige Test-E-Mail-Adresse.");
      }catch(e){return fail(e.message);}
      await env.BOOKINGS.prepare(manualInvoiceSchema).run();
      let number;
      for(let attempt=0;attempt<8;attempt++){
        const existing=await env.BOOKINGS.prepare("SELECT number FROM test_manual_invoices WHERE entry_id=?").bind(id).first();if(existing){number=existing.number;break;}
        const n=(await env.BOOKINGS.prepare("SELECT COALESCE(MAX(number),0)+1 AS n FROM test_manual_invoices").first()).n;
        const row={manual:true,number:n,customer_name:first+" "+last,issuer_address:issuer,billing:{street,postal_code:postal,city,country},offer_name:service,amount_cents:entry.amount_cents,payment_method:ledgerMethods[entry.payment_method],paid_at:entry.entry_date+"T12:00:00Z",issued_at:new Date().toISOString()};
        const bytes=receiptPDF(row);let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const result=await env.BOOKINGS.prepare("INSERT INTO test_manual_invoices(number,entry_id,customer_name,customer_email,first_name,street,postal_code,city,country,service_name,amount_cents,payment_method,paid_at,issued_at,pdf_base64) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM test_ledger_entries s WHERE s.reversal_of=?) AND NOT EXISTS(SELECT 1 FROM test_manual_refunds WHERE entry_id=?) ON CONFLICT DO NOTHING").bind(n,id,row.customer_name,email,first,street,postal,city,country,service,row.amount_cents,row.payment_method,row.paid_at,row.issued_at,btoa(binary),id,id).run();
        if(result.meta?.changes===1||result.changes===1){number=n;break;}
      }
      if(!number)return fail("Test-Rechnung konnte noch nicht erstellt werden. Bitte erneut versuchen.",409);
      if(f.get("send")==="yes")await sendManualInvoice(env,number).catch(()=>{});
      return adminRedirect(manualInvoicePath);
    }
    if(!await manualInvoicesReady(env))return page("<p>Noch keine manuellen Test-Rechnungen vorhanden.</p>");
    if(req.method==="POST"&&url.pathname===manualInvoicePath+"/testmail"){
      const raw=await req.text();if(raw.length>1024)return fail("Ungültige Anfrage.");
      const n=new URLSearchParams(raw).get("number");if(!n||!/^\d{1,15}$/.test(n))return fail("Ungültige Nummer.");
      const result=await sendManualInvoice(env,Number(n));if(result==="not_configured")return fail("WEB.DE-App-Passwort fehlt.",503);
      if(result==="not_found")return fail("Keine aktive Test-Rechnung gefunden.",404);
      return adminRedirect(manualInvoicePath);
    }
    if(req.method==="GET"&&url.pathname===manualInvoicePath){
      const rows=(await env.BOOKINGS.prepare("SELECT i.number,i.customer_name,i.service_name,i.amount_cents,i.issued_at,i.mail_state,EXISTS(SELECT 1 FROM test_ledger_entries e WHERE e.reversal_of=i.entry_id) AS reversed FROM test_manual_invoices i ORDER BY i.number DESC").all()).results||[];
      return page(rows.map(i=>'<div class="order"><strong>Test-Rechnung M-'+i.number+'</strong><p>'+adminEsc(i.customer_name)+' · '+adminEsc(i.service_name)+' · '+adminEsc(financeEuro(i.amount_cents))+'</p>'+manualInvoiceLink(i,!!i.reversed)+'</div>').join("")||"<p>Noch keine manuellen Test-Rechnungen vorhanden.</p>");
    }
    const m=url.pathname.match(/\/rechnungen\/(\d{1,15})\.pdf$/);
    if(req.method==="GET"&&m){const row=await env.BOOKINGS.prepare("SELECT pdf_base64 FROM test_manual_invoices WHERE number=?").bind(Number(m[1])).first();if(row)return new Response(Uint8Array.from(atob(row.pdf_base64),c=>c.charCodeAt(0)),{headers:{...adminHeaders,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="ReSoul_TEST_Rechnung_M-'+m[1]+'.pdf"'}});}
    return fail("Nicht gefunden.",404);
  }catch{return fail("Die Test-Rechnungen sind vorübergehend nicht verfügbar.",503);}
}

/* Store-only ZIP; each authorized document is loaded individually.
   No credentials, full birth data or database dump enter the archive. */
const zipCrcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function zipCRC(bytes){let crc=0xffffffff;for(const b of bytes)crc=zipCrcTable[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
const zipEncoder=new TextEncoder();
function zipRecord(size,fill){const a=new Uint8Array(size);fill(new DataView(a.buffer));return a;}
function zipJoin(parts){const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){a.set(p,offset);offset+=p.length;}return a;}
function zipStream(items){
  let index=0,offset=0;const central=[];
  // Fixed safe DOS timestamp; document dates are in the manifest.
  const dosDate=(1<<5)|1;
  return new ReadableStream({async pull(controller){
    try{
      if(index<items.length){
        const item=items[index++],name=zipEncoder.encode(item.path),bytes=await item.read(),crc=zipCRC(bytes);
        const local=zipRecord(30,v=>{v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,dosDate,true);v.setUint32(14,crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,bytes.length,true);v.setUint16(26,name.length,true);});
        const entry=zipRecord(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint16(14,dosDate,true);v.setUint32(16,crc,true);v.setUint32(20,bytes.length,true);v.setUint32(24,bytes.length,true);v.setUint16(28,name.length,true);v.setUint32(42,offset,true);});
        central.push(zipJoin([entry,name]));offset+=local.length+name.length+bytes.length;
        controller.enqueue(zipJoin([local,name]));controller.enqueue(bytes);
        return;
      }
      const directory=zipJoin(central);
      const end=zipRecord(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length,true);v.setUint16(10,central.length,true);v.setUint32(12,directory.length,true);v.setUint32(16,offset,true);});
      controller.enqueue(directory);controller.enqueue(end);controller.close();
    }catch(e){controller.error(e);}
  }});
}
const zipCSVCell=v=>{let s=String(v??"");if(/^[\s\uFEFF]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
const zipCSV=lines=>"\uFEFF"+lines.map(r=>r.map(zipCSVCell).join(";")).join("\r\n")+"\r\n";
const zipExt=type=>({"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"}[type]);
async function ledgerArchive(env,data,month,year){
  const period=year||month,[y,m]=period.split("-").map(Number);
  const start=month?month+"-01":year+"-01-01",end=month?new Date(Date.UTC(y,m,1)).toISOString().slice(0,10):String(y+1)+"-01-01";
  const padStart=new Date(Date.parse(start+"T00:00:00Z")-86400000).toISOString().slice(0,10);
  const padEnd=new Date(Date.parse(end+"T00:00:00Z")+86400000).toISOString().slice(0,10);
  const fits=v=>financeMonth(v).startsWith(period);
  const point=v=>typeof v==="string"&&v>=start&&v<end;
  const docs=[];
  const add=(path,r,kind,ref,name,date,added,hash,query,id)=>{
    if(!/^[A-Za-z0-9_./-]+$/.test(path)||path.includes("..")||!Number.isSafeInteger(r.size)||r.size<1||r.size>2000000)throw Error("Invalid archive metadata");
    docs.push({path,kind,ref,name,date,added,hash,size:r.size,query,id});
  };
  const stripe=(await env.BOOKINGS.prepare("SELECT r.number,r.booking_id,r.paid_at,r.issued_at,length(r.pdf_base64) AS size FROM test_receipts r JOIN bookings b ON b.id=r.booking_id WHERE substr(b.stripe_session_id,1,8)='cs_test_' AND ((r.paid_at>=? AND r.paid_at<?) OR (r.issued_at>=? AND r.issued_at<?)) ORDER BY r.number").bind(padStart,padEnd,padStart,padEnd).all()).results||[];
  for(const r of stripe.filter(r=>fits(r.paid_at)||fits(r.issued_at)))add("Belege/Einnahmen/TEST_Beleg_"+r.number+".pdf",r,"Stripe-Test-Beleg",r.booking_id,"Test-Beleg "+r.number,r.paid_at,r.issued_at,null,"SELECT pdf_base64 AS content FROM test_receipts WHERE number=?",r.number);
  if(await manualInvoicesReady(env)){
    const rows=(await env.BOOKINGS.prepare("SELECT number,entry_id,paid_at,issued_at,length(pdf_base64) AS size FROM test_manual_invoices WHERE (paid_at>=? AND paid_at<?) OR (issued_at>=? AND issued_at<?) ORDER BY number").bind(padStart,padEnd,padStart,padEnd).all()).results||[];
    for(const r of rows.filter(r=>fits(r.paid_at)||fits(r.issued_at)))add("Belege/Einnahmen/TEST_Beleg_M-"+r.number+".pdf",r,"Manuelle Test-Rechnung",r.entry_id,"Test-Rechnung M-"+r.number,r.paid_at,r.issued_at,null,"SELECT pdf_base64 AS content FROM test_manual_invoices WHERE number=?",r.number);
  }
  if(await refundReady(env)){
    const refunds=(await env.BOOKINGS.prepare("SELECT number,booking_id,posted_at,issued_at,length(pdf_base64) AS size FROM test_stripe_refunds WHERE pdf_base64 IS NOT NULL AND ((posted_at>=? AND posted_at<?) OR (issued_at>=? AND issued_at<?)) ORDER BY number").bind(padStart,padEnd,padStart,padEnd).all()).results||[];
    for(const r of refunds.filter(r=>fits(r.posted_at)||fits(r.issued_at)))add("Belege/Einnahmen/TEST_Korrektur_R-"+r.number+".pdf",r,"Test-Korrekturbeleg",r.booking_id,"Test-Korrektur R-"+r.number,r.posted_at,r.issued_at,null,"SELECT pdf_base64 AS content FROM test_stripe_refunds WHERE number=?",r.number);
  }
  if(await manualRefundReady(env)){
    const rows=(await env.BOOKINGS.prepare("SELECT number,entry_id,refund_date,created_at,length(pdf_base64) AS size FROM test_manual_refunds WHERE pdf_base64 IS NOT NULL AND ((refund_date>=? AND refund_date<?) OR (created_at>=? AND created_at<?)) ORDER BY number").bind(start,end,padStart,padEnd).all()).results||[];
    for(const r of rows.filter(r=>point(r.refund_date)||fits(r.created_at)))add("Belege/Einnahmen/TEST_Korrektur_MR-"+r.number+".pdf",r,"Manueller Test-Korrekturbeleg",r.entry_id,"Test-Korrektur MR-"+r.number,r.refund_date,r.created_at,null,"SELECT pdf_base64 AS content FROM test_manual_refunds WHERE number=?",r.number);
  }
  const originals=(await env.BOOKINGS.prepare("SELECT id,kind,entry_date,created_at,attachment_name,attachment_type,attachment_sha256,length(attachment_base64) AS size FROM test_ledger_entries WHERE attachment_base64 IS NOT NULL AND ((entry_date>=? AND entry_date<?) OR (created_at>=? AND created_at<?)) ORDER BY id").bind(start,end,padStart,padEnd).all()).results||[];
  for(const r of originals.filter(r=>point(r.entry_date)||fits(r.created_at))){
    const ext=zipExt(r.attachment_type);if(!ext||!ledgerIdOK(r.id))throw Error("Invalid archive attachment");
    add("Belege/"+(r.kind==="income"?"Einnahmen":"Ausgaben")+"/Original_"+r.id+"."+ext,r,"Ursprünglicher Dateibeleg",r.id,r.attachment_name,r.entry_date,r.created_at,r.attachment_sha256,"SELECT attachment_base64 AS content FROM test_ledger_entries WHERE id=?",r.id);
  }
  if(await ledgerAttachmentsReady(env)){
    const extras=(await env.BOOKINGS.prepare("SELECT a.id,a.entry_id,e.kind,e.entry_date,a.created_at,a.attachment_name,a.attachment_type,a.attachment_sha256,length(a.attachment_base64) AS size FROM test_ledger_attachments a JOIN test_ledger_entries e ON e.id=a.entry_id WHERE (e.entry_date>=? AND e.entry_date<?) OR (a.created_at>=? AND a.created_at<?) ORDER BY a.id").bind(start,end,padStart,padEnd).all()).results||[];
    for(const r of extras.filter(r=>point(r.entry_date)||fits(r.created_at))){
      const ext=zipExt(r.attachment_type);if(!ext||!ledgerIdOK(r.id)||!ledgerIdOK(r.entry_id))throw Error("Invalid archive attachment");
      add("Belege/"+(r.kind==="income"?"Einnahmen":"Ausgaben")+"/Nachtrag_"+r.entry_id+"_"+r.id+"."+ext,r,"Nachgereichter Dateibeleg",r.entry_id,r.attachment_name,r.entry_date,r.created_at,r.attachment_sha256,"SELECT attachment_base64 AS content FROM test_ledger_attachments WHERE id=?",r.id);
    }
  }
  // Reject over-limit requests before returning a ZIP; never silently truncate.
  if(docs.length>300||docs.reduce((n,d)=>n+d.size,0)>200000000)return adminResponse(adminLayout("Test-Datensicherung",'<p><a style="color:#edcc86" href="'+ledgerPath+'">Zurück zur Buchhaltung</a></p><h1>Archiv zu groß</h1><p>Dieser Zeitraum überschreitet die Testgrenze von 300 Dateien oder 200 MB Base64-Daten. Bitte exportiere kleinere Zeiträume einzeln. Es wurden keine Dateien weggelassen oder gespeichert.</p>'),413);
  const manifest=[["Archivpfad","Dokumentart","Buchungs-ID","Originalname / Nummer","Zahlungsdatum bzw. Buchungsdatum","Erstellt / nachgereicht (UTC)","SHA-256","Dateigröße (Bytes)"]];
  const items=[];
  const staticFile=(path,content)=>items.push({path,read:async()=>zipEncoder.encode(content)});
  staticFile("Belege/Nachweise/HINWEISE.txt",["ReSoul TEST-DATENSICHERUNG – "+period,"Erstellt am "+new Date().toISOString(),"Nur erfundene Testdaten, keine echte Buchhaltung oder Steuererklärung.","","Buchhaltung.csv: manuelle Buchungen und Stripe-Zahlungen im gewählten Zahlungszeitraum.","Belege/Nachweise/Stripe_Abgleich.csv: Stripe-Abgleich einschließlich Prüfhinweisen auf Erstattungen/Streitfälle.","Belege/Nachweise/Dokumentindex.csv: alle enthaltenen Dateien mit Buchungs-ID und SHA-256-Prüfsumme.","Dokumente werden aufgenommen, wenn ihr Zahlungs-/Buchungsdatum oder Erstellungs-/Nachtragsdatum im Zeitraum liegt. Über Jahresgrenzen können Dateien in mehreren Archiven erscheinen.","Stornierte Originale werden nicht gelöscht. Fehlende Dateibelege bleiben in der CSV erkennbar.","Bestätigte Stripe-Erstattungen und ihre Gebührenänderungen werden nach Stripe-Saldobuchungsdatum erfasst; manuelle Rückerstattungen nach eingegebenem Rückzahlungsdatum. Streitfälle, Auszahlungen und steuerliche Zuordnung sind noch nicht vollständig abgerechnet.","Diese ZIP ist ein manueller Beleg- und Datenexport, keine vollständige Systemwiederherstellung, kein GoBD-Nachweis und keine automatische Langzeitarchivierung.","Das Archiv kann personenbezogene Daten enthalten. Lokal geschützt aufbewahren. Zugangsdaten und Geburtsdatenfelder werden nicht exportiert; hochgeladene Dateien können weitere Angaben enthalten.","Bei abgebrochenem Download erneut laden und ZIP öffnen. Prüfsummen in Belege/Nachweise/Dokumentindex.csv können zur Integritätsprüfung verwendet werden."].join("\r\n"));
  staticFile("Buchhaltung.csv",ledgerCSV(data));
  staticFile("Belege/Nachweise/Stripe_Abgleich.csv",financeCSV(data.stripeRows));
  for(const d of docs)items.push({path:d.path,read:async()=>{
    const row=await env.BOOKINGS.prepare(d.query).bind(d.id).first();
    if(!row?.content||row.content.length!==d.size)throw Error("Document unavailable");
    const bytes=Uint8Array.from(atob(row.content),c=>c.charCodeAt(0));
    const hash=adminHex(await crypto.subtle.digest("SHA-256",bytes));
    if(d.hash&&d.hash!==hash)throw Error("Document integrity mismatch");
    manifest.push([d.path,d.kind,d.ref,d.name,d.date,d.added,hash,bytes.length]);
    return bytes;
  }});
  items.push({path:"Belege/Nachweise/Dokumentindex.csv",read:async()=>zipEncoder.encode(zipCSV(manifest))});
  return new Response(zipStream(items),{headers:{...adminHeaders,"Content-Type":"application/zip","Content-Disposition":'attachment; filename="ReSoul_TEST_Archiv_'+period+'.zip"'}});
}

const taxProfilePath="/verwaltung/steuerprofil";
async function taxProfileRoute(req,env,url){
  const title='<p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Steuerliche Einrichtung</h1><p class="notice">Launch-Vorschau. Keine echten Rechnungen, keine Zahlungen, kein Versand. Die bisherigen Test-Belege bleiben unverändert.</p>';
  const page=(body,status=200)=>adminResponse(adminLayout("Steuerliche Einrichtung",title+body),status);
  if(env.TEST_MODE!=="true")return page("Nur im Testbereich.",404);
  try{
    if(req.method==="POST"&&url.pathname===taxProfilePath+"/muster"){
      const raw=await req.text();if(raw.length>1024)return page("Ungültige Anfrage.",400);
      const f=new URLSearchParams(raw),id=f.get("id"),source=f.get("source");
      if(!ledgerIdOK(id)||!["website","manual"].includes(source))return page("Ungültige Anfrage.",400);
      if(!issuerAddress(env))return page('<p class="error">Geschäftsanschrift fehlt. Bitte Cloudflare-Konfiguration prüfen.</p>',503);
      const number=await makeLaunchPreview(env,id,source);
      return adminRedirect(taxProfilePath+"?neu="+number);
    }
    const ready=!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_launch_invoice_previews'").first();
    const pdf=url.pathname.match(/^\/verwaltung\/steuerprofil\/muster\/(\d{1,15})\.pdf$/);
    if(req.method==="GET"&&pdf&&ready){
      const r=await env.BOOKINGS.prepare("SELECT pdf_base64 FROM test_launch_invoice_previews WHERE number=?").bind(Number(pdf[1])).first();
      if(r)return new Response(Uint8Array.from(atob(r.pdf_base64),c=>c.charCodeAt(0)),{headers:{...adminHeaders,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="ReSoul_MUSTER_Beleg_'+pdf[1]+'.pdf"'}});
    }
    if(req.method!=="GET"||url.pathname!==taxProfilePath)return page("Nicht gefunden.",404);
    const rows=ready?(await env.BOOKINGS.prepare("SELECT number,source,created_at FROM test_launch_invoice_previews ORDER BY number DESC LIMIT 50").all()).results||[]:[];
    const next=ready?(await env.BOOKINGS.prepare("SELECT COALESCE(MAX(number),6)+1 AS n FROM test_launch_invoice_previews").first()).n:7;
    const issuer=issuerAddress(env);
    const form=(source,label)=>'<form method="post" action="'+taxProfilePath+'/muster"><input type="hidden" name="id" value="'+crypto.randomUUID()+'"><input type="hidden" name="source" value="'+source+'"><button>'+label+'</button></form>';
    return page('<div class="order"><h2>Dein Steuerprofil</h2><p>Kleinunternehmerregelung nach § 19 UStG</p><p>'+adminEsc(launchTaxNotice)+'</p><p>'+ (issuer?'<span class="paid">Geschäftsanschrift hinterlegt</span>':'<span class="error">Geschäftsanschrift fehlt</span>')+'</p><p class="muted">Steuernummer: TEST-Platzhalter. Deine echte steuerliche Identifikationsnummer wird erst im geschützten Live-Worker eingerichtet.</p></div><div class="order"><h2>Einheitliche Belegnummern testen</h2><p>Nächste Musternummer: <strong>'+next+'</strong></p><p class="muted">Beide Musterarten verwenden dieselbe Nummernfolge ab 7. Die Musterserie ist getrennt von bereits ausgestellten Testbelegen und dem späteren echten Archiv.</p>'+form("website","Website-Musterbeleg erstellen")+form("manual","Manuellen Musterbeleg erstellen")+'</div><h2>Erstellte Muster</h2>'+(rows.map(r=>'<div class="order"><strong>Muster-Beleg '+r.number+'</strong><p>'+ (r.source==="website"?"Website-Buchung":"Manuelle Buchung")+'</p><p><a style="color:#edcc86" href="'+taxProfilePath+'/muster/'+r.number+'.pdf">PDF herunterladen</a></p></div>').join("")||'<p class="muted">Noch keine Muster erstellt.</p>')+'<p class="notice">Vor der Freigabe: echte Steuerdaten, produktive Nummernfolge in einer getrennten Datenbank, Rückerstattungen, rechtliche Angaben und Buchhaltungsarchiv prüfen. Live-Ausstellung noch nicht angeschlossen.</p>');
  }catch{return page("Die steuerliche Vorschau ist vorübergehend nicht verfügbar.",503);}
}

/* Confirmed Stripe test refunds: read-only Stripe API, separate journal and corrections. */
const refundPath=financePath+"/erstattungen";
const refundSchema="CREATE TABLE IF NOT EXISTS test_stripe_refunds (\n number INTEGER PRIMARY KEY,\n refund_id TEXT NOT NULL UNIQUE,\n booking_id TEXT NOT NULL REFERENCES bookings(id),\n charge_id TEXT NOT NULL,\n transaction_id TEXT NOT NULL UNIQUE,\n amount_cents INTEGER NOT NULL CHECK(amount_cents>0),\n fee_cents INTEGER NOT NULL,\n posted_at TEXT NOT NULL,\n refund_created_at TEXT NOT NULL,\n synced_at TEXT NOT NULL,\n original_number INTEGER REFERENCES test_receipts(number),\n issued_at TEXT,\n pdf_base64 TEXT\n)";
const refundReady=async env=>env.TEST_MODE==="true"&&!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='test_stripe_refunds'").first();
const stripeEpoch=v=>Number.isSafeInteger(v)&&v>0&&v<4102444800?new Date(v*1000).toISOString():null;
async function saveRefund(env,r,b){
  const t=r.balance_transaction,posted=stripeEpoch(t?.created),created=stripeEpoch(r.created);
  if(r.object!=="refund"||!/^re_[A-Za-z0-9_]+$/.test(r.id||"")||r.charge!==b.charge_id||r.status!=="succeeded"||r.currency!=="eur"||!Number.isSafeInteger(r.amount)||r.amount<=0||r.amount>b.amount_cents||!created)return false;
  if(t?.object!=="balance_transaction"||!/^txn_[A-Za-z0-9_]+$/.test(t.id||"")||t.source!==r.id||!["refund","payment_refund"].includes(t.type)||t.currency!=="eur"||t.amount!==-r.amount||!Number.isSafeInteger(t.fee)||!Number.isSafeInteger(t.net)||t.net!==t.amount-t.fee||!posted)return false;
  const db=env.BOOKINGS;
  const previous=await db.prepare("SELECT * FROM test_stripe_refunds WHERE refund_id=?").bind(r.id).first();
  if(previous&&(previous.booking_id!==b.id||previous.charge_id!==b.charge_id||previous.transaction_id!==t.id||previous.amount_cents!==r.amount||previous.fee_cents!==t.fee||previous.posted_at!==posted))return false;
  if(!previous){
    // Guard partial refunds in aggregate; never book more than the verified original charge.
    await db.prepare("INSERT INTO test_stripe_refunds(refund_id,booking_id,charge_id,transaction_id,amount_cents,fee_cents,posted_at,refund_created_at,synced_at) SELECT ?,?,?,?,?,?,?,?,datetime('now') WHERE (SELECT COALESCE(SUM(amount_cents),0) FROM test_stripe_refunds WHERE booking_id=?)+?<=? ON CONFLICT(refund_id) DO NOTHING").bind(r.id,b.id,b.charge_id,t.id,r.amount,t.fee,posted,created,b.id,r.amount,b.amount_cents).run();
  }
  const stored=await db.prepare("SELECT number,booking_id,transaction_id,amount_cents,fee_cents,posted_at,pdf_base64 FROM test_stripe_refunds WHERE refund_id=?").bind(r.id).first();
  if(!stored||stored.booking_id!==b.id||stored.transaction_id!==t.id||stored.amount_cents!==r.amount||stored.fee_cents!==t.fee||stored.posted_at!==posted)return false;
  if(!stored.pdf_base64){
    const original=await db.prepare("SELECT r.number,r.customer_name,r.offer_name,b.offer,a.street,a.postal_code,a.city,a.country FROM test_receipts r JOIN bookings b ON b.id=r.booking_id LEFT JOIN booking_billing a ON a.booking_id=b.id WHERE r.booking_id=?").bind(b.id).first();
    const issuer=issuerAddress(env);
    if(original&&issuer&&Object.hasOwn(OFFERS,original.offer)){
      const issued=new Date().toISOString();
      const pdf=receiptPDF({refund:true,number:stored.number,original_number:original.number,customer_name:original.customer_name,issuer_address:issuer,billing:original.street?original:null,offer:original.offer,offer_name:original.offer_name,amount_cents:r.amount,paid_at:posted,issued_at:issued});
      let raw="";for(let i=0;i<pdf.length;i+=8192)raw+=String.fromCharCode(...pdf.subarray(i,i+8192));
      await db.prepare("UPDATE test_stripe_refunds SET original_number=?,issued_at=?,pdf_base64=? WHERE refund_id=? AND pdf_base64 IS NULL").bind(original.number,issued,btoa(raw),r.id).run();
    }
  }
  return true;
}
async function refundSync(env){
  if(!financeKeyOK(env)||!await financeReady(env))throw Error("Test configuration missing");
  const db=env.BOOKINGS;
  await db.prepare(refundSchema).run();
  const charges=(await db.prepare("SELECT b.id,f.charge_id,f.amount_cents FROM bookings b JOIN test_finance_transactions f ON f.booking_id=b.id WHERE b.status='paid' AND substr(b.stripe_session_id,1,8)='cs_test_'").all()).results||[];
  const byCharge=new Map(charges.map(b=>[b.charge_id,b]));
  const refunds=[];let cursor="";
  for(let page=0;page<3;page++){
    const list=await stripe(env,"refunds?limit=100&expand%5B%5D=data.balance_transaction"+(cursor?"&starting_after="+encodeURIComponent(cursor):""));
    if(list.object!=="list"||!Array.isArray(list.data)||typeof list.has_more!=="boolean")throw Error("Unverified refund response");
    refunds.push(...list.data);
    if(!list.has_more){cursor="";break;}
    cursor=list.data.at(-1)?.id;if(!cursor||!/^re_[A-Za-z0-9_]+$/.test(cursor))throw Error("Invalid refund pagination");
  }
  if(cursor)throw Error("Too many refunds for this test sync");
  let ok=0,open=0,other=0;
  for(const r of refunds){
    const b=byCharge.get(r.charge);if(!b){other++;continue;}
    try{if(await saveRefund(env,r,b))ok++;else open++;}catch{open++;}
  }
  return {ok,open,other};
}
async function refundPeriod(env,period,start,end){
  if(!await refundReady(env))return {rows:[],totals:new Map()};
  const from=new Date(Date.parse(start+"T00:00:00Z")-86400000).toISOString().slice(0,10),to=new Date(Date.parse(end+"T00:00:00Z")+86400000).toISOString().slice(0,10);
  const rows=(await env.BOOKINGS.prepare("SELECT r.number,r.refund_id,r.booking_id,r.amount_cents,r.fee_cents,r.posted_at,r.synced_at,r.original_number,r.issued_at,b.name,b.offer,r.pdf_base64 IS NOT NULL AS has_pdf FROM test_stripe_refunds r JOIN bookings b ON b.id=r.booking_id WHERE r.posted_at>=? AND r.posted_at<? ORDER BY r.posted_at DESC").bind(from,to).all()).results||[];
  const totals=new Map(((await env.BOOKINGS.prepare("SELECT booking_id,SUM(amount_cents) AS amount FROM test_stripe_refunds GROUP BY booking_id").all()).results||[]).map(r=>[r.booking_id,r.amount]));
  return {rows:rows.filter(r=>financeMonth(r.posted_at).startsWith(period)),totals};
}
async function refundRoute(req,env,url){
  const head='<p><a style="color:#edcc86" href="'+ledgerPath+'">Zurück zur Test-Buchhaltung</a></p><h1>Test-Rückerstattungen</h1><p class="notice">Nur bereits in Stripe ausgeführte Testerstattungen werden gelesen. Hier wird keine Rückzahlung ausgelöst.</p>';
  const page=(body,status=200)=>adminResponse(adminLayout("Test-Rückerstattungen",head+body),status);
  try{
    if(req.method==="POST"&&url.pathname===refundPath+"/abgleich"){
      if(!financeKeyOK(env)||!await financeReady(env))return page("Stripe-Testzugang oder Finanzbereich ist noch nicht eingerichtet.",503);
      const sync=await refundSync(env);
      return adminRedirect(refundPath+"?ok="+sync.ok+"&offen="+sync.open+"&andere="+sync.other);
    }
    const ready=await refundReady(env),pdf=url.pathname.match(/^\/verwaltung\/finanzen\/erstattungen\/(\d{1,15})\.pdf$/);
    if(req.method==="GET"&&pdf&&ready){const r=await env.BOOKINGS.prepare("SELECT pdf_base64 FROM test_stripe_refunds WHERE number=?").bind(Number(pdf[1])).first();if(r?.pdf_base64)return new Response(Uint8Array.from(atob(r.pdf_base64),c=>c.charCodeAt(0)),{headers:{...adminHeaders,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="ReSoul_TEST_Korrektur_R-'+pdf[1]+'.pdf"'}});}
    if(req.method!=="GET"||url.pathname!==refundPath)return page("Nicht gefunden.",404);
    const rows=ready?(await env.BOOKINGS.prepare("SELECT r.number,r.amount_cents,r.fee_cents,r.posted_at,r.original_number,r.pdf_base64 IS NOT NULL AS has_pdf,b.name,b.offer FROM test_stripe_refunds r JOIN bookings b ON b.id=r.booking_id ORDER BY r.posted_at DESC LIMIT 300").all()).results||[]:[];
    const ok=url.searchParams.get("ok"),open=url.searchParams.get("offen"),other=url.searchParams.get("andere"),valid=[ok,open,other].every(v=>typeof v==="string"&&/^\d{1,4}$/.test(v));
    return page((valid?'<p class="notice">'+ok+' bestätigte Erstattungen erfasst oder bereits vorhanden. '+open+' noch nicht eindeutig abgleichbar. '+other+' nicht zugeordnet (andere oder noch nicht synchronisierte Testzahlungen).</p>':'')+'<p class="muted">Zuerst die ursprünglichen Testzahlungen unter Finanzen mit Stripe abgleichen.</p><form method="post" action="'+refundPath+'/abgleich"><button>Stripe-Erstattungen abgleichen</button></form><h2 style="margin-top:24px">Erstattungen</h2>'+(rows.map(r=>'<div class="order"><strong>'+adminEsc(r.name)+'</strong><p>'+adminEsc(OFFERS[r.offer]?.name||r.offer)+' · '+adminEsc(financeEuro(r.amount_cents))+'</p><p class="label">Stripe-Saldobuchung: '+adminEsc(adminDisplayDate(r.posted_at))+' · Gebührenänderung: '+adminEsc(financeEuro(r.fee_cents))+'</p>'+(r.has_pdf?'<p><a style="color:#edcc86" href="'+refundPath+'/'+r.number+'.pdf">Korrekturbeleg R-'+r.number+' herunterladen</a></p>':'<p class="notice">Ursprünglicher Test-Beleg oder Geschäftsanschrift fehlt; Korrekturbeleg noch nicht erstellt.</p>')+'</div>').join("")||'<p class="muted">Noch keine abgeglichenen Stripe-Testerstattungen vorhanden.</p>'));
  }catch{return page('<p class="error">Erstattungen konnten nicht vollständig geprüft werden. Bitte versuche den Abgleich erneut oder prüfe Stripe.</p>',503);}
}

async function isolatedLiveDB(env){
 if(env.TEST_MODE!=="false"||!env.BOOKINGS)return false;
 try{
  const marker=await env.BOOKINGS.prepare("SELECT mode FROM resoul_environment WHERE id=1").first();
  return marker?.mode==="live"&&!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'test_*' LIMIT 1").first();
 }catch{return false;}
}
// Owner-requested read-only verification against the live Stripe API.
async function checkLiveStripePrices(env){
 if(env.TEST_MODE!=="false"||!await isolatedLiveDB(env))throw Error("Live isolation required");
 const rawKey=typeof env.STRIPE_SECRET_KEY==="string"?env.STRIPE_SECRET_KEY:"";
 const key=rawKey.trim();
 const configured=/^(sk|rk)_live_[A-Za-z0-9_]+$/.test(key);
 const keyError=!key?"Schlüssel fehlt zur Laufzeit (RS-S1)":"Schlüsselformat nicht erkannt (RS-S2)";
 return Promise.all(Object.values(OFFERS).map(async offer=>{
  if(!configured)return {name:offer.name,ok:false,status:keyError};
  const id=env[offer.price];
  if(typeof id!=="string"||!/^price_[A-Za-z0-9_]+$/.test(id))return {name:offer.name,ok:false,status:"Preis-ID fehlt oder ist ungültig"};
  try{
   const price=await stripe({...env,STRIPE_SECRET_KEY:key},"prices/"+encodeURIComponent(id));
   const ok=price.id===id&&price.livemode===true&&price.active===true&&price.type==="one_time"&&price.currency==="eur"&&price.unit_amount===offer.amount;
   return {name:offer.name,ok,status:ok?"Live-Preis bestätigt":"Preis, Währung, Zahlungsart oder Live-Modus stimmt nicht"};
  }catch(e){const status=e?.stripeStatus;return {name:offer.name,ok:false,status:status===401?"Stripe lehnt den Schlüssel ab (RS-S3)":status===403?"Stripe-Leserecht fehlt (RS-S4)":status===404?"Live-Preis-ID nicht gefunden (RS-S5)":"Stripe-Abfrage fehlgeschlagen (RS-S6)"};}
 }));
}
// Owner-only SMTP diagnostics: no Stripe call, booking, real receipt or customer address.
async function sendOwnerLiveMailProbe(env,selectedOffer="monatsausblick"){
 if(env.TEST_MODE!=="false"||!await isolatedLiveDB(env)||!issuerAddress(env)||typeof env.WEBDE_APP_PASSWORD!=="string"||!env.WEBDE_APP_PASSWORD.trim())return false;
 const db=env.BOOKINGS,now=Date.now();
 await db.prepare("CREATE TABLE IF NOT EXISTS live_mail_probe(id INTEGER PRIMARY KEY CHECK(id=1),state TEXT NOT NULL,stage TEXT,attempted_at INTEGER NOT NULL)").run();
 const claim=await db.prepare("INSERT INTO live_mail_probe(id,state,stage,attempted_at) VALUES(1,'sending',NULL,?) ON CONFLICT(id) DO UPDATE SET state='sending',stage=NULL,attempted_at=excluded.attempted_at WHERE live_mail_probe.attempted_at<=?").bind(now,now-120000).run();
 if(Number(claim.meta?.changes??claim.changes??0)!==1)return false;
 let state="failed",stage="message";
 try{
  const time=new Date(now).toISOString(),period=monthlyPeriod(new Date(now)),offerKey=selectedOffer==="jahreskompass"?"jahreskompass":"monatsausblick",offer=offerKey==="jahreskompass"?OFFERS.jahreskompass:{...OFFERS.monatsausblick,name:"Monatsausblick – "+period.label,period:period.key,periodLabel:period.label};
  const snapshot={terms:serviceConsentText.terms,choice:serviceConsentText.early,ack:serviceConsentText.ack};
  snapshot.contract=makeContractSnapshot({...env,TEST_MODE:"true"},offer,crypto.randomUUID(),snapshot,time);
  const bytes=receiptPDF({launch_preview:true,number:7,offer:offerKey,offer_name:offer.name,amount_cents:offer.amount,customer_name:"Mara Muster",billing:{street:"Musterstraße 1",postal_code:"12345",city:"Musterstadt",country:"Deutschland"},issuer_address:issuerAddress(env),paid_at:time,issued_at:time,tax_notice:launchTaxNotice});
  let raw="";for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const mail=makeTestMessage({number:7,offer:offerKey,first_name:"Mara",pdf_base64:btoa(raw),consent:{snapshot_json:JSON.stringify(snapshot),consent_version:serviceConsentVersion,recorded_at:time}});
  const sent=await sendTestMessage(connect,env.WEBDE_APP_PASSWORD,mail.message);
  state=["sent","failed","unknown"].includes(sent?.state)?sent.state:"unknown";stage=sent?.stage||null;
 }catch{}
 await db.prepare("UPDATE live_mail_probe SET state=?,stage=? WHERE id=1 AND attempted_at=?").bind(state,stage,now).run();
 return state==="sent";
}
async function liveSetupView(env,priceChecks=null,mailResult=null){
 const db=env.BOOKINGS;
 const names=new Set(((await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results||[]).map(r=>r.name));
 const core=["bookings","booking_billing","booking_work_status","admin_sessions","admin_attempts","live_documents"].every(n=>names.has(n));
 let counts=null;if(core)counts={bookings:(await db.prepare("SELECT COUNT(*) AS n FROM bookings").first()).n,docs:(await db.prepare("SELECT COUNT(*) AS n,COALESCE(MAX(number),6)+1 AS next FROM live_documents").first())};
 const taxOK=typeof env.RECEIPT_ISSUER_TAX_NUMBER==="string"&&/^(?:DE\d{9}|\d{13}|\d{2,3}\/\d{3,4}\/\d{4,5})$/.test(env.RECEIPT_ISSUER_TAX_NUMBER.trim());
 const settings=[["Separate Live-Datenbank",true],["Buchungs- und Belegtabellen",core],["Geschäftsanschrift",!!issuerAddress(env)],["Geschäftliche Steuernummer",taxOK],["Kleinunternehmerprofil",env.KLEINUNTERNEHMER_19==="true"],["Verwaltungspasswort",true],["WEB.DE-Zugang",typeof env.WEBDE_APP_PASSWORD==="string"&&!!env.WEBDE_APP_PASSWORD.trim()],["Stripe-Live-Schlüssel",/^(sk|rk)_live_[A-Za-z0-9_]+$/.test(typeof env.STRIPE_SECRET_KEY==="string"?env.STRIPE_SECRET_KEY.trim():"")],["Stripe-Preis-IDs",Object.values(OFFERS).every(o=>/^price_[A-Za-z0-9_]+$/.test(env[o.price]||""))],["Stripe-Webhook",liveWebhookSecretOK(env)]];
 const publicReady=await publicLiveSiteReady(env),checkoutReady=publicReady&&liveBookingEnabled(env);
 const releaseStatus='<div class="order"><h2>Veröffentlichung</h2><p>Website · <span class="'+(publicReady?"paid":"muted")+'">'+(publicReady?"Öffentlich":"Geschützte Vorschau")+'</span></p><p>Buchungen · <span class="'+(checkoutReady?"paid":"muted")+'">'+(checkoutReady?"Freigegeben":"Gesperrt")+'</span></p><p>Online-Widerruf · <span class="'+(env.LIVE_WITHDRAWAL_ENABLED==="true"?"paid":"muted")+'">'+(env.LIVE_WITHDRAWAL_ENABLED==="true"?"Freigegeben":"Vorschau")+'</span></p></div>';
 const probe=names.has("live_mail_probe")?await db.prepare("SELECT state,stage,attempted_at FROM live_mail_probe WHERE id=1").first():null;
 const probeLabels={sent:"Vom WEB.DE-Mailserver angenommen. Bitte Posteingang/Spam kontrollieren.",failed:"Versand fehlgeschlagen – bitte Einrichtung prüfen.",unknown:"Versand unklar. Bitte Posteingang/Spam prüfen, bevor du erneut sendest.",sending:"Versand läuft oder wurde unterbrochen."};
 const probeStages={connect:"Verbindung",greeting:"Serverantwort",ehlo:"SMTP-Anmeldung",auth:"Authentifizierung",envelope:"Absender/Empfänger",data:"Nachrichtenübermittlung",message:"Erstellung der Testnachricht"};
 const probeStatus=probe?'<p class="'+(probe.state==="sent"?"paid":"muted")+'">'+adminEsc(probeLabels[probe.state]||"Unbekannter Status")+'</p><p class="muted">Letzter Versuch: '+adminEsc(new Intl.DateTimeFormat("de-DE",{dateStyle:"short",timeStyle:"medium",timeZone:"Europe/Berlin"}).format(new Date(probe.attempted_at)))+(probe.stage&&probeStages[probe.stage]?" · "+adminEsc(probeStages[probe.stage]):"")+'</p>':'<p class="muted">Noch kein Testversand.</p>';
 const verified=await liveWebhookVerification(env,names);
 const webhookStatus=verified?'<p class="paid">Stripe-Signatur erfolgreich empfangen · '+adminEsc(verified.verified_at)+' UTC</p>':'<p class="muted">Noch kein signiertes Live-Checkout-Ereignis bestätigt.</p>';
 const row=(name,ok)=>'<p>'+adminEsc(name)+' <span class="'+(ok?'paid':'muted')+'">· '+(ok?'Hinterlegt':'Noch offen')+'</span></p>';
 return adminResponse(adminLayout("Live-Einrichtung",'<div class="head"><div class="brand">ReSoul</div><form method="post" action="/verwaltung/logout"><button class="secondary">Abmelden</button></form></div><p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Live-Einrichtung</h1><p><a style="color:#edcc86" href="/">Website-Vorschau öffnen</a></p><p class="notice">'+(publicReady?"Live-Verwaltung.":"Geschützter Vorbereitungsbereich. Echte Buchungen bleiben gesperrt.")+'</p>'+releaseStatus+'<div class="order">'+settings.map(([name,ok])=>row(name,ok)).join("")+webhookStatus+'</div>'+(counts?'<div class="stats"><div class="stat"><b>'+counts.bookings+'</b><span>Buchungen</span></div><div class="stat"><b>'+counts.docs.n+'</b><span>Belege</span></div><div class="stat"><b>'+counts.docs.next+'</b><span>Nächste Belegnummer</span></div></div>':'')+'<div class="order"><h2>Stripe-Live-Preise prüfen</h2><p class="muted">Nur Lesezugriff auf die fünf eingestellten Preise. Keine Zahlung, kein Checkout, kein Versand.</p><form method="post" action="/verwaltung/stripe-pruefen"><button>Stripe-Preise prüfen</button></form>'+(priceChecks?priceChecks.map(item=>'<p>'+adminEsc(item.name)+' <span class="'+(item.ok?'paid':'error')+'">· '+adminEsc(item.status)+'</span></p>').join(""):"")+'</div><div class="order"><h2>Live-E-Mail testen</h2><p class="muted">Sendet ausschließlich an resoul99@web.de eine deutlich gekennzeichnete Test-Buchungsbestätigung mit Muster-PDF und Vertragsunterlagen. Keine Zahlung, kein Kundendatensatz und keine echte Belegnummer.</p><form method="post" action="/verwaltung/mail-test"><input type="hidden" name="offer" value="monatsausblick"><button>Monatsausblick-Testmail senden</button></form><form method="post" action="/verwaltung/mail-test" style="margin-top:12px"><input type="hidden" name="offer" value="jahreskompass"><button class="secondary">Jahreskompass-Testmail senden</button></form>'+(mailResult?'<p class="'+(mailResult.accepted?"paid":"muted")+'">'+adminEsc(mailResult.label+(mailResult.accepted?" – vom Mailserver angenommen.":" – kein neuer Versand bestätigt. Bitte warte mindestens zwei Minuten und prüfe deinen Posteingang."))+'</p>':"")+probeStatus+'<p class="muted">Ein erneuter Versand ist frühestens nach zwei Minuten möglich.</p></div><p class="muted">Hinterlegte Angaben sind noch kein Nachweis funktionierender Zahlungen oder E-Mails. Zugangsdaten werden nicht angezeigt.</p>'));
}
async function syncLiveFinance(env,b){
  if(!liveFinanceKeyOK(env)||b.status!=="paid"||!/^cs_live_[A-Za-z0-9_]+$/.test(b.stripe_session_id||""))return false;
  const s=await stripe({...env,STRIPE_SECRET_KEY:env.STRIPE_SECRET_KEY.trim()},"checkout/sessions/"+encodeURIComponent(b.stripe_session_id)+"?expand%5B%5D=payment_intent.latest_charge.balance_transaction");
  const p=s.payment_intent,c=p?.latest_charge,t=c?.balance_transaction;
  if(s.id!==b.stripe_session_id||s.livemode!==true||s.mode!=="payment"||s.payment_status!=="paid"||s.metadata?.resoul_booking_id!==b.id||s.client_reference_id!==b.id||s.currency!=="eur"||!Number.isSafeInteger(s.amount_total)||s.amount_total<=0)return false;
  if(p?.object!=="payment_intent"||p.livemode!==true||p.status!=="succeeded"||p.currency!=="eur"||p.amount_received!==s.amount_total)return false;
  if(c?.object!=="charge"||c.livemode!==true||c.payment_intent!==p.id||c.currency!=="eur"||c.paid!==true||c.captured!==true||c.amount_captured!==s.amount_total||!Number.isSafeInteger(c.amount_refunded)||c.amount_refunded<0||c.amount_refunded>s.amount_total||typeof c.disputed!=="boolean")return false;
  if(t?.object!=="balance_transaction"||typeof t.id!=="string"||typeof c.id!=="string"||t.source!==c.id||!["charge","payment"].includes(t.type)||t.currency!=="eur"||t.amount!==s.amount_total||!Number.isSafeInteger(t.fee)||t.fee<0||!Number.isSafeInteger(t.net)||t.net!==t.amount-t.fee)return false;
  await env.BOOKINGS.prepare("INSERT INTO live_finance_transactions(booking_id,charge_id,transaction_id,amount_cents,fee_cents,net_cents,refunded_cents,disputed,synced_at) VALUES(?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(booking_id) DO UPDATE SET charge_id=excluded.charge_id,transaction_id=excluded.transaction_id,amount_cents=excluded.amount_cents,fee_cents=excluded.fee_cents,net_cents=excluded.net_cents,refunded_cents=excluded.refunded_cents,disputed=excluded.disputed,synced_at=excluded.synced_at").bind(b.id,c.id,t.id,t.amount,t.fee,t.net,c.amount_refunded,c.disputed?1:0).run();
  return true;
}


/* Live administration: separate tables, same UI, no payment or mail operations. */
const liveFinanceKeyOK=env=>env.TEST_MODE==="false"&&/^(sk|rk)_live_[A-Za-z0-9_]+$/.test(String(env.STRIPE_SECRET_KEY||"").trim());
const liveFinanceSchema="CREATE TABLE IF NOT EXISTS live_finance_transactions (booking_id TEXT PRIMARY KEY REFERENCES bookings(id),charge_id TEXT NOT NULL UNIQUE,transaction_id TEXT NOT NULL UNIQUE,amount_cents INTEGER NOT NULL CHECK(amount_cents>0),fee_cents INTEGER NOT NULL CHECK(fee_cents>=0),net_cents INTEGER NOT NULL CHECK(net_cents=amount_cents-fee_cents),refunded_cents INTEGER NOT NULL CHECK(refunded_cents>=0 AND refunded_cents<=amount_cents),disputed INTEGER NOT NULL CHECK(disputed IN (0,1)),synced_at TEXT NOT NULL)";
const liveTable=async(env,name)=>!!await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(name).first();
async function liveFinanceRows(env,month){
 const [start,end]=financeRange(month);
 const ready=await liveTable(env,"live_finance_transactions"),contracts=await liveTable(env,"live_booking_contracts");
 const fields=ready?"f.amount_cents,f.fee_cents,f.net_cents,f.refunded_cents,f.disputed,f.synced_at":"NULL AS amount_cents,NULL AS fee_cents,NULL AS net_cents,NULL AS refunded_cents,NULL AS disputed,NULL AS synced_at";
 const query="SELECT b.id,b.status,b.stripe_session_id,b.name,b.offer,b.paid_at,"+fields+(contracts?",c.offer_name AS booked_offer_name":"")+" FROM bookings b "+(ready?"LEFT JOIN live_finance_transactions f ON f.booking_id=b.id ":"")+(contracts?"LEFT JOIN live_booking_contracts c ON c.booking_id=b.id ":"")+"WHERE b.status='paid' AND b.stripe_session_id GLOB 'cs_live_*' AND b.paid_at>=? AND b.paid_at<? ORDER BY b.paid_at DESC,b.id";
 return ((await env.BOOKINGS.prepare(query).bind(start,end).all()).results||[]).filter(b=>financeMonth(b.paid_at)===month);
}
const liveCsv=(header,rows,filename)=>{
 const cell=v=>{let s=String(v??"");if(/^[\s\uFEFF]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 return new Response("\uFEFF"+[header,...rows].map(r=>r.map(cell).join(";")).join("\r\n")+"\r\n",{headers:{...adminHeaders,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="'+filename+'"'}});
};
const liveStat=(label,value)=>'<div class="stat"><b style="font-size:clamp(16px,4.2vw,24px)">'+adminEsc(value)+'</b><span>'+adminEsc(label)+'</span></div>';
const liveNav=(back="/verwaltung")=>'<p><a style="color:#edcc86" href="'+back+'">Zurück '+(back==="/verwaltung"?"zur Verwaltung":"zu Finanzen")+'</a></p>';
const livePeriodFilter=(path,month,year=null,yearChoice=false)=>'<form class="row" method="get" action="'+path+'"><label for="monat">Monat</label><input id="monat" style="width:auto;margin:0" type="month" name="monat" value="'+(month||year+"-01")+'" required><button>Monat anzeigen</button></form>'+(yearChoice?'<form class="row" method="get" action="'+path+'"><label for="jahr">Jahr</label><input id="jahr" style="width:100px;margin:0" type="number" min="2000" max="2099" name="jahr" value="'+(year||month.slice(0,4))+'" required><button>Jahr anzeigen</button></form>':"");
async function liveFinanceRoute(req,env,url){
 const page=(body,status=200)=>adminResponse(adminLayout("Finanzen",liveNav()+'<h1>Finanzen</h1><p class="notice">Live-Verwaltung. Online-Zahlungen und Versand sind noch gesperrt. Abgleich liest ausschließlich bereits bestätigte Live-Zahlungen.</p><p><a style="color:#edcc86" href="'+ledgerPath+'">Buchhaltung &amp; Jahresübersicht</a></p><p><a style="color:#edcc86" href="'+refundPath+'">Rückerstattungen</a></p>'+body),status);
 const month=url.searchParams.get("monat")||financeMonthFmt.format(new Date());
 if(!financeMonthOK(month))return page("Ungültiger Monat.",400);
 const rows=await liveFinanceRows(env,month);
 if(req.method==="POST"&&url.pathname===financePath+"/abgleich"){
  if(!liveFinanceKeyOK(env))return page('<p class="error">Stripe-Live-Schlüssel ist noch nicht verfügbar. Bitte Live-Einrichtung prüfen.</p>',503);
  const raw=await req.text();if(raw.length>1024)return page("Ungültige Anfrage.",400);
  const id=new URLSearchParams(raw).get("bookingId");
  const candidates=id?rows.filter(b=>b.id===id):[...rows].sort((a,b)=>(a.synced_at||"").localeCompare(b.synced_at||"")).slice(0,12);
  await env.BOOKINGS.prepare(liveFinanceSchema).run();
  let success=0,failed=0;for(const b of candidates){try{if(await syncLiveFinance(env,b))success++;else failed++;}catch{failed++;}}
  return adminRedirect(financePath+"?monat="+month+"&ok="+success+"&offen="+failed);
 }
 if(req.method==="GET"&&url.pathname===financePath+"/export.csv")return liveCsv(["Zahlungsdatum (Berlin)","Buchungs-ID","Name","Angebot","Zahlung EUR","Stripe-Gebühr EUR","Nach Zahlungsgebühr EUR","Erstattungen laut Charge EUR","Angefochten","Abgleich UTC","Status"],rows.map(b=>[financeDayFmt.format(financeDate(b.paid_at)),b.id,b.name,b.booked_offer_name||OFFERS[b.offer]?.name||b.offer,financeMoneyCSV(b.amount_cents),financeMoneyCSV(b.fee_cents),financeMoneyCSV(b.net_cents),financeMoneyCSV(b.refunded_cents),b.disputed==null?"":b.disputed?"Ja":"Nein",b.synced_at,b.synced_at?"Abgeglichen":"Offen"]),"ReSoul_Finanzen_"+month+".csv");
 if(req.method!=="GET"||url.pathname!==financePath)return page("Seite nicht gefunden.",404);
 const known=rows.filter(b=>b.synced_at),sum=k=>known.reduce((n,b)=>n+b[k],0),value=k=>known.length||!rows.length?financeEuro(sum(k)):"—";
 const ok=url.searchParams.get("ok"),offen=url.searchParams.get("offen");
 const feedback=/^\d{1,4}$/.test(ok||"")&&/^\d{1,4}$/.test(offen||"")?'<p class="notice">'+ok+' aktualisiert, '+offen+' nicht abgleichbar.</p>':"";
 const cards=rows.map(b=>'<div class="order"><strong>'+adminEsc(b.booked_offer_name||OFFERS[b.offer]?.name||b.offer)+'</strong><p>'+adminEsc(b.name)+' · '+adminEsc(adminDisplayDate(b.paid_at))+'</p><div class="details">'+[["Zahlung",financeEuro(b.amount_cents)],["Stripe-Gebühr",financeEuro(b.fee_cents)],["Nach Gebühren",financeEuro(b.net_cents)],["Erstattungen laut Charge",financeEuro(b.refunded_cents)]].map(([l,v])=>'<div><div class="label">'+l+'</div>'+adminEsc(v)+'</div>').join("")+'</div><p class="label">'+(b.synced_at?"Abgeglichen: "+adminEsc(b.synced_at)+" UTC":"Noch nicht abgeglichen")+'</p>'+(b.disputed?'<p class="error">Zahlung angefochten.</p>':'')+'</div>').join("");
 return page(livePeriodFilter(financePath,month)+feedback+'<div class="stats">'+liveStat("Zahlungen",value("amount_cents"))+liveStat("Stripe-Gebühren",value("fee_cents"))+liveStat("Nach Gebühren",value("net_cents"))+'</div><p>Erstattungen laut Charge: '+adminEsc(value("refunded_cents"))+'</p><p class="muted">'+known.length+' von '+rows.length+' Live-Buchungen abgeglichen. Nur abgeglichene Beträge. Erstattungen werden hier noch der ursprünglichen Zahlung zugeordnet; keine EÜR, kein Auszahlungsabgleich.</p><form method="post" action="'+financePath+'/abgleich?monat='+month+'"><button>Stripe-Daten abgleichen</button></form><p><a style="color:#edcc86" href="'+financePath+'/export.csv?monat='+month+'">Monatsübersicht als CSV herunterladen</a></p><h2>Einzelne Zahlungen</h2>'+(cards||'<p class="muted">Keine bezahlten Live-Buchungen in diesem Monat.</p>'));
}
const liveLedgerSchema=ledgerSchema.replaceAll("test_ledger_entries","live_ledger_entries");
const liveLedgerEnabled=env=>env.TEST_MODE==="false"&&env.LIVE_LEDGER_ENABLED==="true";
async function liveLedgerRoute(req,env,url){
 const page=(body,status=200)=>adminResponse(adminLayout("Buchhaltung",liveNav(financePath)+'<h1>Buchhaltung</h1><p class="notice">Separate Live-Buchhaltung. '+(liveLedgerEnabled(env)?"Manuelle Buchungen werden als echte Geschäftsvorfälle gespeichert.":"Erfassung ist bis zur Freigabe gesperrt.")+' Keine automatische Rechnungserstellung, Erstattungsbuchung oder steuerliche Gewinnermittlung.</p>'+body),status);
 const db=env.BOOKINGS,path=url.pathname,ready=await liveTable(env,"live_ledger_entries");
 if(req.method==="POST"){
  if(!liveLedgerEnabled(env))return page("Die echte manuelle Erfassung ist noch gesperrt.",503);
  if(path===ledgerPath+"/erfassen"){
   try{
    const form=await ledgerForm(req),id=ledgerField(form,"entryId",36,true),kind=ledgerField(form,"kind",10,true),date=ledgerField(form,"entryDate",10,true),category=ledgerField(form,"category",20,true),description=ledgerField(form,"description",200,true),counterparty=ledgerField(form,"counterparty",120),method=ledgerField(form,"method",20,true),ref=ledgerField(form,"receiptRef",100),amount=ledgerAmount(form.get("amount"));
    if(!ledgerIdOK(id)||!Object.hasOwn(ledgerCategories,kind)||!Object.hasOwn(ledgerCategories[kind],category)||!ledgerDateOK(date)||date>ledgerToday()||amount===null||!Object.hasOwn(ledgerMethods,method))return page("Bitte prüfe Datum, Betrag und Kategorie.",400);
    const attachment=await ledgerAttachment(form.get("attachment"));
    await db.prepare(liveLedgerSchema).run();
    await db.prepare("INSERT INTO live_ledger_entries(id,entry_date,kind,category,description,counterparty,amount_cents,payment_method,receipt_ref,attachment_name,attachment_type,attachment_base64,attachment_sha256,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(id) DO NOTHING").bind(id,date,kind,category,description,counterparty,amount,method,ref,...attachment).run();
    return adminRedirect(ledgerPath+"?monat="+date.slice(0,7));
   }catch{return page("Die Buchung konnte nicht gespeichert werden. Bitte prüfe Angaben und Beleg (PDF/JPG/PNG, maximal 1 MB).",400);}
  }
  if(path===ledgerPath+"/storno"&&ready){
   const raw=await req.text();if(raw.length>2048)return page("Ungültige Anfrage.",400);
   const form=new URLSearchParams(raw),id=form.get("id"),reason=(form.get("reason")||"").trim();
   if(!ledgerIdOK(id)||!reason||reason.length>150||/[\x00-\x1f\x7f]/.test(reason))return page("Bitte gib einen Stornogrund an.",400);
   const original=await db.prepare("SELECT entry_date FROM live_ledger_entries WHERE id=? AND reversal_of IS NULL").bind(id).first();if(!original)return page("Buchung nicht gefunden.",404);
   await db.prepare("INSERT INTO live_ledger_entries(id,entry_date,kind,category,description,counterparty,amount_cents,payment_method,receipt_ref,reversal_of,created_at) SELECT ?,entry_date,kind,category,?,counterparty,amount_cents,payment_method,receipt_ref,id,datetime('now') FROM live_ledger_entries WHERE id=? AND reversal_of IS NULL ON CONFLICT(reversal_of) DO NOTHING").bind(crypto.randomUUID(),"Storno: "+reason,id).run();
   return adminRedirect(ledgerPath+"?monat="+original.entry_date.slice(0,7));
  }
  return page("Seite nicht gefunden.",404);
 }
 if(req.method!=="GET")return page("Seite nicht gefunden.",404);
 const attachment=path.match(/^\/verwaltung\/finanzen\/buchhaltung\/beleg\/([a-f0-9-]{36})$/);
 if(attachment&&ready&&ledgerIdOK(attachment[1])){
  const row=await db.prepare("SELECT attachment_type,attachment_base64,attachment_sha256 FROM live_ledger_entries WHERE id=?").bind(attachment[1]).first();
  const ext={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"}[row?.attachment_type];
  if(!row?.attachment_base64||!ext)return page("Beleg nicht gefunden.",404);
  const bytes=Uint8Array.from(atob(row.attachment_base64),c=>c.charCodeAt(0));
  if(adminHex(await crypto.subtle.digest("SHA-256",bytes))!==row.attachment_sha256)return page("Beleg konnte nicht verifiziert werden.",503);
  return new Response(bytes,{headers:{...adminHeaders,"Content-Type":row.attachment_type,"Content-Disposition":'attachment; filename="ReSoul_Beleg_'+attachment[1]+'.'+ext+'"'}});
 }
 if(path!==ledgerPath&&path!==ledgerPath+"/export.csv")return page("Seite nicht gefunden.",404);
 const year=url.searchParams.get("jahr"),month=year?null:(url.searchParams.get("monat")||financeMonthFmt.format(new Date()));
 if(year&&!/^20\d\d$/.test(year)||month&&!financeMonthOK(month))return page("Ungültiger Zeitraum.",400);
 const prefix=year||month,[y,m]=prefix.split("-").map(Number),start=month?month+"-01":year+"-01-01",end=month?new Date(Date.UTC(y,m,1)).toISOString().slice(0,10):String(y+1)+"-01-01";
 const rows=ready?(await db.prepare("SELECT id,entry_date,kind,category,description,counterparty,amount_cents,payment_method,receipt_ref,attachment_name,attachment_sha256,reversal_of,created_at FROM live_ledger_entries WHERE entry_date>=? AND entry_date<? ORDER BY entry_date DESC,created_at DESC,id").bind(start,end).all()).results||[]:[];
 if(path===ledgerPath+"/export.csv")return liveCsv(["Datum","Art","Kategorie","Beschreibung","Geschäftspartner","Buchungs-ID","Belegreferenz","Zahlungsart","Betrag EUR","Erfasst UTC","Storno von","Dateiname","SHA-256"],rows.map(r=>[ledgerDateLabel(r.entry_date),r.kind==="income"?"Einnahme":"Ausgabe",ledgerCategory(r),r.description,r.counterparty,r.id,r.receipt_ref,ledgerMethods[r.payment_method],financeMoneyCSV(ledgerSign(r)*r.amount_cents),r.created_at,r.reversal_of,r.attachment_name,r.attachment_sha256]),"ReSoul_Manuelle_Buchhaltung_"+prefix+".csv");
 const months=month?[month]:Array.from({length:12},(_,i)=>year+"-"+String(i+1).padStart(2,"0"));
 const stripeRows=(await Promise.all(months.map(m=>liveFinanceRows(env,m)))).flat(),known=stripeRows.filter(b=>b.synced_at);
 const sums=kind=>rows.filter(r=>r.kind===kind).reduce((n,r)=>n+ledgerSign(r)*r.amount_cents,0),stripeSum=k=>known.reduce((n,r)=>n+r[k],0);
 const reversed=new Set(rows.filter(r=>r.reversal_of).map(r=>r.reversal_of));
 const options=o=>Object.entries(o).map(([v,l])=>'<option value="'+adminEsc(v)+'">'+adminEsc(l)+'</option>').join("");
 const forms=liveLedgerEnabled(env)?Object.entries(ledgerCategories).map(([kind,categories])=>'<details class="order"><summary><strong>'+(kind==="income"?"Betriebseinnahme":"Betriebsausgabe")+' erfassen</strong></summary><form method="post" enctype="multipart/form-data" action="'+ledgerPath+'/erfassen"><input type="hidden" name="entryId" value="'+crypto.randomUUID()+'"><input type="hidden" name="kind" value="'+kind+'"><label>Datum<input name="entryDate" type="date" value="'+ledgerToday()+'" max="'+ledgerToday()+'" required></label><label>Beschreibung<input name="description" maxlength="200" required></label><label>Betrag in EUR<input name="amount" inputmode="decimal" required></label><label>Kategorie <select name="category">'+options(categories)+'</select></label><p><label>Zahlungsart <select name="method">'+options(ledgerMethods)+'</select></label></p><label>Geschäftspartner<input name="counterparty" maxlength="120"></label><label>Belegreferenz<input name="receiptRef" maxlength="100"></label><label>Dateibeleg<input name="attachment" type="file" accept=".pdf,.jpg,.jpeg,.png"></label><button>Buchung speichern</button></form></details>').join(""):"";
 const cards=rows.map(r=>'<div class="order"><strong>'+adminEsc(r.description)+'</strong><p>'+ledgerDateLabel(r.entry_date)+' · '+(r.kind==="income"?"Einnahme":"Ausgabe")+' · '+adminEsc(financeEuro(ledgerSign(r)*r.amount_cents))+'</p><p class="muted">'+adminEsc(ledgerCategory(r))+' · '+adminEsc(ledgerMethods[r.payment_method])+'</p>'+(r.attachment_name?'<a style="color:#edcc86" href="'+ledgerPath+'/beleg/'+adminEsc(r.id)+'">Dateibeleg herunterladen</a>':'<p class="muted">Kein Dateibeleg gespeichert.</p>')+(r.reversal_of||reversed.has(r.id)?'<p>Storno vorhanden.</p>':liveLedgerEnabled(env)?'<details><summary>Buchung stornieren</summary><form method="post" action="'+ledgerPath+'/storno"><input name="id" type="hidden" value="'+adminEsc(r.id)+'"><label>Stornogrund<input name="reason" maxlength="150" required></label><button>Stornobuchung erfassen</button></form></details>':'')+'<p class="label">Erfasst: '+adminEsc(r.created_at)+' UTC</p></div>').join("");
 return page(livePeriodFilter(ledgerPath,month,year,true)+'<h2>Übersicht '+prefix+'</h2><div class="stats">'+liveStat("Manuelle Einnahmen",financeEuro(sums("income")))+liveStat("Manuelle Ausgaben",financeEuro(sums("expense")))+liveStat("Stripe-Zahlungen abgeglichen",known.length||!stripeRows.length?financeEuro(stripeSum("amount_cents")):"—")+'</div><p>Stripe-Gebühren abgeglichen: '+adminEsc(known.length||!stripeRows.length?financeEuro(stripeSum("fee_cents")):"—")+'</p><p class="muted">'+known.length+' von '+stripeRows.length+' Stripe-Live-Buchungen abgeglichen. Rückerstattungen und Auszahlungen sind noch nicht vollständig erfasst. Kein steuerlicher Überschuss.</p><p><a style="color:#edcc86" href="'+ledgerPath+'/export.csv?'+(year?"jahr=":"monat=")+prefix+'">Manuelle Buchhaltung als CSV herunterladen</a></p><h2>Manuelle Buchungen</h2>'+forms+(cards||'<p class="muted">Noch keine manuellen Live-Buchungen in diesem Zeitraum.</p>'));
}
async function liveRefundView(req,env,url){
 if(req.method!=="GET"||url.pathname!==refundPath)return adminResponse(adminLayout("Nicht gefunden","Seite nicht gefunden."),404);
 const month=url.searchParams.get("monat")||financeMonthFmt.format(new Date());
 if(!financeMonthOK(month))return adminResponse(adminLayout("Rückerstattungen","Ungültiger Monat."),400);
 const rows=(await liveFinanceRows(env,month)).filter(r=>r.refunded_cents>0);
 return adminResponse(adminLayout("Rückerstattungen",liveNav(financePath)+'<h1>Rückerstattungen</h1><p class="notice">Zeigt die beim Stripe-Abgleich festgestellten Erstattungsbeträge nach Monat der ursprünglichen Zahlung. Noch keine Erfassung nach Erstattungsdatum und keine Korrekturbelege. Es wird keine Rückzahlung ausgelöst.</p>'+livePeriodFilter(refundPath,month)+(rows.map(r=>'<div class="order"><strong>'+adminEsc(r.name)+'</strong><p>'+adminEsc(OFFERS[r.offer]?.name||r.offer)+' · '+adminEsc(financeEuro(r.refunded_cents))+'</p></div>').join("")||'<p class="muted">Keine abgeglichenen Erstattungsbeträge für diesen Zahlungsmonat.</p>')));
}
function liveTaxView(env){
 return adminResponse(adminLayout("Steuerprofil",liveNav()+'<h1>Dein Steuerprofil</h1><div class="order"><h2>Kleinunternehmerregelung</h2><p>'+adminEsc(env.KLEINUNTERNEHMER_19==="true"?"Kleinunternehmerregelung nach § 19 UStG hinterlegt":"Steuerprofil noch offen")+'</p><p>Geschäftsanschrift · '+(issuerAddress(env)?"Hinterlegt":"Noch offen")+'</p><p>Geschäftliche Steuernummer · '+(/^(?:DE\d{9}|\d{13}|\d{2,3}\/\d{3,4}\/\d{4,5})$/.test(String(env.RECEIPT_ISSUER_TAX_NUMBER||"").trim())?"Hinterlegt":"Noch offen")+'</p><p class="muted">Steuerdaten werden geschützt verwaltet. Die hinterlegten Werte werden hier nicht angezeigt.</p></div><p><a style="color:#edcc86" href="/verwaltung/einrichtung">Live-Einrichtung prüfen</a></p>'));
}

// Live dashboard shares the established admin UI but reads only the separate live schema.
async function liveAdminRoute(req,env,url){
 const db=env.BOOKINGS,path=url.pathname;
 if(path==="/verwaltung/widerrufe"||path.startsWith("/verwaltung/widerrufe/"))return await liveWithdrawalAdmin(req,env,{adminResponse,adminLayout,adminRedirect,connect,isolatedLiveDB});
 const notFound=()=>adminResponse(adminLayout("Nicht gefunden","Seite nicht gefunden."),404);
 if(path===taxProfilePath&&req.method==="GET")return liveTaxView(env);
 if(path===refundPath)return await liveRefundView(req,env,url);
 if(path===ledgerPath||path.startsWith(ledgerPath+"/"))return await liveLedgerRoute(req,env,url);
 if(path===financePath||path.startsWith(financePath+"/"))return await liveFinanceRoute(req,env,url);
 if(path==="/verwaltung/einrichtung"&&req.method==="GET"){const offer=url.searchParams.get("mailtest"),status=url.searchParams.get("result");return await liveSetupView(env,null,["jahreskompass","monatsausblick"].includes(offer)&&["accepted","unconfirmed"].includes(status)?{label:OFFERS[offer].name+"-Testmail",accepted:status==="accepted"}:null); }
 if(path==="/verwaltung/stripe-pruefen"&&req.method==="POST")return await liveSetupView(env,await checkLiveStripePrices(env));
 if(path==="/verwaltung/mail-test"&&req.method==="POST"){if(!issuerAddress(env)||!env.WEBDE_APP_PASSWORD)return adminResponse(adminLayout("Live-E-Mail testen",'<p>Geschäftsanschrift oder WEB.DE-Zugang fehlt.</p><p><a href="/verwaltung/einrichtung">Zurück zur Einrichtung</a></p>'),503);const raw=await req.text();if(raw.length>2048)return adminResponse(adminLayout("Fehler","Ungültige Anfrage."),400);const selected=new URLSearchParams(raw).get("offer");if(!["jahreskompass","monatsausblick"].includes(selected))return adminResponse(adminLayout("Fehler","Bitte wähle eine Testmail."),400);const sent=await sendOwnerLiveMailProbe(env,selected);return adminRedirect("/verwaltung/einrichtung?mailtest="+selected+"&result="+(sent?"accepted":"unconfirmed"));}
 if(path==="/verwaltung/status"&&req.method==="POST"){
  const raw=await req.text();if(raw.length>2048)return adminResponse(adminLayout("Fehler","Ungültige Anfrage."),400);
  const data=new URLSearchParams(raw),id=data.get("bookingId"),state=data.get("status");
  if(!id||!/^[-a-f0-9]{36}$/.test(id)||!Object.hasOwn(adminStates,state))return adminResponse(adminLayout("Fehler","Ungültiger Auftrag."),400);
  await db.prepare("INSERT INTO booking_work_status(booking_id,work_status,updated_at) SELECT id,?,datetime('now') FROM bookings WHERE id=? AND status='paid' AND stripe_session_id GLOB 'cs_live_*' ON CONFLICT(booking_id) DO UPDATE SET work_status=excluded.work_status,updated_at=excluded.updated_at").bind(state,id).run();
  return adminRedirect("/verwaltung");
 }
 if(path==="/verwaltung/belege"&&req.method==="GET"){
  const raw=url.searchParams.get("vor"),cursor=raw&&/^\d{1,15}$/.test(raw)?Number(raw):Number.MAX_SAFE_INTEGER;
  const hasMail=!!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='live_document_mail'").first();
  const rows=(await db.prepare(hasMail?"SELECT d.number,d.source,d.amount_cents,d.issued_at,d.snapshot_json,m.state AS mail_state FROM live_documents d LEFT JOIN live_document_mail m ON m.number=d.number WHERE d.number<? ORDER BY d.number DESC LIMIT 101":"SELECT number,source,amount_cents,issued_at,snapshot_json FROM live_documents WHERE number<? ORDER BY number DESC LIMIT 101").bind(cursor).all()).results||[];
  const shown=rows.slice(0,100);
  const html=shown.map(r=>{let snapshot;try{snapshot=JSON.parse(r.snapshot_json)}catch{snapshot={}}
   const title=r.source==="correction"?"Korrekturbeleg":"Zahlungsbeleg";
   const mailStatus=r.source==='website'?'<p class="label">E-Mail: '+adminEsc(({sent:'Versendet',sending:'Versandstatus prüfen',failed:'Fehlgeschlagen – bitte prüfen',unknown:'Versand unklar – bitte prüfen'})[r.mail_state]||'Noch nicht versendet')+'</p>':'';
   return '<div class="order"><strong>'+title+' '+r.number+'</strong><p>'+adminEsc(snapshot.customer?.name||"")+' · '+adminEsc(snapshot.service||"")+'</p><p class="label">'+adminEsc(adminDisplayDate(r.issued_at))+' · '+adminEsc(financeEuro(r.amount_cents))+'</p>'+mailStatus+'<a style="color:#edcc86" href="/verwaltung/belege/'+r.number+'.pdf">PDF herunterladen</a></div>';
  }).join("");
  return adminResponse(adminLayout("Belegarchiv",'<p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Belegarchiv</h1>'+(html||'<p class="muted">Noch keine echten Belege vorhanden.</p>')+(rows.length>100?'<p><a style="color:#edcc86" href="/verwaltung/belege?vor='+shown.at(-1).number+'">Ältere Belege</a></p>':"")));
 }
 const pdf=path.match(/^\/verwaltung\/belege\/(\d{1,15})\.pdf$/);
 if(pdf&&req.method==="GET"){
  const row=await db.prepare("SELECT pdf_base64,pdf_sha256 FROM live_documents WHERE number=?").bind(Number(pdf[1])).first();
  if(!row)return notFound();
  const bytes=Uint8Array.from(atob(row.pdf_base64),c=>c.charCodeAt(0));
  const hash=adminHex(await crypto.subtle.digest("SHA-256",bytes));
  if(hash!==row.pdf_sha256)return adminResponse(adminLayout("Beleg","Der gespeicherte Beleg konnte nicht verifiziert werden."),503);
  return new Response(bytes,{headers:{...adminHeaders,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="ReSoul_Beleg_'+pdf[1]+'.pdf"'}});
 }
 if(path!=="/verwaltung"||req.method!=="GET")return notFound();
 const status=url.searchParams.get("status")||"alle",filter=Object.hasOwn(adminStates,status)?status:"alle";
 const hasContracts=!!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='live_booking_contracts'").first();
 const rows=(await db.prepare("SELECT b.id,b.offer,b.name,b.email,b.phone,b.birth_date,b.birth_time,b.birth_place,b.paid_at,COALESCE(w.work_status,'offen') AS work_status,a.street,a.postal_code,a.city,a.country"+(hasContracts?",c.offer_name AS booked_offer_name":"")+" FROM bookings b LEFT JOIN booking_work_status w ON w.booking_id=b.id LEFT JOIN booking_billing a ON a.booking_id=b.id"+(hasContracts?" LEFT JOIN live_booking_contracts c ON c.booking_id=b.id":"")+" WHERE b.status='paid' AND b.stripe_session_id GLOB 'cs_live_*' ORDER BY b.paid_at DESC LIMIT 251").all()).results||[];
 for(const r of rows)if(r.street)r.billing_address=r.street+", "+r.postal_code+" "+r.city+", "+r.country;
 return adminResponse(adminDashboard(rows.slice(0,250),filter,false,rows.length>250,false,true));
}
async function adminRoute(req,env,url){
  if(!env.BOOKINGS||typeof env.ADMIN_PASSWORD!=="string"||env.ADMIN_PASSWORD.length<20){
    const setupCode=!env.BOOKINGS?"RS-01":"RS-02";
    return adminResponse(adminLayout("Verwaltung",'<div class="panel"><h1>Verwaltung</h1><p>Der geschützte Zugang ist noch nicht eingerichtet.</p><p class="label">Einrichtungscode: '+setupCode+'</p></div>'),503);
  }
  try{
    if(env.TEST_MODE!=="true"){
      if(!url.pathname.startsWith("/verwaltung/newsletter/")&&url.pathname!=="/verwaltung/newsletter"&&!["/verwaltung","/verwaltung/login","/verwaltung/logout","/verwaltung/stripe-pruefen","/verwaltung/mail-test","/verwaltung/einrichtung","/verwaltung/status","/verwaltung/belege","/verwaltung/widerrufe","/verwaltung/widerrufe/erneut-senden","/verwaltung/widerrufe/erledigt",financePath,financePath+"/abgleich",financePath+"/export.csv",ledgerPath,ledgerPath+"/export.csv",ledgerPath+"/erfassen",ledgerPath+"/storno",refundPath,taxProfilePath].includes(url.pathname)&&!/^\/verwaltung\/finanzen\/buchhaltung\/beleg\/[a-f0-9-]{36}$/.test(url.pathname)&&!/^\/verwaltung\/belege\/\d{1,15}\.pdf$/.test(url.pathname))return adminResponse(adminLayout("Nicht gefunden","Seite nicht gefunden."),404);
      if(!await isolatedLiveDB(env))return adminResponse(adminLayout("Live-Einrichtung","Die getrennte Live-Datenbank ist noch nicht bestätigt."),503);
    }
    if(req.method==="POST"&&(req.headers.get("Origin")!==url.origin||(!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")&&!(((env.TEST_MODE==="true"&&[ledgerPath+"/erfassen",ledgerPath+"/beleg-nachreichen"].includes(url.pathname))||(liveLedgerEnabled(env)&&url.pathname===ledgerPath+"/erfassen")||(env.TEST_MODE==="false"&&url.pathname==="/verwaltung/newsletter/dateien"))&&req.headers.get("Content-Type")?.startsWith("multipart/form-data;")))))return adminResponse(adminLogin("Anfrage nicht erlaubt."),403);
    if(url.pathname==="/verwaltung/login"&&req.method==="POST")return await adminAuthenticate(req,env);
    const session=await adminSession(req,env);
    if(!session)return adminResponse(adminLogin(),200);
    if(env.TEST_MODE==="false"&&(url.pathname==="/verwaltung/newsletter"||url.pathname.startsWith("/verwaltung/newsletter/")))return await newsletterAdmin(req,env,url,{connect,layout:adminLayout,response:adminResponse,redirect:adminRedirect,siteReady:publicLiveSiteReady});
    if(env.TEST_MODE==="true"&&url.pathname==="/verwaltung/widerrufe"&&req.method==="GET")return withdrawalAdmin(env);
    if(env.TEST_MODE==="true"&&(url.pathname===taxProfilePath||url.pathname.startsWith(taxProfilePath+"/")))return await taxProfileRoute(req,env,url);
    if(env.TEST_MODE==="true"&&(url.pathname===manualInvoicePath||url.pathname.startsWith(manualInvoicePath+"/")))return await manualInvoiceRoute(req,env,url);
    if(env.TEST_MODE==="true"&&(url.pathname===ledgerPath||url.pathname.startsWith(ledgerPath+"/")))return await ledgerRoute(req,env,url);
    if(env.TEST_MODE==="true"&&(url.pathname===refundPath||url.pathname.startsWith(refundPath+"/")))return await refundRoute(req,env,url);
    if(env.TEST_MODE==="true"&&(url.pathname===financePath||url.pathname.startsWith(financePath+"/")))return await financeRoute(req,env,url);
    if(url.pathname==="/verwaltung/logout"&&req.method==="POST"){
      await env.BOOKINGS.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(session).run();
      return adminRedirect("/verwaltung",{"Set-Cookie":adminCookie+"=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict"});
    }
    if(env.TEST_MODE!=="true"){
      return await liveAdminRoute(req,env,url);
    }
    if(url.pathname==="/verwaltung/status"&&req.method==="POST"){
      const raw=await req.text();if(raw.length>2048)return adminResponse(adminLayout("Fehler","Ungültige Anfrage."),400);
      const data=new URLSearchParams(raw),id=data.get("bookingId"),state=data.get("status");
      if(!id||!/^[-a-f0-9]{36}$/.test(id)||!Object.hasOwn(adminStates,state))return adminResponse(adminLayout("Fehler","Ungültiger Auftrag."),400);
      await env.BOOKINGS.prepare("INSERT INTO booking_work_status(booking_id,work_status,updated_at) SELECT id,?,datetime('now') FROM bookings WHERE id=? AND status='paid' ON CONFLICT(booking_id) DO UPDATE SET work_status=excluded.work_status,updated_at=excluded.updated_at").bind(state,id).run();
      return adminRedirect("/verwaltung");
    }
    if(env.TEST_MODE==="true"&&req.method==="POST"&&url.pathname==="/verwaltung/belege/nachholen"){
      const fail=(message,status=400)=>adminResponse(adminLayout("Test-Beleg",'<p><a style="color:#edcc86" href="/verwaltung/belege">Zurück zum Belegarchiv</a></p><h1>Test-Beleg nicht erstellt</h1><p>'+adminEsc(message)+'</p>'),status);
      if(!receiptsEnabled(env)||!(/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||"")))return fail("Test-Belegerstellung oder Stripe-Testzugang ist nicht eingerichtet.",503);
      const raw=await req.text();if(raw.length>1024)return fail("Ungültige Anfrage.");
      const id=new URLSearchParams(raw).get("bookingId");
      if(!id||!/^[-a-f0-9]{36}$/.test(id))return fail("Ungültige Buchung.");
      const b=await env.BOOKINGS.prepare("SELECT b.id,b.name,b.offer,b.status,b.paid_at,b.stripe_session_id,a.first_name,a.last_name,a.street,a.postal_code,a.city,a.country FROM bookings b JOIN booking_billing a ON a.booking_id=b.id WHERE b.id=? AND b.status='paid'").bind(id).first();
      if(!b||!b.stripe_session_id?.startsWith("cs_test_")||![b.first_name,b.last_name,b.street,b.postal_code,b.city,b.country].every(v=>typeof v==="string"&&v.trim()))return fail("Keine bestätigte Testbuchung mit vollständiger Rechnungsanschrift gefunden.");
      if(await env.BOOKINGS.prepare("SELECT number FROM test_receipts WHERE booking_id=?").bind(id).first())return adminRedirect("/verwaltung/belege");
      const offer=OFFERS[b.offer];if(!offer)return fail("Unbekanntes Angebot.");
      let session;
      try{session=await stripe(env,"checkout/sessions/"+encodeURIComponent(b.stripe_session_id));}catch{return fail("Stripe konnte die Testzahlung gerade nicht prüfen. Bitte erneut versuchen.",503);}
      if(session.id!==b.stripe_session_id||session.livemode!==false||session.mode!=="payment"||session.payment_status!=="paid"||session.client_reference_id!==id||session.metadata?.resoul_booking_id!==id||session.currency!=="eur"||session.amount_total!==offer.amount)return fail("Die Testzahlung konnte nicht eindeutig bestätigt werden.");
      const issuer=String(env.RECEIPT_ISSUER_ADDRESS||"").split("|").map(v=>v.trim());if(issuer.length!==2||issuer.some(v=>!v||v.length>42||/[\x00-\x1f\x7f]/.test(v)))return fail("Die Geschäftsanschrift fehlt in Cloudflare (RECEIPT_ISSUER_ADDRESS).",503);
      await env.BOOKINGS.prepare("INSERT INTO test_receipt_intents(booking_id,offer_name,amount_cents) VALUES(?,?,?) ON CONFLICT(booking_id) DO NOTHING").bind(id,offer.name,offer.amount).run();
      const intent=await env.BOOKINGS.prepare("SELECT offer_name,amount_cents FROM test_receipt_intents WHERE booking_id=?").bind(id).first();
      if(!intent||intent.amount_cents!==session.amount_total)return fail("Die Belegangaben stimmen nicht mit der Testzahlung überein.");
      b.billing={street:b.street,postal_code:b.postal_code,city:b.city,country:b.country};
      await makeTestReceipt(env,intent,b,session);
      return adminRedirect("/verwaltung/belege");
    }
    if(env.TEST_MODE==="true"&&req.method==="POST"&&url.pathname==="/verwaltung/belege/testmail"){
      const fail=(msg,status=400)=>adminResponse(adminLayout("Test-E-Mail",'<p><a style="color:#edcc86" href="/verwaltung/belege">Zurück zum Belegarchiv</a></p><h1>Test-E-Mail</h1><p>'+adminEsc(msg)+'</p>'),status);
      if(typeof env.WEBDE_APP_PASSWORD!=="string"||!env.WEBDE_APP_PASSWORD.trim())return fail("WEB.DE-App-Passwort noch nicht eingerichtet.",503);
      const raw=await req.text();if(raw.length>1024)return fail("Ungültige Anfrage.");
      const number=new URLSearchParams(raw).get("number");if(!number||!/^\d{1,15}$/.test(number))return fail("Ungültiger Beleg.");
      const result=await deliverTestReceipt(env,Number(number),true);
      if(result==="not_found")return fail("Test-Beleg nicht gefunden.",404);
      if(result==="already_claimed")return fail("Diese Test-E-Mail wurde bereits versendet oder ihr Versandstatus muss zunächst geprüft werden.",409);
      if(result==="not_configured")return fail("WEB.DE-App-Passwort noch nicht eingerichtet.",503);
      return adminRedirect("/verwaltung/belege");
    }
    if(env.TEST_MODE==="true"&&req.method==="GET"&&url.pathname.startsWith("/verwaltung/belege")){
      const path=url.pathname;
      if(path==="/verwaltung/belege"){
        const before=url.searchParams.get("vor");
        const cursor=before&&/^\d{1,15}$/.test(before)?Number(before):Number.MAX_SAFE_INTEGER;
        const result=await env.BOOKINGS.prepare("SELECT number,customer_name,offer_name,amount_cents,issued_at FROM test_receipts WHERE number<? ORDER BY number DESC LIMIT 101").bind(cursor).all();
        const rows=result.results||[],shown=rows.slice(0,100);
        const mailReady=typeof env.WEBDE_APP_PASSWORD==="string"&&!!env.WEBDE_APP_PASSWORD.trim();
        const mailRows=mailReady?await env.BOOKINGS.prepare("SELECT receipt_number,state,stage FROM test_receipt_mail WHERE receipt_number<? ORDER BY receipt_number DESC LIMIT 101").bind(cursor).all():{results:[]};
        const mailStates=new Map((mailRows.results||[]).map(r=>[r.receipt_number,r]));
        const mailStatus=r=>{if(!mailReady)return "";const state=mailStates.get(r.number);if(state?.state==="sent")return '<p class="paid">Test-E-Mail von WEB.DE angenommen.</p>';if(state?.state==="unknown"||state?.state==="sending")return '<p class="notice">Versandstatus unklar. Bitte Postfach prüfen; kein erneuter Versand.</p>';return (state?.state==="failed"?'<p class="error">Versand fehlgeschlagen ('+adminEsc(state.stage||"Verbindung")+').</p>':'')+'<form method="post" action="/verwaltung/belege/testmail"><input type="hidden" name="number" value="'+r.number+'"><button type="submit">Test-E-Mail an mich senden</button></form>';};
        const missing=await env.BOOKINGS.prepare("SELECT b.id,b.name,b.offer,b.paid_at FROM bookings b JOIN booking_billing a ON a.booking_id=b.id LEFT JOIN test_receipts r ON r.booking_id=b.id WHERE b.status='paid' AND b.stripe_session_id LIKE 'cs_test_%' AND r.number IS NULL ORDER BY b.paid_at DESC LIMIT 50").all();
        const recover=(missing.results||[]).map(b=>'<div class="order"><strong>'+adminEsc(b.name)+'</strong><div>'+adminEsc(OFFERS[b.offer]?.name||b.offer)+' · <span class="paid">Bezahlt</span></div><p class="muted">Test-Beleg fehlt.</p><form method="post" action="/verwaltung/belege/nachholen"><input type="hidden" name="bookingId" value="'+adminEsc(b.id)+'"><button type="submit">Test-Beleg nachträglich erstellen</button></form></div>').join("");
        const html=shown.map(r=>'<div class="order"><strong>Test-Beleg '+r.number+'</strong><div>'+adminEsc(r.customer_name)+' · '+adminEsc(r.offer_name)+'</div><div class="label">'+adminEsc(adminDisplayDate(r.issued_at))+' · '+adminEsc(new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(r.amount_cents/100))+'</div><p><a style="color:#edcc86" href="/verwaltung/belege/'+r.number+'.pdf">PDF herunterladen</a></p>'+mailStatus(r)+'</div>').join("");
        return adminResponse(adminLayout("Test-Belegarchiv",'<p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Test-Belegarchiv</h1><p class="notice">Nur Testzahlungen. Keine echten Rechnungen.</p><p><a style="color:#edcc86" href="/verwaltung/finanzen/buchhaltung/rechnungen">Manuelle Test-Rechnungen öffnen</a></p>'+(recover?'<h2>Fehlende Test-Belege</h2>'+recover:'')+(html||'<p class="muted">Noch keine Test-Belege vorhanden. Der nächste neue bezahlte Testauftrag erhält Test-Beleg 7.</p>')+(rows.length>100?'<p><a style="color:#edcc86" href="/verwaltung/belege?vor='+shown.at(-1).number+'">Ältere Belege</a></p>':'')));
      }
      const m=path.match(/^\/verwaltung\/belege\/(\d{1,15})\.pdf$/);
      if(m){const row=await env.BOOKINGS.prepare("SELECT pdf_base64 FROM test_receipts WHERE number=?").bind(Number(m[1])).first();
        if(row)return new Response(Uint8Array.from(atob(row.pdf_base64),c=>c.charCodeAt(0)),{headers:{...adminHeaders,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="ReSoul_TEST_Beleg_'+m[1]+'.pdf"'}});
      }
      return adminResponse(adminLayout("Nicht gefunden","Test-Beleg nicht gefunden."),404);
    }
    if(url.pathname!=="/verwaltung"||req.method!=="GET")return adminResponse(adminLayout("Nicht gefunden","Seite nicht gefunden."),404);
    const status=url.searchParams.get("status")||"alle",filter=Object.hasOwn(adminStates,status)?status:"alle";
    const result=await env.BOOKINGS.prepare("SELECT b.id,b.offer,b.name,b.email,b.phone,b.birth_date,b.birth_time,b.birth_place,b.paid_at,COALESCE(w.work_status,'offen') AS work_status FROM bookings b LEFT JOIN booking_work_status w ON w.booking_id=b.id WHERE b.status='paid' ORDER BY b.paid_at DESC LIMIT 251").all();
    const rows=result.results||[];
    if(await env.BOOKINGS.prepare("SELECT name FROM sqlite_master WHERE type=\u0027table\u0027 AND name=\u0027test_booking_consents\u0027").first()){const consents=await env.BOOKINGS.prepare("SELECT booking_id,choice,recorded_at,consent_version FROM test_booking_consents WHERE booking_id IN (SELECT id FROM bookings WHERE status=\u0027paid\u0027 ORDER BY paid_at DESC LIMIT 251)").all();const byBooking=new Map((consents.results||[]).map(x=>[x.booking_id,x]));for(const row of rows)row.start_consent=byBooking.get(row.id);}
    if(billingEnabled(env)){const details=await env.BOOKINGS.prepare("SELECT a.booking_id,a.street,a.postal_code,a.city,a.country FROM booking_billing a JOIN bookings b ON b.id=a.booking_id WHERE b.status='paid' ORDER BY b.paid_at DESC LIMIT 251").all();const byId=new Map((details.results||[]).map(r=>[r.booking_id,r]));for(const row of rows){const b=byId.get(row.id);if(b)row.billing_address=b.street+", "+b.postal_code+" "+b.city+", "+b.country;}}
    return adminResponse(adminDashboard(rows.slice(0,250),filter,false,rows.length>250,env.TEST_MODE==="true"));
  }catch{return adminResponse(adminLayout("Verwaltung",'<div class="panel"><h1>Verwaltung</h1><p>Die Verwaltung ist vorübergehend nicht verfügbar. Bitte versuche es später erneut.</p></div>'),503);}
}

// Imprint preview uses the already configured business address; do not hardcode it in the public Git repository.
function imprintPreview(env,head=false){
 const address=issuerAddress(env);
 const headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};
 const body='<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Impressum | ReSoul</title><style>:root{color-scheme:dark;--gold:#edcc86;--cream:#f5ecdc;--muted:#bbc5d2;--line:#b99a5c55}*{box-sizing:border-box}body{margin:0;background:#091522;color:var(--cream);font:16px/1.65 Arial,sans-serif}main{max-width:760px;margin:auto;padding:36px 22px 60px}a{color:var(--gold);text-underline-offset:4px}a:focus-visible{outline:2px solid var(--gold);outline-offset:4px}.brand{font:30px Georgia,serif;color:var(--gold);margin-bottom:26px}h1,h2{font-family:Georgia,serif;font-weight:400;color:var(--gold);line-height:1.2}h1{font-size:clamp(34px,7vw,52px);margin:18px 0 30px}h2{font-size:24px;margin:0 0 10px}.panel{padding:24px;background:#142338;border:1px solid var(--line);border-radius:16px;margin:16px 0}address{font-style:normal}p{margin:0 0 14px}p:last-child{margin-bottom:0}footer{margin-top:30px;color:var(--muted);font-size:14px}</style></head><body><main><div class="brand">ReSoul</div><a href="/">Zurück zur Website</a><h1>Impressum</h1>'+(address?'<section class="panel"><h2>ReSoul</h2><address>Johanna Hamann<br>Einzelunternehmen<br><br>'+adminEsc(address[0])+'<br>'+adminEsc(address[1])+'<br>Deutschland</address></section><section class="panel"><h2>Kontakt</h2><p>E-Mail: <a href="mailto:resoul99@web.de">resoul99@web.de</a><br>Telefon: <a href="tel:+4917676490249">+49 176 76490249</a></p></section><section class="panel"><h2>Steuerliche Angaben</h2><p>Kleinunternehmerin gemäß § 19 UStG.<br>Wirtschafts-Identifikationsnummer (W-IdNr.) gemäß § 139c AO: DE456669634</p></section><section class="panel"><h2>Verbraucherstreitbeilegung</h2><p>Ich bin nicht verpflichtet und nicht bereit, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p></section><section class="panel"><h2>Barrierefreiheit</h2><p>Als Kleinstunternehmen, das Dienstleistungen anbietet, ist ReSoul gemäß § 3 Abs. 3 Barrierefreiheitsstärkungsgesetz (BFSG) von den dort geregelten Barrierefreiheitsanforderungen an Dienstleistungen ausgenommen.</p></section>':'<p>Die Geschäftsanschrift ist noch nicht eingerichtet.</p>')+'<footer>© 2027 ReSoul · Johanna Hamann</footer></main></body></html>';
 return new Response(head?null:body,{status:address?200:503,headers});
}

function privacyPreview(env,head=false){
 const address=issuerAddress(env);
 const headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};
 const content="<section class=\"panel\"><h2>1. Verantwortliche</h2><p>Johanna Hamann · ReSoul<br>ADDRESS_PLACEHOLDER<br>Deutschland<br><a href=\"mailto:resoul99@web.de\">resoul99@web.de</a> · <a href=\"tel:+4917676490249\">+49 176 76490249</a></p></section><section class=\"panel\"><h2>2. Website und Sicherheit</h2><p>Cloudflare (Workers und D1) stellt meine Website und mein Buchungssystem bereit. Dabei werden technische Zugriffsdaten (z. B. IP-Adresse) und Buchungsdaten verarbeitet. Die Rechtsgrundlage für den sicheren Websitebetrieb ist Art. 6 Abs. 1 lit. f DSGVO; bei Buchungen gelten zusätzlich die nachstehenden Rechtsgrundlagen. Technisch notwendige Cookies dienen insbesondere der Sicherheit und dem geschützten Verwaltungszugang (§ 25 Abs. 2 Nr. 2 TDDDG). Im derzeitigen Website-Code sind keine Marketing- oder Analyse-Skripte eingebunden. Technische Zugriffsdaten werden nur so lange benötigt, wie dies für Auslieferung, Fehlerbehebung und IT-Sicherheit erforderlich ist.</p><p><a href=\"https://www.cloudflare.com/privacypolicy/\">Cloudflare: Datenschutz</a> · <a href=\"https://www.cloudflare.com/cloudflare-customer-dpa/\">Auftragsverarbeitung</a></p></section><section class=\"panel\"><h2>3. Buchungen, Analysen und Begleitung</h2><p>Kontakt-, Rechnungs-, Buchungs- und Zahlungsdaten sowie nötige Geburtsdaten (Datum, Uhrzeit, Ort) dienen der Buchung, Analyse, Terminvereinbarung und Leistungserbringung. Für astrologische Readings sind die Geburtsdaten erforderlich; bei 1:1-Sessions sind sie freiwillig. Ohne die benötigten Pflichtangaben kann ich die jeweilige Buchung bzw. Leistung nicht vollständig bearbeiten. Die Telefonnummer ist freiwillig. Bei einem Widerruf verarbeite ich Name, Vertragsbezug, Kontaktadresse und Eingangszeit zur Bearbeitung und zum Nachweis der Erklärung (Art. 6 Abs. 1 lit. b und c DSGVO; bei erforderlicher Rechtsverteidigung auch lit. f). Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, für gesetzliche Pflichten lit. c.</p><p>Für individuelle astrologische Analysen nutze ich digitale Berechnungsprogramme und unterstützende KI-Technologien. Die individuelle Interpretation, Ausarbeitung und abschließende Bewertung erfolgen durch mich persönlich. Für Horoskopberechnungen werden hierzu erforderliche Geburtsdaten an Astro-Seek (Tschechien) und AstroSchmid (Schweiz) übermittelt. <a href=\"https://de.astro-seek.com/terms-conditions\">Astro-Seek: Datenschutz</a> · <a href=\"https://www.astroschmid.ch/datenschutzerklaerung/\">AstroSchmid: Datenschutz</a>.</p><p>Für die unterstützende KI-Nutzung verwende ich ausschließlich astrologische Informationen ohne Personenbezug. Ich gebe keine personenbezogenen Kundendaten in KI-Dienste ein. Es finden keine ausschließlich automatisierten Entscheidungen mit rechtlicher oder vergleichbar erheblicher Wirkung statt.</p></section><section class=\"panel\"><h2>4. Zahlungsabwicklung</h2><p>Stripe verarbeitet Online-Zahlungen (E-Mail-Adresse, Buchungsreferenz, Produkt- und Preisdaten sowie Zahlungsdaten im Checkout). Ich erhalte die für Bestätigung und Abrechnung nötigen Zahlungsinformationen. Stripe verarbeitet Daten teils in meinem Auftrag und teils eigenverantwortlich, etwa zur Betrugsvermeidung. Rechtsgrundlage meiner Verarbeitung ist Art. 6 Abs. 1 lit. b und c DSGVO, für notwendige Sicherheitsmaßnahmen auch lit. f. <a href=\"https://stripe.com/de/privacy\">Stripe: Datenschutz</a> · <a href=\"https://stripe.com/legal/dpa\">Auftragsverarbeitung</a>.</p></section><section class=\"panel\"><h2>5. Kontakt und Übermittlung der Leistung</h2><p>Ich nutze WEB.DE (1&amp;1 Mail &amp; Media GmbH) für Kommunikation und Versand. Bei freiwilliger Nutzung von WhatsApp verarbeitet WhatsApp Ireland Limited Kommunikations- und technische Daten. E-Mail ist stets eine Alternative. Instagram ist extern verlinkt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO für vertragsbezogene und lit. f für sonstige Anfragen (Bearbeitung der Kommunikation). <a href=\"https://agb-server.web.de/datenschutz/\">WEB.DE: Datenschutz</a> · <a href=\"https://www.whatsapp.com/legal/privacy-policy-eea\">WhatsApp: Datenschutz</a> · <a href=\"https://privacycenter.instagram.com/policy/\">Instagram: Datenschutz</a>.</p></section><section class=\"panel\"><h2>6. Newsletter</h2><p>Der ReSoul-Newsletter enthält Bewusstseinsimpulse, astrologische Themen, Neuigkeiten und Angebote. Sobald die Anmeldung freigeschaltet ist, erfolgt der Versand nur nach freiwilliger Einwilligung und Bestätigung der E-Mail-Adresse (Double-Opt-in; Art. 6 Abs. 1 lit. a DSGVO). Für den Versand und den Nachweis der Einwilligung werden die E-Mail-Adresse sowie die Anmelde- und Bestätigungsdaten verarbeitet. Wenn du freiwillig deinen Vornamen angibst, nutzen wir ihn für die persönliche Anrede im Newsletter. Du kannst dich jederzeit über den Abmeldelink in jeder Newsletter-E-Mail oder per E-Mail an mich abmelden. Die Versanddaten werden nach Abmeldung gelöscht, soweit keine weitere Rechtsgrundlage für eine erforderliche Aufbewahrung besteht; erforderliche Einwilligungsnachweise können zur Rechtsverteidigung aufbewahrt werden. Eine personenbezogene Öffnungs- oder Klickmessung ist nicht vorgesehen. Die Anmeldedaten werden in Cloudflare D1 gespeichert und die E-Mails über WEB.DE versandt (siehe Abschnitte 2 und 5). Nicht bestätigte Anmeldungen werden nach 48 Stunden bei der nächsten Bereinigung gelöscht. Zur Missbrauchsvermeidung werden zeitlich begrenzte, pseudonymisierte Anmeldezähler verarbeitet.</p></section><section class=\"panel\"><h2>7. Speicherung und Löschung</h2><p>Mein eigenes Archiv fertiggestellter Kunden-PDFs speichere ich ausschließlich lokal auf meinem passwortgeschützten Handy, ohne Cloud-Sicherung. Beim vereinbarten Versand per E-Mail oder Messenger können dort versandbedingte Kopien verbleiben. Analysen, Geburtsdaten und Nachrichten werden nur zur Leistung, Nachbearbeitung und gegebenenfalls Anspruchsklärung aufbewahrt. Gesetzlich aufzubewahrende Geschäftsunterlagen werden davon getrennt behandelt. Für steuerliche Buchungsbelege gilt grundsätzlich eine Aufbewahrungsfrist von acht Jahren, für weitere Unterlagen gelten die jeweils einschlägigen gesetzlichen Fristen. Danach werden Daten gelöscht, soweit keine weitere rechtliche Grundlage besteht.</p></section><section class=\"panel\"><h2>8. Datenübermittlungen außerhalb des EWR</h2><p>Für die Schweiz besteht ein EU-Angemessenheitsbeschluss. Cloudflare, Stripe und WhatsApp können Daten außerhalb des EWR verarbeiten. Ihre verlinkten Datenschutz- und Vertragsunterlagen erläutern die Schutzmechanismen (Angemessenheitsbeschlüsse, soweit anwendbar, und EU-Standardvertragsklauseln). Informationen zu den konkret eingesetzten Garantien erhältst du auf Anfrage.</p></section><section class=\"panel\"><h2>9. Deine Rechte</h2><p>Nach Maßgabe der DSGVO hast du das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch gegen Verarbeitungen auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO. Eine erteilte Einwilligung kannst du jederzeit für die Zukunft widerrufen, ohne dass die Rechtmäßigkeit der vorherigen Verarbeitung berührt wird. Einer Verarbeitung für Direktwerbung kannst du jederzeit widersprechen. Du kannst dich bei einer Datenschutzaufsichtsbehörde beschweren, zum Beispiel bei der Landesbeauftragten für Datenschutz und Informationsfreiheit Nordrhein-Westfalen (<a href=\"https://www.ldi.nrw.de/\">ldi.nrw.de</a>).</p><p>Datenschutzanfragen: <a href=\"mailto:resoul99@web.de\">resoul99@web.de</a>.</p></section>";
 const body='<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Datenschutzerklärung | ReSoul</title><style>:root{color-scheme:dark;--gold:#edcc86;--cream:#f5ecdc;--muted:#bbc5d2;--line:#b99a5c55}*{box-sizing:border-box}body{margin:0;background:#091522;color:var(--cream);font:16px/1.65 Arial,sans-serif}main{max-width:760px;margin:auto;padding:36px 22px 60px}a{color:var(--gold);text-underline-offset:4px}a:focus-visible{outline:2px solid var(--gold);outline-offset:4px}.brand{font:30px Georgia,serif;color:var(--gold);margin-bottom:26px}h1,h2{font-family:Georgia,serif;font-weight:400;color:var(--gold);line-height:1.2}h1{font-size:clamp(34px,7vw,52px);margin:18px 0 30px}h2{font-size:24px;margin:0 0 10px}.panel{padding:24px;background:#142338;border:1px solid var(--line);border-radius:16px;margin:16px 0}address{font-style:normal}p{margin:0 0 14px}p:last-child{margin-bottom:0}footer{margin-top:30px;color:var(--muted);font-size:14px}</style></head><body><main><div class="brand">ReSoul</div><a href="/">Zurück zur Website</a><h1>Datenschutzerklärung</h1>'+(env.TEST_MODE==="true"?'<p class="panel"><strong>Geschützte Testansicht.</strong> Die Veröffentlichung für die Live-Website erfolgt erst nach der abschließenden technischen und rechtlichen Freigabe.</p>':"")+(address?content.replace("ADDRESS_PLACEHOLDER",adminEsc(address[0])+"<br>"+adminEsc(address[1])):'<p>Die Geschäftsanschrift ist noch nicht eingerichtet.</p>')+'<footer><a href="/impressum.html">Impressum</a> · ReSoul</footer></main></body></html>';
 return new Response(head?null:body,{status:address?200:503,headers});
}

function termsPreview(env,head=false){
 const address=issuerAddress(env);
 const headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};
 const content=contractTermsHtml;
 const body='<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AGB | ReSoul</title><style>:root{color-scheme:dark;--gold:#edcc86;--cream:#f5ecdc;--muted:#bbc5d2;--line:#b99a5c55}*{box-sizing:border-box}body{margin:0;background:#091522;color:var(--cream);font:16px/1.65 Arial,sans-serif}main{max-width:760px;margin:auto;padding:36px 22px 60px}a{color:var(--gold);text-underline-offset:4px}a:focus-visible{outline:2px solid var(--gold);outline-offset:4px}.brand{font:30px Georgia,serif;color:var(--gold);margin-bottom:26px}h1,h2{font-family:Georgia,serif;font-weight:400;color:var(--gold);line-height:1.2}h1{font-size:clamp(34px,7vw,52px);margin:18px 0 30px}h2{font-size:24px;margin:0 0 10px}.panel{padding:24px;background:#142338;border:1px solid var(--line);border-radius:16px;margin:16px 0}address{font-style:normal}p{margin:0 0 14px}p:last-child{margin-bottom:0}footer{margin-top:30px;color:var(--muted);font-size:14px}</style></head><body><main><div class="brand">ReSoul</div><a href="/">Zurück zur Website</a><h1>Allgemeine Geschäftsbedingungen</h1>'+(env.TEST_MODE==="true"?'<p class="panel"><strong>Geschützte Testansicht.</strong> Vertragsbedingungen vor Freigabe des Online-Checkouts. Widerrufsfunktion, Bestellbutton und Vertragsbestätigung müssen vor Veröffentlichung umgesetzt und geprüft werden.</p>':"")+(address?content.replace("ADDRESS_PLACEHOLDER",adminEsc(address[0])+", "+adminEsc(address[1])):'<p>Die Geschäftsanschrift ist noch nicht eingerichtet.</p>')+'<footer><a href="/impressum.html">Impressum</a> · <a href="/datenschutz.html">Datenschutz</a> · ReSoul</footer></main></body></html>';
 return new Response(head?null:body,{status:address?200:503,headers});
}

const withdrawalSchema="CREATE TABLE IF NOT EXISTS test_withdrawal_requests (id TEXT PRIMARY KEY, name TEXT NOT NULL, contract TEXT NOT NULL, email TEXT NOT NULL, received_at TEXT NOT NULL)";
const withdrawalHeaders={"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
function withdrawalPage(title,content,status=200,head=false){
 const html='<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+adminEsc(title)+' | ReSoul</title><style>:root{color-scheme:dark;--gold:#edcc86;--cream:#f5ecdc;--muted:#bbc5d2;--line:#b99a5c55}*{box-sizing:border-box}body{margin:0;background:#091522;color:var(--cream);font:16px/1.65 Arial,sans-serif}main{max-width:760px;margin:auto;padding:36px 22px 60px}a{color:var(--gold);text-underline-offset:4px}a:focus-visible{outline:2px solid var(--gold);outline-offset:4px}.brand{font:30px Georgia,serif;color:var(--gold);margin-bottom:26px}h1,h2{font-family:Georgia,serif;font-weight:400;color:var(--gold);line-height:1.2}h1{font-size:clamp(34px,7vw,52px);margin:18px 0 30px}h2{font-size:24px;margin:0 0 10px}.panel{padding:24px;background:#142338;border:1px solid var(--line);border-radius:16px;margin:16px 0}address{font-style:normal}p{margin:0 0 14px}p:last-child{margin-bottom:0}footer{margin-top:30px;color:var(--muted);font-size:14px}label{display:block;margin:16px 0 6px}input,textarea{width:100%;border:1px solid var(--line);border-radius:8px;background:#091522;color:var(--cream);padding:12px;font:inherit}button{background:var(--gold);color:#091522;border:0;border-radius:8px;font:inherit;font-weight:bold;padding:12px 20px;margin-top:20px;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style></head><body><main><div class="brand">ReSoul</div><a href="/">Zurück zur Website</a><h1>'+adminEsc(title)+'</h1>'+content+'<footer><a href="/impressum.html">Impressum</a> · <a href="/datenschutz.html">Datenschutz</a> · <a href="/agb.html">AGB</a></footer></main></body></html>';
 return new Response(head?null:html,{status,headers:withdrawalHeaders});
}
function withdrawalNotice(env,head=false){const address=issuerAddress(env);const content=env.TEST_MODE==="true"?contractWithdrawalHtml:contractWithdrawalHtml.replace(" Die Funktion befindet sich in dieser geschützten Umgebung noch im Testbetrieb.","");return withdrawalPage("Widerrufsbelehrung",address?(env.TEST_MODE==="true"?'<p class="panel">Geschützte Testansicht – noch nicht für echte Buchungen freigegeben.</p>':"")+content.replaceAll("ADDRESS_PLACEHOLDER",adminEsc(address[0])+", "+adminEsc(address[1])):'<p>Die Geschäftsanschrift ist noch nicht eingerichtet.</p>',address?200:503,head);}
function withdrawalForm(message="",status=200,head=false){return withdrawalPage("Vertrag widerrufen",'<p class="panel"><strong>Nur Testbetrieb.</strong> Verwende ausschließlich erfundene Daten und eine E-Mail-Adresse unter example.com. Es wird keine echte Buchung widerrufen, keine E-Mail versendet und keine Rückzahlung ausgelöst.</p>'+(message?'<p role="alert">'+adminEsc(message)+'</p>':'')+'<form class="panel" method="post" action="/vertrag-widerrufen"><label for="wd-name">Name</label><input id="wd-name" name="name" maxlength="120" required><label for="wd-contract">Welchen Vertrag möchtest du widerrufen?</label><textarea id="wd-contract" name="contract" maxlength="500" required placeholder="Test-Buchungsreferenz, Datum oder Angebot"></textarea><label for="wd-email">E-Mail-Adresse für die Eingangsbestätigung</label><input id="wd-email" name="email" type="email" maxlength="254" required placeholder="muster@example.com"><button type="submit">Widerruf bestätigen</button></form><p><a href="/widerruf.html">Widerrufsbelehrung und Musterformular</a></p>',status,head);}
async function withdrawalSubmit(req,env,url){
 if(env.TEST_MODE!=="true"||!env.BOOKINGS)return withdrawalForm("Der Testeingang ist nicht verfügbar.",503);
 if(req.headers.get("Origin")!==url.origin||!req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return withdrawalForm("Anfrage nicht erlaubt.",403);
 if(Number(req.headers.get("Content-Length")||0)>4096)return withdrawalForm("Anfrage zu groß.",413);
 const raw=await req.text();if(raw.length>4096)return withdrawalForm("Anfrage zu groß.",413);const p=new URLSearchParams(raw);
 const name=(p.get("name")||"").trim(),contract=(p.get("contract")||"").trim(),email=(p.get("email")||"").trim();
 if(!name||name.length>120||!contract||contract.length>500||email.length>254||!/^[^\s@]+@example\.com$/i.test(email))return withdrawalForm("Bitte ergänze alle Angaben und verwende ausschließlich eine Test-E-Mail unter example.com.",400);
 const id=crypto.randomUUID(),date=new Date().toISOString();
 try{await env.BOOKINGS.prepare(withdrawalSchema).run();await env.BOOKINGS.prepare("INSERT INTO test_withdrawal_requests (id,name,contract,email,received_at) VALUES (?,?,?,?,?)").bind(id,name,contract,email,date).run();}catch{return withdrawalForm("Der Testeingang konnte nicht gespeichert werden. Bitte versuche es erneut.",503);}
 const receipt="TEST-Eingangsbestätigung – keine echte Widerrufserklärung\nReferenz: "+id+"\nEingang (UTC): "+date+"\nName: "+name+"\nVertrag: "+contract+"\nE-Mail: "+email+"\nErklärung: Hiermit widerrufe ich den angegebenen Vertrag.\n";
 return withdrawalPage("Test-Widerruf eingegangen",'<section class="panel"><p>Deine simulierte Erklärung wurde im Testarchiv gespeichert. Eine echte E-Mail wurde nicht versendet.</p><pre>'+adminEsc(receipt)+'</pre><p><a download="ReSoul_TEST_Widerruf.txt" href="data:text/plain;charset=utf-8,'+encodeURIComponent(receipt)+'">Test-Eingangsbestätigung herunterladen</a></p></section><a href="/vertrag-widerrufen">Zurück</a>');
}
async function withdrawalAdmin(env){await env.BOOKINGS.prepare(withdrawalSchema).run();const r=await env.BOOKINGS.prepare("SELECT id,name,contract,email,received_at FROM test_withdrawal_requests ORDER BY received_at DESC LIMIT 100").all();const rows=(r.results||[]).map(x=>'<div class="order"><strong>'+adminEsc(x.name)+'</strong><p>'+adminEsc(x.contract)+'</p><p>'+adminEsc(x.email)+'</p><p class="label">'+adminEsc(x.received_at)+' UTC · '+adminEsc(x.id)+'</p></div>').join("");return adminResponse(adminLayout("Test-Widerrufe",'<p><a style="color:#edcc86" href="/verwaltung">Zurück zur Verwaltung</a></p><h1>Test-Widerrufe</h1><p class="notice">Die letzten 100 simulierten Erklärungen. Es werden keine Rückzahlungen ausgeführt und keine echten Buchungen verändert.</p>'+(rows||'<p class="muted">Noch keine Test-Widerrufe vorhanden.</p>')));}


// Public release requires the explicit flags; the same allowlist protects the owner preview.
// Checkout is enabled independently, and only on a usable public site.
async function publicLiveSiteReady(env){
 if(env.TEST_MODE!=="false"||env.LIVE_SITE_ENABLED!=="true"||env.LIVE_WITHDRAWAL_ENABLED!=="true"||env.APP_ORIGIN!=="https://re-soul.de"||!env.ASSETS||typeof env.ADMIN_PASSWORD!=="string"||env.ADMIN_PASSWORD.length<20||!issuerAddress(env)||!env.WEBDE_APP_PASSWORD)return false;
 return isolatedLiveDB(env);
}
// Newsletter registration may be exercised by the authenticated owner before public launch.
async function newsletterSignupReady(req,env){
 if(env.TEST_MODE!=="false"||new URL(req.url).origin!==env.APP_ORIGIN)return false;
 try{
  if(await publicLiveSiteReady(env))return true;
  return typeof env.ADMIN_PASSWORD==="string"&&env.ADMIN_PASSWORD.length>=20&&!!env.WEBDE_APP_PASSWORD&&await isolatedLiveDB(env)&&!!await adminSession(req,env);
 }catch{return false;}
}
async function ownerLivePreview(req,env,url){
 const get=["GET","HEAD"].includes(req.method),head=req.method==="HEAD";
 const preparation=()=>new Response(head?null:"ReSoul – in Vorbereitung.",{headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}});
 if(!get)return new Response("Noch nicht freigeschaltet.",{status:503,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}});
 let publicRelease=false;
 try{
  publicRelease=await publicLiveSiteReady(env);
  if(!publicRelease&&(!env.ASSETS||!env.ADMIN_PASSWORD||!await isolatedLiveDB(env)||!await adminSession(req,env)))return preparation();
 }catch{return preparation();}
 if(publicRelease&&url.origin!==env.APP_ORIGIN)return new Response(null,{status:308,headers:{Location:env.APP_ORIGIN+url.pathname+url.search,"Cache-Control":"no-store"}});
 if(["/impressum","/impressum.html"].includes(url.pathname))return imprintPreview(env,head);
 if(["/datenschutz","/datenschutz.html"].includes(url.pathname))return privacyPreview(env,head);
 if(["/agb","/agb.html"].includes(url.pathname))return termsPreview(env,head);
 if(["/widerruf","/widerruf.html"].includes(url.pathname))return withdrawalNotice(env,head);
 if(url.pathname==="/vertrag-widerrufen")return liveWithdrawalForm(withdrawalPage,{preview:true,head});
 const allowed=new Set(["/","/index.html","/index","/essenz-reading.html","/essenz-reading","/vertiefungsreading.html","/vertiefungsreading","/monatsausblick.html","/monatsausblick","/jahreskompass.html","/jahreskompass","/session.html","/session","/buchung.html","/buchung","/buchungsbestaetigung.html","/buchungsbestaetigung","/booking.js","/images/community.png","/images/hero-backround.png","/images/resoul-logo-neu.png","/images/johanna.webp","/images/essenz-reading.webp","/images/vertiefungsreading.webp","/images/monatsausblick.webp","/images/session.webp","/geburtshoroskop.html","/geburtshoroskop","/chart/astronomy.js","/chart/timezone.js","/chart/core.js","/chart/rechner.js","/chart/rechner.css","/chart/timezone-LICENSE.txt","/chart/geonames-LICENSE.txt"]);
 if(!allowed.has(url.pathname)&&!/^\/chart\/cities-(?:[a-z]|other)\.json\.gz$/.test(url.pathname))return new Response("Nicht gefunden.",{status:404,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}});
 const assetUrl=new URL(url);if(assetUrl.pathname==="/")assetUrl.pathname="/index.html";else if(!assetUrl.pathname.includes("."))assetUrl.pathname+=".html";
 const response=await env.ASSETS.fetch(new Request(assetUrl,req));
 const headers=new Headers(response.headers);
 const transactional=/^\/buchung(?:\.html)?$|^\/buchungsbestaetigung(?:\.html)?$/.test(url.pathname);
 if(!publicRelease||transactional)headers.set("X-Robots-Tag","noindex, nofollow");else headers.delete("X-Robots-Tag");
 headers.set("Cache-Control",publicRelease&&!transactional?"no-cache":"private, no-store");headers.set("X-Content-Type-Options","nosniff");
 if(transactional)headers.set("Referrer-Policy","no-referrer");
 return new Response(head?null:response.body,{status:response.status,headers});
}

export default {async scheduled(event,env,ctx){ctx.waitUntil(newsletterTick(env,{connect,siteReady:publicLiveSiteReady,isolated:isolatedLiveDB}));},async fetch(req,env,ctx){
 const url=new URL(req.url);
 if(env.TEST_MODE==="true"&&!(url.pathname==="/api/stripe-webhook"&&req.method==="POST")){
  if(typeof env.TEST_ACCESS_PASSWORD!=="string"||env.TEST_ACCESS_PASSWORD.length<16)return new Response("Testzugang ist noch nicht konfiguriert. Bitte das Secret TEST_ACCESS_PASSWORD im Test-Worker prüfen.",{status:503,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Content-Type":"text/plain; charset=utf-8"}});
  if(!testAccess(req,env))return testAuthResponse();
 }
 if(env.TEST_MODE==="true"&&["/impressum","/impressum.html"].includes(url.pathname)&&["GET","HEAD"].includes(req.method))return imprintPreview(env,req.method==="HEAD");
 if(env.TEST_MODE==="true"&&["/datenschutz","/datenschutz.html"].includes(url.pathname)&&["GET","HEAD"].includes(req.method))return privacyPreview(env,req.method==="HEAD");
 if(env.TEST_MODE==="true"&&["/agb","/agb.html"].includes(url.pathname)&&["GET","HEAD"].includes(req.method))return termsPreview(env,req.method==="HEAD");
 if(env.TEST_MODE==="true"&&["/widerruf","/widerruf.html"].includes(url.pathname)&&["GET","HEAD"].includes(req.method))return withdrawalNotice(env,req.method==="HEAD");
 if(env.TEST_MODE==="true"&&url.pathname==="/vertrag-widerrufen"){if(["GET","HEAD"].includes(req.method))return withdrawalForm("",200,req.method==="HEAD");if(req.method==="POST")return withdrawalSubmit(req,env,url);}
 if(url.pathname==="/verwaltung"||url.pathname.startsWith("/verwaltung/"))return adminRoute(req,env,url);
 if(url.pathname==="/api/booking-status"&&req.method==="GET")return json({enabled:enabled(env)||(liveBookingEnabled(env)&&await publicLiveSiteReady(env)),testMode:env.TEST_MODE==="true",yearPriceConfigured:/^price_[A-Za-z0-9_]+$/.test(env.STRIPE_PRICE_JAHRESKOMPASS||""),monthlyPeriod:env.TEST_MODE==="false"?monthlyPeriod():null,billingAddressEnabled:billingEnabled(env)||env.TEST_MODE==="false",...(["true","false"].includes(env.TEST_MODE)?{legalVersion:env.LEGAL_VERSION||null,consentVersion:serviceConsentVersion}:{})});
 if(url.pathname==="/api/checkout"&&req.method==="POST"){
  if(env.TEST_MODE==="false"&&!await publicLiveSiteReady(env))return json({error:"Die Online-Buchung wird für den Launch vorbereitet."},503);
  return checkout(req,env);
 }
 if(url.pathname==="/api/confirmation"&&req.method==="POST")return confirmation(req,env);
 if(url.pathname==="/api/stripe-webhook"&&req.method==="POST")return webhook(req,env,ctx);
 if(env.TEST_MODE==="false"&&url.pathname==="/api/newsletter-status"&&req.method==="GET")return json({enabled:await newsletterStatus(env,{siteReady:e=>newsletterSignupReady(req,e)})});
 if(env.TEST_MODE==="false"&&url.pathname.startsWith("/newsletter/")){try{return await newsletterPublic(req,env,url,{connect,siteReady:e=>newsletterSignupReady(req,e),isolated:isolatedLiveDB});}catch{return json({error:"Newsletter vorübergehend nicht verfügbar."},503);}}
 if(url.pathname.startsWith("/api/"))return json({error:"Not found"},404);
 if(env.TEST_MODE==="false"){
  if(env.LIVE_WITHDRAWAL_ENABLED==="true"&&url.pathname==="/vertrag-widerrufen")return liveWithdrawalRoute(req,env,{page:withdrawalPage,connect,isolatedLiveDB});
  if(env.LIVE_WITHDRAWAL_ENABLED==="true"&&["GET","HEAD"].includes(req.method)&&await isolatedLiveDB(env)){
   if(["/widerruf","/widerruf.html"].includes(url.pathname))return withdrawalNotice(env,req.method==="HEAD");
   if(["/datenschutz","/datenschutz.html"].includes(url.pathname))return privacyPreview(env,req.method==="HEAD");
   if(["/impressum","/impressum.html"].includes(url.pathname))return imprintPreview(env,req.method==="HEAD");
   if(["/agb","/agb.html"].includes(url.pathname))return termsPreview(env,req.method==="HEAD");
  }
  return ownerLivePreview(req,env,url);
 }
 if(env.TEST_MODE!=="true")return new Response("Nicht verfügbar.",{status:503});
 const response=await env.ASSETS.fetch(req);
 if(env.TEST_MODE!=="true")return response;
 const headers=new Headers(response.headers);headers.set("X-Robots-Tag","noindex, nofollow");headers.set("Cache-Control","private, no-store");return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}};









