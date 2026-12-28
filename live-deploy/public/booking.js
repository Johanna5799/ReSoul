(() => {
  const offers={essenz:{name:"Essenz-Reading",price:"177 €",birth:true},vertiefung:{name:"Vertiefungsreading",price:"204 €",birth:true},session:{name:"1:1-Session",price:"188 €",birth:false},monatsausblick:{name:"Monatsausblick",price:"55 €",birth:true},jahreskompass:{name:"Jahreskompass",price:"199 €",birth:true}};
  const key=new URLSearchParams(location.search).get("angebot");
  const form=document.querySelector("#booking"), pay=document.querySelector("#pay"), status=document.querySelector("#status");
  const offer=Object.hasOwn(offers,key)?offers[key]:null;
  if(!offer){document.querySelector("#offer-name").textContent="Bitte wähle ein Angebot.";form.hidden=true;return;}
  document.querySelector("#offer-name").textContent=offer.name;
  document.querySelector("#offer-price").textContent=offer.price;
  const birth=document.querySelector("#birth"), fields=[...birth.querySelectorAll("input")];
  const now=new Date(),dateField=document.querySelector("#date");dateField.min="1900-01-01";dateField.max=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
  const optional=key==="session";
  birth.hidden=false;
  fields.forEach(x=>{x.required=!optional;});
  if(key==="essenz"||key==="vertiefung"){
    document.querySelector("#birth-note").textContent="Du kannst deine genaue oder ungefähre Geburtsuhrzeit eintragen.";
    document.querySelector('label[for="time"]').textContent="Geburtsuhrzeit (genau oder ungefähr) *";
  }
  if(key==="jahreskompass"){
    document.querySelector("#birth-note").textContent="Für deinen Jahreskompass benötige ich deine genaue Geburtsuhrzeit. Falls du sie nicht kennst, kläre sie bitte vor deiner Buchung. Weitere Angaben zum Solarhoroskop klären wir bei Bedarf persönlich.";
  }
  if(optional){
    document.querySelector("#birth-heading").textContent="Deine Geburtsdaten (freiwillig)";
    document.querySelector("#birth-note").textContent="Wenn du möchtest, kannst du mir deine Geburtsdaten bereits bei der Buchung mitteilen. So kann ich dein Geburtshoroskop bei Bedarf in unsere Begegnung einbeziehen.";
    document.querySelector('label[for="date"]').textContent="Geburtsdatum";
    document.querySelector('label[for="time"]').textContent="Geburtsuhrzeit";
    document.querySelector('label[for="place"]').textContent="Geburtsort und Land";
  }
  let ready=false,busy=false,legalVersion=null,consentVersion=null,readingMonth=null;
  const monthBox=document.querySelector("#reading-month-box"),monthValue=document.querySelector("#reading-month-value");
  if(key==="monatsausblick")monthBox.hidden=false;
  const startNow=document.querySelector("#start-now");
  const update=()=>{pay.disabled=!(ready&&form.checkValidity()&&!busy);};
  form.addEventListener("input",update);form.addEventListener("change",update);
  fetch("/api/booking-status",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{
    legalVersion=d?.legalVersion;consentVersion=d?.consentVersion;
    if(key==="monatsausblick"&&d?.monthlyPeriod?.key&&d?.monthlyPeriod?.label){readingMonth=d.monthlyPeriod.key;monthValue.textContent=d.monthlyPeriod.label;}
    if(d?.testMode===false&&d?.enabled!==true)document.querySelector("#readiness").textContent="Geschützte Vorschau – noch keine Buchung oder Zahlung möglich.";
    if(key==="jahreskompass"&&d?.enabled===true&&d?.yearPriceConfigured!==true)document.querySelector("#readiness").textContent="Die Online-Buchung für den Jahreskompass wird vorbereitet. Bei Fragen kontaktiere ReSoul.";
    if(d?.billingAddressEnabled===true){document.querySelector("#legacy-name").hidden=true;document.querySelector("#name").disabled=true;for(const id of ["billing-names","billing-address"]){const f=document.querySelector("#"+id);f.hidden=false;f.disabled=false;}}
    ready=d?.testMode===false&&d?.enabled===true&&legalVersion==="live-2027-01-01-v2"&&consentVersion==="service-start-2026-12-26-v8"&&(key!=="monatsausblick"||!!readingMonth)&&(key!=="jahreskompass"||d?.yearPriceConfigured===true);
    if(ready)document.querySelector("#readiness").hidden=true;
    update();
  }).catch(()=>update());
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(!ready||busy||!form.reportValidity())return;
    busy=true;update();status.textContent="Deine Buchung wird vorbereitet …";
    const data=Object.fromEntries(new FormData(form));data.offer=key;if(key==="monatsausblick")data.readingMonth=readingMonth;data.earlyStart=startNow.checked;data.startAck=startNow.checked;data.startChoice=startNow.checked?"early":"wait";delete data.startNow;data.consentVersion=consentVersion;data.legalVersion=legalVersion;
    try{
      const response=await fetch("/api/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const result=await response.json();if(!response.ok||!result.url)throw Error(result.error||"Bitte versuche es erneut.");
      const destination=new URL(result.url);if(destination.protocol!=="https:"||destination.hostname!=="checkout.stripe.com")throw Error("Zahlungsseite konnte nicht geprüft werden.");
      location.assign(destination.href);
    }catch(err){status.textContent=err.message;busy=false;update();}
  });
})();