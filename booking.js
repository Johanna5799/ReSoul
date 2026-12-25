(() => {
  const offers={essenz:{name:"Essenz-Reading",price:"177 €",birth:true},vertiefung:{name:"Vertiefungsreading",price:"204 €",birth:true},session:{name:"1:1-Session",price:"188 €",birth:false},monatsausblick:{name:"Monatsausblick",price:"55 €",birth:true}};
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
  fields.forEach(x=>{x.required=!optional;x.disabled=optional&&x.id==="known";});
  if(key==="essenz"||key==="vertiefung"){
    document.querySelector("#birth-note").textContent="Du kannst deine genaue oder ungefähre Geburtsuhrzeit eintragen.";
    document.querySelector('label[for="time"]').textContent="Geburtsuhrzeit (genau oder ungefähr) *";
    const known=document.querySelector("#known");
    known.required=false;known.disabled=true;known.closest("label").hidden=true;
  }
  if(optional){
    document.querySelector("#birth-heading").textContent="Deine Geburtsdaten (freiwillig)";
    document.querySelector("#birth-note").textContent="Wenn du möchtest, kannst du mir deine Geburtsdaten bereits bei der Buchung mitteilen. So kann ich dein Geburtshoroskop bei Bedarf in unsere Begegnung einbeziehen.";
    document.querySelector('label[for="date"]').textContent="Geburtsdatum";
    document.querySelector('label[for="time"]').textContent="Geburtsuhrzeit";
    document.querySelector('label[for="place"]').textContent="Geburtsort und Land";
    document.querySelector("#known").closest("label").hidden=true;
  }
  let ready=false,busy=false,testVersion=null,consentVersion=null;
  const early=document.querySelector("#start-early"),ack=document.querySelector("#start-ack"),ackLabel=document.querySelector("#start-ack-label");
  const syncStart=()=>{ackLabel.hidden=!early.checked;ack.disabled=!early.checked;ack.required=early.checked;if(!early.checked)ack.checked=false;};
  syncStart();
  const update=()=>{pay.disabled=!(ready&&form.checkValidity()&&!busy);};
  form.addEventListener("input",update);form.addEventListener("change",()=>{syncStart();update();});
  fetch("/api/booking-status",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{
    // Live checkout intentionally gated pending legal and deployment configuration.
    if(d?.testMode===true){const fixture=document.querySelector("#test-fixture");fixture.hidden=false;fixture.disabled=false;document.querySelector("#test-confirm").required=true;testVersion=d.legalVersion;consentVersion=d.consentVersion;pay.textContent="Weiter zur Testzahlung";}
    if(d?.billingAddressEnabled===true){document.querySelector("#legacy-name").hidden=true;document.querySelector("#name").disabled=true;for(const id of ["billing-names","billing-address"]){const f=document.querySelector("#"+id);f.hidden=false;f.disabled=false;}}
    ready=d?.testMode===true&&d?.enabled===true&&testVersion==="test-only-2026-12-18"&&consentVersion==="service-start-2026-12-25-v1";
    if(ready)document.querySelector("#readiness").hidden=true;
    update();
  }).catch(()=>update());
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(!ready||busy||!form.reportValidity())return;
    busy=true;update();status.textContent="Deine Buchung wird vorbereitet …";
    const data=Object.fromEntries(new FormData(form));data.offer=key;data.birthConfirmed=document.querySelector("#known").checked;data.termsAccepted=document.querySelector("#terms-accept").checked;data.testConfirmed=document.querySelector("#test-confirm").checked;data.earlyStart=early.checked;data.startAck=ack.checked;data.consentVersion=consentVersion;data.legalVersion=testVersion;
    try{
      const response=await fetch("/api/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const result=await response.json();if(!response.ok||!result.url)throw Error(result.error||"Bitte versuche es erneut.");
      const destination=new URL(result.url);if(destination.protocol!=="https:"||destination.hostname!=="checkout.stripe.com")throw Error("Zahlungsseite konnte nicht geprüft werden.");
      location.assign(destination.href);
    }catch(err){status.textContent=err.message;busy=false;update();}
  });
})();