"use strict";
(()=>{
const C=window.ReSoulChart,$=id=>document.getElementById(id), E=(tag,cls,txt)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(txt!==undefined)a.textContent=txt;return a;};
const ns="http://www.w3.org/2000/svg";
const S=(tag,attrs,txt)=>{const a=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,v);if(txt!==undefined)a.textContent=txt;return a};
const normalize=s=>s.toLowerCase().replace(/ß/g,"ss").normalize("NFKD").replace(/\p{M}/gu,"").trim();
const displayCountry=typeof Intl.DisplayNames==="function"?new Intl.DisplayNames(["de"],{type:"region"}):null;
const country=c=>{try{return displayCountry?.of(c)||c;}catch{return c;}};
const regionName=s=>({"North Rhine-Westphalia":"Nordrhein-Westfalen","Bavaria":"Bayern","Lower Saxony":"Niedersachsen","Hesse":"Hessen","Saxony":"Sachsen","Thuringia":"Thüringen","Rhineland-Palatinate":"Rheinland-Pfalz","Saxony-Anhalt":"Sachsen-Anhalt","Mecklenburg-Vorpommern":"Mecklenburg-Vorpommern","Baden-Wurttemberg":"Baden-Württemberg"}[s]||s);
const cache=new Map();
let place=null,searchId=0,ambiguousKey="";
const errors=s=>{$("error").textContent=s||"";};
function clearAmbiguous(){ambiguousKey="";$("ambiguous").hidden=true;$("time-choice").replaceChildren(E("option",null,"Bitte auswählen"));}
function validZone(zone){try{new Intl.DateTimeFormat("de-DE",{timeZone:zone});return !!zone;}catch{return false;}}
function selected(p){
 place=p;$("birthplace").value=p.name;$("lat").value=p.lat;$("lon").value=p.lon;$("zone").value=p.zone;
 $("place-results").replaceChildren();$("selected-place").textContent=p.label+" · "+p.zone;
 clearAmbiguous();errors("");
}
async function loadCities(bucket){
 if(cache.has(bucket))return cache.get(bucket);
 const res=await fetch("/chart/cities-"+bucket+".json.gz",{credentials:"same-origin"});
 if(!res.ok)throw Error("Ortsdaten nicht verfügbar.");
 let data;
 // Static hosts may serve the compressed bytes or transparently decompress them.
 const b=await res.arrayBuffer(),bytes=new Uint8Array(b);
 if(bytes[0]===31&&bytes[1]===139){
  if(typeof DecompressionStream==="undefined")throw Error("Dein Browser unterstützt die Ortsuche nicht. Nutze bitte Koordinaten.");
  data=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
 }else data=JSON.parse(new TextDecoder().decode(b));
 cache.set(bucket,data);return data;
}
async function search(){
 const term=normalize($("birthplace").value),id=++searchId;
 errors("");$("place-results").replaceChildren();if(term.length<2){$("place-results").append(E("p","muted","Bitte mindestens zwei Buchstaben eingeben."));return;}
 $("search-place").disabled=true;$("place-results").append(E("p","muted","Orte werden gesucht …"));
 try{
  const bucket=/^[a-z]/.test(term)?term[0]:"other",data=await loadCities(bucket);
  if(id!==searchId)return;
  const matches=data.filter(r=>normalize(r[0]).startsWith(term));
  matches.sort((a,b)=>{const x=normalize(a[0]),y=normalize(b[0]);return Number(y===term)-Number(x===term)||Number(["DE","AT","CH"].includes(b[1]))-Number(["DE","AT","CH"].includes(a[1]))||x.localeCompare(y,"de");});
  $("place-results").replaceChildren();
  for(const [name,cc,region,lat,lon] of matches.slice(0,30)){
   const btn=E("button","place-option");btn.type="button";btn.append(E("span",null,name),E("small",null,[regionName(region),country(cc)].filter(Boolean).join(" · ")));
   btn.addEventListener("click",()=>{try{selected({name,label:[name,regionName(region),country(cc)].filter(Boolean).join(", "),lat,lon,zone:window.tzlookup(lat,lon)});}catch{errors("Die Zeitzone konnte nicht ermittelt werden. Bitte nutze die manuelle Eingabe.");}});$("place-results").append(btn);
  }
  if(!matches.length)$("place-results").append(E("p","muted","Kein Ort gefunden. Prüfe die Schreibweise oder nutze die Koordinaten."));
  else if(matches.length>30)$("place-results").append(E("p","muted","Weitere Treffer: bitte den Ortsnamen genauer eingeben."));
 }catch(e){if(id===searchId){$("place-results").replaceChildren(E("p","muted",e.message||"Die Ortsuche ist gerade nicht verfügbar."));}}
 finally{$("search-place").disabled=false;}
}
$("search-place").addEventListener("click",search);
$("birthplace").addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();search();}});
$("birthplace").addEventListener("input",()=>{++searchId;place=null;$("selected-place").textContent="";$("place-results").replaceChildren();$("lat").value="";$("lon").value="";$("zone").value="";clearAmbiguous();});
$("manual-place").addEventListener("click",()=>{
 const lat=Number($("lat").value),lon=Number($("lon").value);
 if(!$("lat").value||!$("lon").value||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180){errors("Bitte gib gültige Koordinaten ein.");return;}
 try{const requested=$("zone").value.trim(),zone=requested&&validZone(requested)?requested:window.tzlookup(lat,lon);selected({name:$("birthplace").value.trim()||"Manueller Geburtsort",label:$("birthplace").value.trim()||"Manuell gewählter Geburtsort",lat,lon,zone});}catch{errors("Bitte prüfe die Koordinaten und Zeitzone.");}
});
for(const id of ["birthday","birthtime","zone","lat","lon"])$(id).addEventListener("input",()=>{clearAmbiguous();errors("");});
$("unknown-time").addEventListener("change",()=>{$("birthtime").disabled=$("unknown-time").checked;$("birthtime").required=!$("unknown-time").checked;clearAmbiguous();});
const now=new Date();$("birthday").max=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
const sun=[
  "Du findest zu dir, indem du den ersten Schritt machst und eigene Erfahrungen sammelst. Wenn du dich ständig an fremden Entscheidungen orientierst, kann deine Energie in Ungeduld umschlagen. Deine Stärke liegt darin, aus einem inneren Impuls bewusst eine Handlung zu machen.",
  "Du entfaltest dich über Beständigkeit, Genuss und das, was du aus eigener Kraft aufbaust. Veränderungen können dich herausfordern, wenn sie das berühren, was dir Sicherheit gibt. Die Frage ist, ob du an etwas festhältst, weil es dir entspricht oder weil es vertraut ist.",
  "Du entwickelst dein Selbstverständnis durch Neugier, Austausch und das Verknüpfen von Informationen. Wenn vieles gleichzeitig interessant ist, kann es schwerfallen, einer Richtung treu zu bleiben. Deine Stärke wächst, wenn du aus all deinen Erkenntnissen eine eigene Haltung formst.",
  "Dein Selbstbild ist oft eng mit Zugehörigkeit, Erinnerungen und emotionaler Verbundenheit verknüpft. Du kannst lange an Menschen oder Situationen festhalten, die dir einmal Geborgenheit gegeben haben. Wachstum bedeutet, dir selbst ein Zuhause zu sein, statt dafür von der Verfügbarkeit anderer abhängig zu werden.",
  "Du willst etwas von dir selbst in die Welt bringen – nicht nur dazugehören, sondern lebendig sein und deinen eigenen Ausdruck finden. Wenn Anerkennung ausbleibt, kann Selbstzweifel entstehen. Dein inneres Feuer wird unabhängiger, wenn du dich zeigst, weil es dir entspricht, nicht weil jemand applaudiert.",
  "Du findest Sinn darin, Dinge zu verstehen, zu ordnen und konkret zu verbessern. Dabei kannst du deinen eigenen Wert schnell daran messen, wie nützlich du bist oder wie fehlerfrei du etwas erledigst. Deine Stärke ist Urteilsvermögen, nicht die Pflicht, alles und jeden zu optimieren.",
  "Du entwickelst dein Selbstverständnis im Austausch mit anderen. Du erkennst Gegensätze und kannst zwischen Perspektiven vermitteln, doch manchmal verliert deine eigene Position dabei an Kontur. Eine stimmige Verbindung verlangt nicht, dass du aufhörst, zu wissen, was du willst.",
  "Du suchst Wahrheit hinter dem Sichtbaren und möchtest verstehen, was Menschen und Situationen wirklich bewegt. Du kannst dich tief auf Erfahrungen einlassen, die dein bisheriges Selbstbild verändern. Deine Entwicklung liegt darin, Intensität bewusst zu nutzen, ohne aus Angst vor Verletzlichkeit alles kontrollieren zu müssen.",
  "Du entwickelst dich, indem du deinen Horizont erweiterst und Erfahrungen in einen größeren Zusammenhang stellst. Überzeugungen geben dir Richtung, können dich aber auch festlegen. Deine Stärke liegt darin, nach Wahrheit zu suchen, ohne jede neue Erkenntnis zur einzigen Wahrheit zu machen.",
  "Du definierst dich häufig über Eigenverantwortung, Ausdauer und das, was du langfristig verwirklichst. Du kannst viel tragen, ohne deine Erschöpfung sofort ernst zu nehmen. Entwicklung bedeutet, Verantwortung bewusst zu wählen, statt den eigenen Wert an deiner Belastbarkeit zu messen.",
  "Du findest zu dir, indem du Konventionen hinterfragst und eine eigene Sicht auf das Leben entwickelst. Du kannst dich von Gruppen distanzieren, wenn sie deine Individualität einengen. Deine Unabhängigkeit wird tragfähiger, wenn du Anderssein nicht als Abgrenzung brauchst, sondern als authentischen Ausdruck lebst.",
  "Du entwickelst dein Selbstverständnis über Empfindsamkeit, innere Bilder und die Suche nach tieferem Sinn. Wenn du dich stark mit anderen verbunden fühlst, können deine eigenen Wünsche undeutlich werden. Deine Sensibilität braucht eine klare Unterscheidung zwischen Mitgefühl und Selbstaufgabe."
];
const moon=[
  "Deine Gefühle können schnell und unmittelbar aufsteigen. Wenn du dich übergangen oder eingeschränkt fühlst, entsteht oft zuerst ein Handlungsimpuls – bevor du die Verletzung darunter benennen kannst. Bewegung kann dir helfen, Klarheit zu gewinnen; eine Reaktion muss nicht immer sofort zur Entscheidung werden.",
  "Emotionale Sicherheit entsteht für dich über Beständigkeit, Vertrautheit und körperliches Wohlbefinden. Unerwartete Veränderungen brauchen Zeit, bis sie sich innerlich setzen. Du darfst prüfen, ob du gerade Ruhe brauchst oder an einer Situation festhältst, obwohl sie dir längst nicht mehr guttut.",
  "Du verarbeitest Gefühle häufig, indem du darüber nachdenkst, sprichst oder verschiedene Erklärungen suchst. Das kann Abstand schaffen, ohne dass das Gefühl selbst schon verarbeitet ist. Manchmal hilft es dir, nicht nach der richtigen Erklärung, sondern nach deinem tatsächlichen Bedürfnis zu fragen.",
  "Nähe, emotionale Verlässlichkeit und das Gefühl, willkommen zu sein, geben dir Halt. Du kannst auf Veränderungen im Verhalten vertrauter Menschen besonders empfindlich reagieren. Nicht jede Stimmung im Außen sagt etwas über eure Verbindung aus – deine eigene innere Sicherheit darf unabhängig davon wachsen.",
  "Du brauchst emotionale Wärme und das Gefühl, dass deine Zuneigung wirklich erwidert wird. Wenn du dich übersehen fühlst, kann Stolz die eigentliche Verletzlichkeit verdecken. Sag dir ehrlich, ob du gerade Anerkennung suchst oder einen Menschen brauchst, der dir aufrichtig begegnet.",
  "Bei emotionaler Unruhe suchst du häufig nach Ursachen, Ordnung und etwas, das du konkret tun kannst. Unlösbare Situationen können dich deshalb besonders beschäftigen. Du musst nicht jedes Gefühl analysieren oder rechtfertigen, bevor du ihm Raum gibst.",
  "Du findest emotionale Sicherheit in Ausgewogenheit und einem respektvollen Miteinander. Spannungen können dich dazu bewegen, dich zunächst anzupassen oder deine eigene Reaktion zurückzustellen. Frieden entsteht nicht allein durch das Ende eines Konflikts, sondern auch dadurch, dass deine Bedürfnisse darin Platz haben.",
  "Du brauchst emotionale Ehrlichkeit und Vertrauen, bevor du dich wirklich öffnest. Wenn eine Verbindung unsicher wird, können intensive Gefühle und der Wunsch nach Kontrolle aufkommen. Es hilft dir zu unterscheiden, ob du eine tatsächliche Grenzüberschreitung wahrnimmst oder ob eine alte Befürchtung aktiviert wird.",
  "Du verarbeitest Belastungen oft, indem du Abstand gewinnst, dich bewegst oder nach einer größeren Bedeutung suchst. Das kann dir Hoffnung geben, aber auch schwierige Gefühle überspringen. Du musst eine Erfahrung nicht sofort ins Positive wenden, um weitergehen zu können.",
  "Emotionale Sicherheit entsteht für dich häufig über Selbstständigkeit und Verlässlichkeit. Du kannst weiter funktionieren, obwohl du Nähe, Ruhe oder Unterstützung brauchst. Gefühle anzuerkennen, bevor sie dich überfordern, ist keine Schwäche, sondern ein Teil bewusster Selbstverantwortung.",
  "Du brauchst emotionale Freiheit und Raum, um deine Erlebnisse aus einer gewissen Distanz zu betrachten. Wenn Gefühle zu intensiv werden, kann dein Denken die Führung übernehmen. Du darfst Nähe zulassen, ohne deine Unabhängigkeit aufzugeben, und Abstand nehmen, ohne dich innerlich ganz zu verschließen.",
  "Du kannst atmosphärische Veränderungen und emotionale Zwischentöne sehr stark wahrnehmen. Dadurch ist nicht immer sofort klar, welches Gefühl aus dir selbst kommt und welches du in einer Begegnung aufnimmst. Rückzug und klare Grenzen können dir helfen, deiner eigenen Wahrnehmung wieder näherzukommen."
];
const asc=[
  "In neue Situationen gehst du häufig mit einem spontanen Impuls hinein. Andere können dich als direkt und durchsetzungsfähig erleben, noch bevor sie deine empfindsameren Seiten kennenlernen. Deine erste Reaktion muss nicht deine endgültige Haltung sein – du darfst zwischen Impuls und Handlung wählen.",
  "Du begegnest Neuem häufig über Beobachtung, Sinneseindrücke und deinen eigenen Rhythmus. Andere können dich als ruhig oder unbeirrbar erleben; Druck macht dich eher widerständig als schneller. Deine Beständigkeit bleibt eine Stärke, wenn du offen dafür bist, deinen ersten Eindruck zu verändern.",
  "Du erschließt dir neue Situationen häufig durch Fragen, Gespräche und gedankliche Verknüpfungen. Andere erleben dich dadurch oft als offen und vielseitig, auch wenn sie noch wenig über dein Inneres wissen. Nicht jeder Austausch muss sofort vertieft werden; du darfst bewusst entscheiden, wo deine Aufmerksamkeit bleibt.",
  "Du erfasst neue Umgebungen häufig zunächst über ihre Atmosphäre und das Gefühl von Sicherheit. Andere erleben dich möglicherweise als warm oder vorsichtig, lange bevor du wirklich Vertrauen gefasst hast. Deine Offenheit darf mit Grenzen einhergehen, statt davon abzuhängen, wie zugänglich dein Gegenüber ist.",
  "Dein erster Zugang zur Welt kann aus Präsenz, Gestaltungsfreude und einem persönlichen Ausdruck entstehen. Andere nehmen dich womöglich stärker wahr, als du selbst beabsichtigst. Du kannst sichtbar sein, ohne dich ständig souverän, unterhaltsam oder besonders zeigen zu müssen.",
  "Du beobachtest eine Situation häufig erst, erkennst Details und prüfst, was sinnvoll ist, bevor du handelst. Andere können deine Zurückhaltung als Sachlichkeit oder Distanz deuten. Du darfst dich auch einbringen, wenn du noch nicht alles verstanden hast.",
  "Du begegnest Menschen häufig mit Diplomatie und einem Gespür für das jeweilige Gegenüber. Andere erleben dich dadurch zunächst als entgegenkommend, auch wenn du innerlich eine klare Position hast. Deine Ausstrahlung gewinnt an Klarheit, wenn deine Freundlichkeit deine Grenze nicht verdeckt.",
  "Du beobachtest genauer, als du von dir preisgibst. Andere können deine Präsenz als intensiv erleben, weil du nicht jede Wahrnehmung unmittelbar aussprichst und Vertrauen bewusst entstehen lässt. Deine Stärke wächst, wenn du zwischen gesunder Wachsamkeit und dem Versuch unterscheidest, jede Unsicherheit vorab zu kontrollieren.",
  "Du gehst häufig mit Offenheit, Entdeckergeist und dem Wunsch nach neuen Perspektiven auf die Welt zu. Andere können dich als direkt oder optimistisch erleben, auch wenn du innerlich Zweifel hast. Deine Offenheit bleibt glaubwürdig, wenn auch Fragen und Unsicherheit neben deinen Überzeugungen Platz haben.",
  "Du näherst dich neuen Situationen häufig kontrolliert und prüfst, was von dir erwartet wird. Andere können dir schnell Kompetenz und Verantwortung zuschreiben, ohne deine weicheren Seiten zu kennen. Du darfst zeigen, wenn etwas neu für dich ist, statt dich sofort als souverän präsentieren zu müssen.",
  "Du begegnest Neuem häufig über Beobachtung, geistige Unabhängigkeit und unkonventionelle Fragen. Andere können dich als eigenständig oder schwer einzuordnen erleben. Du brauchst nicht gegen Erwartungen zu handeln, nur um frei zu bleiben – deine Eigenart darf auch in Verbindung bestehen.",
  "Du reagierst auf neue Räume und Menschen oft empfänglich und passt dich möglicherweise unbewusst ihrer Atmosphäre an. Andere können ganz unterschiedliche Seiten in dir wahrnehmen. Deine Feinfühligkeit wird tragfähiger, wenn du deine eigene Haltung bewusst wahrnimmst, bevor du dich auf die eines Gegenübers einstellst."
];
function label(l){return C.signs[Math.floor(C.norm(l)/30)];}
function point(l,r,start){const a=Math.PI-(l-start)*Math.PI/180;return [210+r*Math.cos(a),210+r*Math.sin(a)]}
function wheel(r,unknown){
 const start=r.angles?.asc||0,svg=S("svg",{viewBox:"0 0 420 420",class:"animated-personal-radix",role:"img","aria-label":unknown?"Tierkreis mit ungefähren Planetenpositionen":"Radix mit Tierkreis, Planeten, Achsen und zwölf Häusern"});
 svg.append(S("title",{},"Dein astrologischer Tierkreis"));
 const circle=(r,stroke,width=.7,fill="none")=>svg.append(S("circle",{cx:210,cy:210,r,fill,stroke,"stroke-width":width}));
 const line=(p,q,stroke,width=.7,opacity=1)=>svg.append(S("line",{x1:p[0],y1:p[1],x2:q[0],y2:q[1],stroke,"stroke-width":width,opacity}));
 function txt(p,val,color,size,weight="normal"){svg.append(S("text",{x:p[0],y:p[1],fill:color,"font-size":size,"text-anchor":"middle","dominant-baseline":"central","font-family":"Georgia, serif","font-weight":weight},val));}
 circle(198,"#bca16c",.7);circle(171,"#bca16c",.65);circle(151,"#826c4c",.6);circle(76,"#a98b56",.75);if(r.angles){svg.append(S("circle",{cx:210,cy:210,r:89,fill:"none",stroke:"#d8b87b","stroke-width":26,opacity:.055}));circle(102,"#a98b56",.85);}
 for(let i=0;i<360;i+=5)line(point(i,171,start),point(i,i%30===0?198:i%10===0?177:174,start),i%30===0?"#c7ab73":"#826c4c",i%30===0?1:.5);
 const zodiacPaths=[
 "M12 21V10C12 3 6 1 4 5C2 8 5 11 8 10M12 21V10C12 3 18 1 20 5C22 8 19 11 16 10",
 "M4 3C4 8 8 10 12 10S20 8 20 3M12 10A6 6 0 1 0 12 22A6 6 0 1 0 12 10",
 "M4 3Q12 7 20 3M4 21Q12 17 20 21M8 5V19M16 5V19",
 "M5 10A4 4 0 1 1 9 6A4 4 0 0 1 5 10M5 10C9 2 17 1 21 5M19 14A4 4 0 1 1 15 18A4 4 0 0 1 19 14M19 14C15 22 7 23 3 19",
 "M7 15A4 4 0 1 1 7 7A4 4 0 0 1 7 15C11 15 7 9 9 5C11 0 19 2 19 7C19 12 13 16 15 20C17 23 21 20 21 17",
 "M3 6Q6 2 7 7V19M7 8Q10 1 12 7V19M12 8Q15 1 17 7V14C24 10 22 22 15 22",
 "M2 19H22M2 15H8C2 8 7 3 12 3S22 8 16 15H22",
 "M2 6Q5 2 7 7V19M7 8Q10 1 12 7V19M12 8Q15 1 17 7V17Q17 22 22 21M19 18L22 21L19 24",
 "M3 21L21 3M13 3H21V11M6 9L15 18",
 "M2 6Q4 2 6 6L10 19L13 7Q15 3 17 7L13 18C17 11 23 14 21 19C19 23 13 20 13 18",
 "M2 9L6 5L10 9L14 5L18 9L22 5M2 17L6 13L10 17L14 13L18 17L22 13",
 "M6 3Q17 12 6 21M18 3Q7 12 18 21M2 12H22"
 ];
 for(let i=0;i<12;i++){const pos=point(i*30+15,185,start);const g=S("g",{transform:"translate("+(pos[0]-10)+" "+(pos[1]-10)+") scale(.83)",fill:"none",stroke:"#f1d291","stroke-width":1.55,"stroke-linecap":"round","stroke-linejoin":"round"});g.append(S("path",{d:zodiacPaths[i]}));svg.append(g);}
 if(r.angles)r.angles.cusps.forEach((v,i)=>{const axis=i%3===0;line(point(v,102,start),point(v,171,start),axis?"#f1d291":"#8a7753",axis?1.25:.65,.86);line(point(v,76,start),point(v,102,start),axis?"#f1d291":"#c4a66a",axis?1.25:.75,.83);txt(point(v+C.norm(r.angles.cusps[(i+1)%12]-v)/2,89,start),String(i+1),"#e6c98a",11,"bold");if(axis)txt(point(v,162,start),["AC","IC","DC","MC"][i/3],"#f4d18c",9,"bold");});
 // Reveal the actual calculated aspect lines, without moving any astronomical positions.
 const visibleAspects=r.aspects.filter(a=>a.angle!==0).slice().sort((a,b)=>a.orb-b.orb);
 visibleAspects.forEach((a,i)=>{const color=[60,120].includes(a.angle)?"#77a9cd":"#d98d85",p=point(r.planets[a.i].longitude,76,start),q=point(r.planets[a.j].longitude,76,start);
 svg.append(S("line",{class:"personal-aspect-line aspect-phase-"+Math.min(5,Math.floor(i*6/Math.max(1,visibleAspects.length))),x1:p[0],y1:p[1],x2:q[0],y2:q[1],stroke:color,"stroke-width":a.orb<3?1:.6,opacity:.65,pathLength:1,"stroke-linecap":"round"}));});

 // Spread neighbouring labels around the ring without changing their actual marked longitude.
 const p=r.planets.map((x,i)=>({i,l:C.norm(x.longitude)})).sort((a,b)=>a.l-b.l);
 let largest=-1,cut=0;p.forEach((x,i)=>{const gap=C.norm(p[(i+1)%p.length].l-x.l);if(gap>largest){largest=gap;cut=(i+1)%p.length;}});
 const order=p.slice(cut).concat(p.slice(0,cut));const base=order[0].l;
 const vals=order.map(x=>base+C.norm(x.l-base)),spaced=vals.slice();for(let i=1;i<spaced.length;i++)spaced[i]=Math.max(spaced[i],spaced[i-1]+12.5);
 const shift=spaced.reduce((s,v,i)=>s+v-vals[i],0)/spaced.length;
 order.forEach((x,i)=>{const actual=x.l,shown=spaced[i]-shift,planet=r.planets[x.i];line(point(actual,151,start),point(shown,125,start),"#c0a36a",.7,.8);svg.append(S("circle",{cx:point(actual,151,start)[0],cy:point(actual,151,start)[1],r:1.75,fill:"#f1d291"}));txt(point(shown,119,start),planet.glyph,"#f8dfaa",19);});
 // Decorative orbit deliberately outside the zodiac scale, not a planet marker.
 const orbit=S("g",{class:"personal-radix-orbit","aria-hidden":"true"});
 orbit.append(S("path",{d:"M 210 6 A 204 204 0 0 0 130 22.35",fill:"none",stroke:"#d7b866","stroke-width":.8,opacity:.48,"stroke-linecap":"round"}),S("circle",{cx:210,cy:6,r:2.6,fill:"#fff1bb",class:"personal-radix-light"}));
 svg.append(orbit);
 $("wheel").replaceChildren(svg);
}
function row(name,pos,h,glyph=""){const el=E("div","table-row");const one=E("span","planet");if(glyph)one.append(E("b",null,glyph));one.append(document.createTextNode(name));el.append(one,E("span",null,pos),E("span",null,h||"—"));return el;}
function card(name,glyph,value){const a=E("div","mini");a.append(E("div","glyph",glyph),E("span",null,name),E("strong",null,value));return a;}
function reading(name,glyph,l,text){const d=E("article","reading");d.append(E("h3",null,glyph+" "+name+" · "+label(l)),E("p",null,text[Math.floor(C.norm(l)/30)]));return d;}
// Each eligible planet/angle pairing has its own interpretation of the aspect type.
const aspectPairs={
  "0-1": {
    "0": "Was du willst und was du emotional brauchst, kann eng miteinander verbunden sein. Das macht Entscheidungen innerlich eindeutig, kann es aber erschweren, einen Wunsch von einem momentanen Gefühl zu unterscheiden. Gib beidem bewusst Raum.",
    "60": "Deine bewussten Ziele und emotionalen Bedürfnisse können sich ergänzen, wenn du dir Zeit nimmst, beide wahrzunehmen. Nutze das, indem du Entscheidungen nicht nur begründest, sondern auch prüfst, wie sie sich innerlich anfühlen.",
    "90": "Ein Teil von dir möchte etwas verwirklichen, während ein anderer Sicherheit sucht oder sich dagegen wehrt. Das kann innere Widersprüche erzeugen. Frage dich, welches Bedürfnis du übergehst, wenn du versuchst, deinen eigenen Erwartungen gerecht zu werden.",
    "120": "Deine Identität und deine Gefühlswelt können auf natürliche Weise zusammenarbeiten. Du erkennst häufig, wann etwas zu dir passt, ohne es lange erklären zu müssen. Nimm diese innere Übereinstimmung wahr, statt sie für selbstverständlich zu halten.",
    "180": "Was du bewusst anstrebst und was dir emotional Halt gibt, kann sich wie ein Gegensatz anfühlen. In Beziehungen wird dieser Unterschied womöglich besonders sichtbar. Es geht nicht darum, eine Seite zu besiegen, sondern beides in deine Entscheidungen einzubeziehen."
  },
  "0-2": {
    "0": "Dein Denken ist eng mit deinem Selbstverständnis verbunden. Du kannst besonders überzeugend sprechen, wenn du von etwas innerlich überzeugt bist. Gleichzeitig lohnt es sich, zwischen einer Meinung und deiner Identität zu unterscheiden: Du darfst deine Sicht ändern, ohne dich selbst infrage zu stellen."
  },
  "0-3": {
    "0": "Dein Selbstbild und deine Werte sind eng miteinander verbunden. Du möchtest dich in deinen Beziehungen, deinem Geschmack und dem, was du gestaltest, wiederfinden. Achte darauf, ob du dich aus Überzeugung zeigst oder dich anpasst, um Anerkennung zu bekommen."
  },
  "0-4": {
    "0": "Dein Wille und dein Handlungsimpuls liegen nah beieinander. Wenn du etwas willst, möchtest du es oft unmittelbar umsetzen. Diese Kraft wird bewusster, wenn du zwischen entschlossenem Handeln und dem Bedürfnis unterscheidest, dich beweisen zu müssen.",
    "60": "Du kannst deinen Willen vergleichsweise direkt in konkrete Schritte übersetzen, sobald du dich entscheidest. Nutze deine Initiative für das, was dir wichtig ist, statt darauf zu warten, dass der richtige Moment von außen entsteht.",
    "90": "Dein Wunsch, etwas zu erreichen, kann mit einem starken inneren Druck verbunden sein. Widerstand kann dich antreiben, aber auch dazu verleiten, deine Kraft gegen dich oder andere zu richten. Prüfe, ob du gerade handeln oder einen Konflikt gewinnen willst.",
    "120": "Motivation und Handlungskraft können bei dir selbstverständlich zusammenspielen. Du findest oft Energie, sobald du ein Ziel wirklich als deins erkennst. Diese Entschlossenheit braucht nicht ständig eine Herausforderung, um sich lebendig anzufühlen.",
    "180": "Dein Wille kann im Kontakt mit anderen auf Widerstand stoßen oder sich besonders über Auseinandersetzung entfalten. Nicht jede Gegenposition verlangt, dass du dich durchsetzt. Klare Grenzen und Selbstbestimmung können auch ohne Kampf bestehen."
  },
  "0-5": {
    "0": "Dein Selbstverständnis kann stark über Wachstum, Möglichkeiten und Überzeugungen geprägt sein. Du traust dir häufig mehr zu, sobald du einen Sinn erkennst. Bewusst wird diese Kraft, wenn Zuversicht auch Raum für Grenzen und realistische Schritte lässt.",
    "60": "Du kannst neue Erfahrungen nutzen, um dein Selbstverständnis zu erweitern. Eine Gelegenheit wird besonders wertvoll, wenn du sie in konkrete Entwicklung übersetzt, statt nur ihre Möglichkeiten zu sehen.",
    "90": "Große Vorstellungen können dich antreiben, aber auch Erwartungen erzeugen, die dich unter Druck setzen. Prüfe, ob dein Ziel wirklich aus dir entsteht oder ob du dich beweisen willst, indem du immer noch mehr erreichst.",
    "120": "Du findest häufig Vertrauen in dich, wenn du eine größere Perspektive auf dein Leben entwickelst. Andere können von deiner Zuversicht profitieren. Deine Stärke liegt darin, Möglichkeiten zu erkennen, ohne Schwierigkeiten zu übersehen.",
    "180": "Dein Wunsch nach Wachstum kann mit der Frage kollidieren, welche Verantwortung und Überzeugungen wirklich zu dir gehören. Andere Menschen können dir Möglichkeiten eröffnen oder dich mit überhöhten Erwartungen konfrontieren. Du darfst selbst bestimmen, was Wachstum für dich bedeutet."
  },
  "0-6": {
    "0": "Dein Selbstverständnis kann eng mit Verantwortung, Disziplin und dem Gefühl verbunden sein, etwas leisten zu müssen. Du kannst viel aufbauen, doch dein Wert hängt nicht davon ab, ob du jederzeit stark und zuverlässig bist. Unterscheide Anspruch von Selbstabwertung.",
    "60": "Du kannst deinen Zielen durch Ausdauer und klare Schritte eine tragfähige Form geben. Gerade wenn etwas nicht sofort gelingt, kann deine Bereitschaft, dranzubleiben, Selbstvertrauen entstehen lassen. Verwandle Anforderungen in selbst gewählte Verantwortung.",
    "90": "Dein Wunsch nach Selbstausdruck kann auf einen inneren Maßstab treffen, der fragt, ob du gut genug oder bereit genug bist. Das kann dich bremsen, obwohl du bereits etwas zu geben hast. Struktur soll dich stützen, nicht über deinen Wert entscheiden.",
    "120": "Verantwortung und Selbstvertrauen können sich bei dir auf natürliche Weise ergänzen. Du entwickelst Sicherheit durch Erfahrung und Beständigkeit. Achte darauf, dich nicht nur in Rollen zu erleben, in denen du zuverlässig funktionieren musst.",
    "180": "Zwischen deiner eigenen Identität und äußeren Erwartungen kann eine Spannung entstehen. Du möchtest selbst bestimmen und spürst zugleich, was du anderen zu schulden glaubst. Unterscheide Verpflichtungen, die du bewusst wählst, von Maßstäben, die du übernommen hast."
  },
  "0-7": {
    "0": "Eigenständigkeit und das Bedürfnis, nicht festgelegt zu werden, können stark zu deinem Selbstbild gehören. Veränderungen geben dir womöglich das Gefühl, wieder frei entscheiden zu können. Frage dich, ob ein Bruch aus innerer Klarheit entsteht oder nur aus dem Wunsch, einer Einschränkung zu entkommen.",
    "60": "Du kannst neue Perspektiven bewusst nutzen, um dir einen eigenen Weg zu eröffnen. Kleine Experimente können zeigen, was wirklich zu dir passt, ohne dass du gleich alles Bestehende verwerfen musst.",
    "90": "Du kannst dich zwischen deinem gewohnten Selbstbild und dem Drang nach Veränderung hin- und hergerissen fühlen. Wenn du dich eingeengt erlebst, entsteht schnell der Wunsch, alles anders zu machen. Bewusste Freiheit beginnt dort, wo du nicht nur gegen etwas reagierst.",
    "120": "Unabhängigkeit und Originalität können selbstverständlich zu deinem Selbstausdruck gehören. Du findest oft Alternativen, wenn vorgegebene Wege nicht zu dir passen. Deine Freiheit darf auch in beständigen Entscheidungen sichtbar sein.",
    "180": "Du möchtest du selbst bleiben, kannst aber in Begegnungen besonders auf Erwartungen oder Einschränkungen reagieren. Andere Menschen spiegeln womöglich eigene Anteile, die du noch nicht frei lebst. Du darfst Individualität ausdrücken, ohne Nähe dafür aufgeben zu müssen."
  },
  "0-8": {
    "0": "Deine Identität kann stark von inneren Bildern, Idealen und dem Gespür für das geprägt sein, was zwischen den Worten liegt. Es kann schwerfallen, einen eigenen Wunsch von einer Hoffnung oder fremden Erwartung zu unterscheiden. Klarheit entsteht, wenn du Empfindungen auch an der Wirklichkeit prüfst.",
    "60": "Du kannst deiner Fantasie und Empfindsamkeit einen bewussten Ausdruck geben. Eine Idee, ein inneres Bild oder eine Ahnung gewinnt an Wert, wenn du daraus etwas Greifbares machst, das wirklich deiner Haltung entspricht.",
    "90": "Zwischen deinem Selbstbild und deinen Idealen kann eine Lücke entstehen. Du kannst dich von Vorstellungen darüber leiten lassen, wer du sein solltest, und dadurch das übersehen, was gerade tatsächlich in dir vorgeht. Ehrlichkeit mit dir selbst ist wichtiger als ein perfektes Bild.",
    "120": "Du kannst feine Wahrnehmungen, Fantasie und Empfindsamkeit intuitiv in deinen Selbstausdruck einbeziehen. Das kann Menschen berühren, ohne dass jedes Detail erklärt werden muss. Deine Offenheit braucht dennoch Momente, in denen du dich an deiner eigenen Wirklichkeit orientierst.",
    "180": "In Begegnungen kann die Grenze zwischen deinem eigenen Selbstbild und dem Bild, das du dir von anderen machst, verschwimmen. Du darfst Nähe und Inspiration wahrnehmen, ohne einem Ideal mehr Bedeutung zu geben als den tatsächlichen Erfahrungen."
  },
  "0-9": {
    "0": "Deine Identität kann eng mit dem Wunsch nach Tiefe, Selbstbestimmung und grundlegender Veränderung verbunden sein. Du kannst sehr konsequent werden, wenn etwas nicht mehr wahrhaftig ist. Stärke bedeutet auch, Unsicherheit wahrzunehmen, ohne sie sofort beherrschen zu müssen.",
    "60": "Du kannst Erfahrungen bewusst nutzen, um alte Selbstbilder zu hinterfragen und dich neu auszurichten. Entscheidend ist, nicht nur zu erkennen, was sich verändern darf, sondern auch einen konkreten Schritt daraus entstehen zu lassen.",
    "90": "Dein Selbstverständnis kann mit intensiven Fragen nach Einfluss, Kontrolle und Verletzlichkeit verbunden sein. Wenn du dich bedroht fühlst, kann der Wunsch entstehen, alles abzusichern. Prüfe, was du tatsächlich gestalten kannst und was sich deiner Kontrolle entziehen darf.",
    "120": "Du kannst aus tiefgehenden Erfahrungen vergleichsweise natürlich Erkenntnis und Kraft gewinnen. Wenn du etwas wirklich durchdrungen hast, kann sich dein Handeln nachhaltig verändern. Deine Tiefe muss nicht immer durch Krisen aktiviert werden.",
    "180": "In Beziehungen kann dein Bedürfnis nach Selbstbestimmung besonders deutlich werden, etwa wenn Einfluss oder Kontrolle eine Rolle spielen. Dabei darfst du unterscheiden, was tatsächlich im Außen geschieht und wo du aus eigener Unsicherheit in einen Machtkampf gerätst."
  },
  "1-2": {
    "0": "Dein Denken und Fühlen greifen eng ineinander. Worte können dich emotional stark berühren, und du verstehst dich häufig über Gespräche. Achte darauf, ob du gerade beschreibst, was du fühlst, oder ob deine Gedanken das Gefühl erst verstärken.",
    "60": "Du kannst deine emotionale Wahrnehmung durch Sprache klären. Sobald du einem Gefühl Worte gibst, werden Bedürfnisse oder Grenzen greifbarer. Nutze Gespräche, um dich selbst zu hören, statt lediglich eine Lösung zu finden.",
    "90": "Du kannst eine Situation rational verstanden haben und dich trotzdem ganz anders fühlen. Der Versuch, diese Spannung wegzudenken, macht Gefühle nicht automatisch leiser. Frage dich, was dein Gefühl braucht, auch wenn dein Verstand die Antwort bereits kennt.",
    "120": "Du findest häufig passende Worte für das, was in dir vorgeht. Dadurch kannst du Gefühle einordnen und anderen verständlich machen. Deine Stärke liegt darin, Verstehen und Fühlen zu verbinden, nicht darin, jede Empfindung erklären zu müssen.",
    "180": "Dein Verstand kann dir etwas anderes sagen als dein Gefühl, besonders im Gespräch mit Menschen, die anders reagieren als du. Nicht jeder Gedanke muss ein Gefühl widerlegen. Nimm beide Perspektiven wahr, bevor du entscheidest, welche Aussage für dich stimmig ist."
  },
  "1-3": {
    "0": "Deine emotionale Sicherheit kann eng mit Zuneigung, Nähe und Wertschätzung verbunden sein. Du möchtest spüren, dass Verbindung wirklich gelebt wird. Achte darauf, ob dein Wunsch nach Harmonie aus Verbundenheit entsteht oder aus Angst, Zuwendung zu verlieren.",
    "60": "Du kannst über kleine Gesten, kreative Tätigkeiten und liebevollen Austausch bewusst für emotionale Geborgenheit sorgen. Deine Fähigkeit, Nähe zu gestalten, wird tragfähiger, wenn sie auch deine eigenen Bedürfnisse berücksichtigt.",
    "90": "Du kannst Zuneigung bewahren wollen, obwohl deine Gefühle etwas anderes signalisieren. Vielleicht vermeidest du eine unbequeme Wahrheit, um Harmonie nicht zu gefährden. Echte Verbindung muss nicht bedeuten, dass du deine Bedürfnisse zurückstellst.",
    "120": "Wärme, Genuss und Zuneigung können dir auf natürliche Weise emotionale Sicherheit schenken. Du findest oft einen Zugang zu Menschen über aufrichtige Wertschätzung. Achte darauf, auch dann bei dir zu bleiben, wenn eine Begegnung weniger harmonisch verläuft.",
    "180": "Dein Bedürfnis nach emotionaler Geborgenheit und das, was du in Beziehungen wertschätzt, können unterschiedliche Dinge verlangen. Nicht jede schöne oder vertraute Verbindung gibt dir tatsächlich Halt. Prüfe, wie du dich darin fühlst, statt nur darauf zu achten, wie sie wirkt."
  },
  "1-4": {
    "0": "Gefühle können unmittelbar mit einem Handlungsimpuls verbunden sein. Wenn dich etwas berührt oder verletzt, willst du womöglich reagieren, bevor du den Auslöser ganz verstanden hast. Bewegung und bewusstes Innehalten können helfen, deiner Kraft eine Richtung zu geben.",
    "60": "Du kannst Gefühle in konkrete Handlungen übersetzen, etwa indem du eine Grenze aussprichst oder dir aktiv Raum schaffst. Nutze diese Kraft, um auf ein Bedürfnis zu reagieren, statt erst zu warten, bis der Druck zu groß wird.",
    "90": "Wenn du dich verletzt oder übergangen fühlst, kann Ärger schneller sichtbar werden als das Bedürfnis darunter. Zwischen Fühlen und Reagieren entsteht Spannung. Ein Moment Abstand hilft dir zu unterscheiden, ob du dich schützen, verstanden werden oder tatsächlich etwas verändern möchtest.",
    "120": "Deine emotionale Wahrnehmung und deine Handlungskraft können sich selbstverständlich ergänzen. Du findest häufig Zugang zu deinen Bedürfnissen, indem du aktiv wirst. Die Gefahr liegt eher darin, jedes unangenehme Gefühl sofort in Bewegung auflösen zu wollen.",
    "180": "Dein eigenes Bedürfnis nach Sicherheit und die Handlungen anderer können sich gegenseitig stark berühren. In Konflikten kann es schwer sein, zwischen einer emotionalen Reaktion und einer konkreten Grenzüberschreitung zu unterscheiden. Gib beiden Ebenen Aufmerksamkeit, bevor du handelst."
  },
  "1-5": {
    "0": "Gefühle und die Suche nach Sinn können bei dir stark miteinander verbunden sein. Emotionale Erfahrungen gewinnen schnell eine größere Bedeutung. Das kann dich stärken, aber du musst nicht in jedem Schmerz unmittelbar eine Chance oder eine Botschaft erkennen.",
    "60": "Du kannst bewusst neue Perspektiven finden, wenn dich eine Erfahrung emotional beschäftigt. Ein Gespräch, ein Ortswechsel oder eine Erkenntnis kann dir wieder Orientierung geben. Nutze das, ohne dein ursprüngliches Gefühl kleinzureden.",
    "90": "Starke Gefühle können durch große Erwartungen oder weitreichende Interpretationen zusätzlich an Intensität gewinnen. Du darfst einen schwierigen Moment betrachten, ohne ihn sofort zum Urteil über dein ganzes Leben zu machen.",
    "120": "Du findest häufig von selbst einen weiteren Blickwinkel, wenn dich etwas belastet. Hoffnung kann eine natürliche emotionale Ressource sein. Sie bleibt kraftvoll, wenn du auch Enttäuschung zulässt, statt sie durch Optimismus zu übergehen.",
    "180": "Dein Bedürfnis nach emotionalem Halt und der Wunsch nach neuen Erfahrungen können einander gegenüberstehen. Du kannst dich zwischen Vertrautheit und Wachstum entscheiden wollen. Frage dich, welche Form von Sicherheit dir erlaubt, dich zu entwickeln, statt dich festzuhalten."
  },
  "1-6": {
    "0": "Deine Gefühle können eng mit dem Bedürfnis verbunden sein, dich im Griff zu haben oder Verantwortung zu übernehmen. Du kannst funktionieren, obwohl du eigentlich Trost brauchst. Dir Selbstfürsorge zu erlauben, bevor du alles erledigt hast, ist keine mangelnde Disziplin.",
    "60": "Du kannst emotionalen Halt bewusst über Routinen, Grenzen und Verlässlichkeit aufbauen. Struktur kann dir Raum für Gefühle geben, wenn sie dich nicht dazu verpflichtet, sie zu unterdrücken. Nutze deine Beständigkeit auch für dich selbst.",
    "90": "Wenn Gefühle intensiv werden, kann ein strenger innerer Maßstab auftauchen: Du solltest stärker, vernünftiger oder weniger empfindlich sein. Das kann dich von deinem Bedürfnis entfernen. Ein Gefühl braucht keine Berechtigung durch Leistung oder Kontrolle.",
    "120": "Du kannst Stabilität in deiner Gefühlswelt durch klare Grenzen und Verlässlichkeit finden. In schwierigen Momenten ist deine Fähigkeit, bei dir zu bleiben, eine Ressource. Du musst deshalb nicht immer die Person sein, die alles aushält.",
    "180": "Dein Wunsch nach Nähe und dein Bedürfnis, selbstständig und verantwortlich zu bleiben, können sich gegenüberstehen. Du kannst Unterstützung brauchen und sie gleichzeitig schwer annehmen. Frage dich, ob du gerade eine Grenze schützt oder Nähe aus Angst vor Abhängigkeit zurückweist."
  },
  "1-7": {
    "0": "Du kannst emotional schnell auf Veränderungen reagieren und gleichzeitig das Bedürfnis haben, unabhängig zu bleiben. Nähe kann sich stimmig anfühlen, solange du deinen eigenen Raum behältst. Benenne dieses Bedürfnis, bevor es sich nur noch durch Rückzug ausdrückt.",
    "60": "Du kannst deine emotionale Perspektive bewusst verändern, wenn vertraute Reaktionsweisen nicht mehr hilfreich sind. Kleine Unterbrechungen oder neue Erfahrungen können dir zeigen, dass Sicherheit nicht immer an Gewohnheiten gebunden ist.",
    "90": "Wenn du dich emotional eingeengt fühlst, kann plötzlich der Wunsch nach Abstand entstehen, selbst wenn du zuvor Nähe gesucht hast. Statt sofort alles infrage zu stellen, prüfe, ob du tatsächlich Abstand von der Verbindung brauchst oder nur Raum für dich.",
    "120": "Du kannst emotionale Veränderung vergleichsweise intuitiv zulassen und neue Wege im Umgang mit Gefühlen entdecken. Deine Unabhängigkeit kann dir helfen, nicht in alten Reaktionsweisen stecken zu bleiben. Du darfst dich trotzdem auf Beständigkeit einlassen.",
    "180": "Dein Bedürfnis nach Geborgenheit und dein Wunsch nach persönlicher Freiheit können in Begegnungen besonders gegensätzlich wirken. Du musst nicht zwischen vollständiger Unabhängigkeit und enger Verbindung wählen. Klar ausgesprochenen Raum kannst du auch innerhalb einer Beziehung gestalten."
  },
  "1-8": {
    "0": "Deine Gefühlswelt kann eng mit Empfindsamkeit, Vorstellungskraft und emotionalen Eindrücken verbunden sein. Du kannst dich stark in die Lage eines Menschen hineinversetzen und dabei eigene Bedürfnisse schwerer wahrnehmen. Prüfe, was du wirklich fühlst und was du einer Situation zuschreibst.",
    "60": "Du hast die Möglichkeit, feine emotionale Wahrnehmungen bewusst in Verständnis, Kreativität oder Mitgefühl zu übersetzen. Wenn du eine Stimmung wahrnimmst, frage dich auch, was sie in dir auslöst. So wird Empfindsamkeit zu Klarheit statt zu einer Übernahme fremder Verantwortung.",
    "90": "Deine Wahrnehmung einer Stimmung kann sich mit eigenen Hoffnungen, Ängsten oder Vorstellungen vermischen. Das kann emotional sehr überzeugend wirken, ohne dass alles davon tatsächlich im Außen geschieht. Unterscheide bewusst Empfindung, Interpretation und beobachtbare Realität.",
    "120": "Mitgefühl und eine feine Wahrnehmung emotionaler Zwischentöne können dir auf natürliche Weise zugänglich sein. Du kannst Menschen verstehen, ohne dass alles ausgesprochen werden muss. Achte dabei darauf, zwischen deiner Resonanz und der tatsächlichen Gefühlswelt deines Gegenübers zu unterscheiden.",
    "180": "In Begegnungen kann dein Wunsch nach emotionaler Verbundenheit mit Vorstellungen darüber verschmelzen, was ein anderer Mensch fühlt. Du darfst Mitgefühl bewahren und trotzdem nachfragen, statt aus deiner eigenen Wahrnehmung eine Gewissheit über sein Inneres abzuleiten."
  },
  "1-9": {
    "0": "Deine Gefühle können eine besondere Intensität haben, vor allem wenn Vertrauen, Verlust oder Nähe berührt werden. Du möchtest womöglich nicht nur fühlen, sondern verstehen, was hinter deiner Reaktion liegt. Du darfst tief empfinden, ohne jedes Unsicherheitsgefühl kontrollieren zu müssen.",
    "60": "Du kannst emotionale Erfahrungen bewusst nutzen, um wiederkehrende Muster zu erkennen. Besonders wenn du dir ehrlich anschaust, was dich berührt, kann aus einem Gefühl eine neue Entscheidung entstehen, statt nur eine Wiederholung alter Reaktionen.",
    "90": "Wenn emotionale Sicherheit bedroht scheint, kann ein starker Wunsch nach Kontrolle, Rückversicherung oder innerem Rückzug entstehen. Prüfe, ob du auf das reagierst, was gerade geschieht, oder ob eine vertraute Befürchtung die Intensität deiner Reaktion verstärkt.",
    "120": "Du kannst tiefgehende Gefühle vergleichsweise natürlich erfassen und aus ihnen Erkenntnis gewinnen. Du findest möglicherweise Zugang zu Themen, denen andere lieber ausweichen. Nicht jede Verbindung muss intensiv sein, um emotional bedeutsam zu sein.",
    "180": "In enger Verbindung können Vertrauen und Selbstschutz besonders stark aufeinanderprallen. Du möchtest Nähe, ohne jemandem die Macht über deine innere Sicherheit zu überlassen. Bewusste Grenzen und ehrliche Kommunikation helfen, zwischen tatsächlichem Einfluss und innerer Verlustangst zu unterscheiden."
  },
  "0-10": {
    "0": "Dein bewusstes Selbstverständnis und deine Art aufzutreten liegen eng beieinander. Du kannst auf Menschen sehr unmittelbar wirken, wenn du dich mit dem identifizierst, was du gerade tust. Deine Präsenz darf auch Raum für Seiten lassen, die du noch entwickelst.",
    "60": "Du kannst deinen Selbstausdruck bewusst mit deiner Art, auf Menschen zuzugehen, verbinden. Kleine Veränderungen im Auftreten können helfen, deine tatsächliche Haltung sichtbar zu machen, statt darauf zu warten, dass andere dich von selbst richtig einordnen.",
    "90": "Wie du in eine Situation hineingehst, kann sich von deinem eigentlichen Selbstverständnis unterscheiden. Andere reagieren deshalb vielleicht auf eine Seite, die dich nicht vollständig beschreibt. Prüfe, ob deine erste Reaktion wirklich ausdrückt, was dir wichtig ist.",
    "120": "Deine Art, der Welt zu begegnen, kann deinen bewussten Selbstausdruck natürlich unterstützen. Du musst dich womöglich wenig verstellen, um sichtbar zu machen, was dich auszeichnet. Dennoch dürfen Menschen auch Seiten von dir kennenlernen, die nicht deinem ersten Eindruck entsprechen.",
    "180": "Dein Selbstverständnis kann sich besonders im Spiegel von Begegnungen entwickeln. Du bemerkst möglicherweise über andere, welche eigenen Bedürfnisse oder Eigenschaften du stärker leben möchtest. Verbindung ist ein Erfahrungsraum, nicht der Maßstab deines Wertes."
  },
  "1-10": {
    "0": "Deine emotionale Verfassung kann in deiner Präsenz unmittelbar sichtbar werden, selbst wenn du wenig aussprichst. Begegnungen wirken dadurch womöglich unmittelbar auf dein Erleben. Es hilft dir, deinen eigenen Zustand zu erkennen, bevor du dich von der Atmosphäre einer Situation bestimmen lässt.",
    "60": "Du kannst innere Bedürfnisse bewusst in deiner Art ausdrücken, wie du auf andere zugehst. Eine ehrliche Geste oder ein klares Wort kann Nähe ermöglichen, ohne dass jemand erst erraten muss, was gerade in dir vorgeht.",
    "90": "Dein spontanes Auftreten kann etwas anderes vermitteln, als du emotional empfindest. Du reagierst womöglich gefasst, direkt oder freundlich, obwohl du innerlich etwas ganz anderes brauchst. Du darfst deine Reaktion korrigieren, sobald du dein Bedürfnis besser verstehst.",
    "120": "Deine Gefühle und deine natürliche Art, Menschen zu begegnen, können sich leicht ergänzen. Andere spüren möglicherweise, wie du dich fühlst, ohne dass du viel erklären musst. Du darfst dennoch selbst entscheiden, wem du deine innere Welt öffnest.",
    "180": "Deine emotionale Sicherheit kann sich besonders über vertraute Beziehungen entwickeln. Dabei kann das Bedürfnis nach Nähe mit der Frage zusammenhängen, wie viel von dir du in Begegnungen zeigst. Du darfst Geborgenheit suchen, ohne deine eigene innere Orientierung vollständig abzugeben."
  },
  "2-10": {
    "0": "Deine Art zu denken und zu sprechen kann einen besonders sichtbaren Teil deiner Präsenz bilden. Du verschaffst dir Zugang zu Situationen, indem du beobachtest, benennst oder fragst. Nicht jede Wahrnehmung muss unmittelbar ausgesprochen werden, damit du dir selbst treu bleibst.",
    "60": "Du kannst Sprache bewusst nutzen, um deine Persönlichkeit zugänglicher zu machen. Wenn du erklärst, was du tatsächlich meinst, können Menschen dich besser verstehen als allein über deinen ersten Eindruck.",
    "90": "Deine Worte und dein Auftreten können bei anderen unterschiedlich ankommen. Wenn du missverstanden wirst, lohnt es sich, die Botschaft deiner Körpersprache und die deiner Worte getrennt wahrzunehmen. Ein Missverständnis ist kein Urteil über dich.",
    "120": "Gedanken, Sprache und Auftreten können sich bei dir natürlich ergänzen. Du findest häufig einen Weg, dich verständlich zu machen oder Kontakt aufzunehmen. Achte darauf, dass du nicht nur schnell formulierst, sondern auch Raum zum Zuhören lässt.",
    "180": "Dein Denken kann durch Gespräche und Gegenpositionen besonders angeregt werden. Gleichzeitig kannst du dich stark damit beschäftigen, wie andere deine Aussagen bewerten. Nimm Rückmeldungen ernst, ohne deine eigenen Gedanken vollständig davon abhängig zu machen."
  },
  "3-10": {
    "0": "Deine Werte, dein Geschmack und deine Art, mit Menschen Verbindung herzustellen, können unmittelbar in deiner Präsenz sichtbar werden. Freundlichkeit muss dabei nicht zur Rolle werden, über die du Anerkennung sicherst. Zeig, was dir entspricht, auch wenn es nicht allen gefällt.",
    "60": "Du kannst durch bewussten Ausdruck von Wertschätzung, Stil und Zugewandtheit Begegnungen gestalten. Nutze diese Fähigkeit, ohne daraus die Aufgabe abzuleiten, für jede angenehme Atmosphäre verantwortlich zu sein.",
    "90": "Dein Wunsch nach Harmonie und deine spontane Art aufzutreten können miteinander in Spannung geraten. Vielleicht wirkst du zugänglich, obwohl dir eine Situation nicht entspricht. Du darfst deinen eigenen Geschmack und deine Grenzen deutlich zeigen.",
    "120": "Deine Art aufzutreten kann natürlich vermitteln, was du schön, wertvoll oder verbindend findest. Zugewandtheit fällt dir womöglich leicht. Lass deine Ausstrahlung aus echter Haltung entstehen, nicht aus der Gewohnheit, für andere angenehm sein zu wollen.",
    "180": "Beziehungen können dir besonders deutlich zeigen, was du wertschätzt und was dir fehlt. Du kannst dich stark zu Eigenschaften hingezogen fühlen, die du selbst noch zurückhältst. Frage dich, was du in Verbindung suchst und was du bereits in dir entwickeln kannst."
  },
  "4-10": {
    "0": "Deine Handlungskraft kann in deiner Präsenz unmittelbar spürbar sein. Andere erleben dich womöglich als entschlossen, auch wenn du innerlich noch prüfst, was richtig ist. Deine Stärke liegt nicht darin, jede Situation zu führen, sondern bewusst zu wählen, wann du handelst.",
    "60": "Du kannst deine natürliche Präsenz gezielt nutzen, um Vorhaben umzusetzen oder Grenzen anzusprechen. Ein konkreter Schritt kann dir helfen, deinen Willen sichtbar zu machen, ohne dass du dich besonders laut durchsetzen musst.",
    "90": "Deine spontane Art aufzutreten und dein Handlungsimpuls können sich gegenseitig verstärken. Andere erleben möglicherweise Druck, obwohl du eigentlich nur Klarheit schaffen möchtest. Prüfe, ob deine Reaktion der Situation entspricht oder ob du gerade aus innerer Anspannung handelst.",
    "120": "Entschlossenheit kann selbstverständlich in deiner Präsenz liegen. Du gehst häufig direkt auf eine Situation zu, wenn du weißt, was du willst. Diese Kraft bleibt wirksam, wenn du auch erkennst, wann es sinnvoll ist, erst zuzuhören.",
    "180": "Im Kontakt mit anderen kann dein Bedürfnis nach Durchsetzung und Eigenständigkeit besonders aktiviert werden. Du erlebst möglicherweise schnell, wo deine und fremde Interessen auseinandergehen. Eine klare Grenze braucht weder einen Gewinner noch einen Verlierer."
  },
  "5-10": {
    "0": "Zuversicht, Offenheit und der Wunsch nach Entwicklung können deine Präsenz deutlich prägen. Andere trauen dir möglicherweise mehr Möglichkeiten zu, als du gerade selbst siehst. Deine Ausstrahlung muss nicht immer mit großen Versprechen verbunden sein.",
    "60": "Du kannst Begegnungen bewusst als Gelegenheit zur Entwicklung nutzen. Durch Offenheit für andere Sichtweisen entstehen neue Möglichkeiten, wenn du aus dem Austausch auch konkrete Entscheidungen ableitest.",
    "90": "Deine Präsenz kann größer oder selbstbewusster wirken, als du dich in einer Situation fühlst. Vielleicht entsteht daraus der Druck, Erwartungen zu erfüllen, die du selbst mit aufgebaut hast. Du darfst realistisch zeigen, was möglich ist und was noch Zeit braucht.",
    "120": "Offenheit und Zuversicht können auf natürliche Weise Teil deiner Ausstrahlung sein. Menschen könnten sich von deiner Perspektive ermutigt fühlen. Du darfst auch Zweifel ausdrücken, ohne deshalb deine positive Haltung zu verlieren.",
    "180": "In Begegnungen können Wachstum, Überzeugungen und Erwartungen eine große Rolle spielen. Du kannst dich von Menschen inspirieren lassen, die deinen Horizont erweitern. Prüfe aber, ob du ihre Möglichkeiten mit deinen eigenen Werten verwechselst."
  },
  "6-10": {
    "0": "Verantwortung, Selbstbeherrschung und der Wunsch, dich sicher zu bewegen, können deine Präsenz stark prägen. Andere erleben dich womöglich als verlässlich oder ernst, bevor sie deine verletzlichen Seiten kennen. Du musst dich nicht erst kompetent beweisen, um dich zeigen zu dürfen.",
    "60": "Du kannst Verlässlichkeit und Klarheit bewusst in dein Auftreten einbringen. Struktur hilft dir, in neuen Situationen Sicherheit zu gewinnen. Nutze sie als Unterstützung, nicht als Bedingung, bevor du dich überhaupt einbringst.",
    "90": "Deine spontane Art, dich zu zeigen, kann von einem inneren Anspruch gebremst werden. Du möchtest womöglich erst sicher sein, nichts falsch zu machen. Es darf einen Unterschied geben zwischen verantwortungsvollem Auftreten und dem Versuch, jede mögliche Kritik vorwegzunehmen.",
    "120": "Beständigkeit und Orientierung können selbstverständlich in deiner Präsenz liegen. Andere schenken dir möglicherweise früh Vertrauen, weil du gesammelt und zuverlässig wirkst. Du darfst auch zeigen, wenn du selbst gerade Orientierung oder Unterstützung brauchst.",
    "180": "In Begegnungen können Verantwortung, Verpflichtung oder die Erwartungen anderer dein Auftreten stark beeinflussen. Du kannst dich von verlässlichen Menschen angezogen fühlen und zugleich unter ihren Maßstäben leiden. Unterscheide gemeinsam gewählte Verpflichtungen von Erwartungen, die du nur erfüllen sollst."
  },
  "7-10": {
    "0": "Eigenständigkeit und nicht vorhersehbare Impulse können unmittelbar in deiner Art sichtbar werden, auf das Leben zuzugehen. Andere erleben dich möglicherweise als unkonventionell oder schwer festzulegen. Du musst nicht ständig anders sein, um deine Freiheit zu bewahren.",
    "60": "Du kannst bewusst neue Wege ausprobieren, indem du deine natürliche Neugier und Unabhängigkeit in Begegnungen einbringst. Kleine Veränderungen können deine Eigenart sichtbar machen, ohne dass du dafür jede bestehende Struktur infrage stellen musst.",
    "90": "Dein spontanes Auftreten kann mit einem starken Bedürfnis kollidieren, dich nicht einschränken zu lassen. Wenn Erwartungen auftauchen, möchtest du möglicherweise abrupt ausweichen. Frage dich, ob die Situation tatsächlich deine Freiheit bedroht oder lediglich eine Absprache verlangt.",
    "120": "Deine Eigenart kann selbstverständlich in deinem Auftreten spürbar werden. Du findest häufig einen anderen Zugang zu Situationen als erwartet. Diese Unabhängigkeit darf auch dort bestehen, wo du dich verbindlich für Menschen oder Vorhaben entscheidest.",
    "180": "In Begegnungen können Eigenständigkeit und das Bedürfnis nach Verbindung widersprüchlich wirken. Menschen, die frei und unkonventionell leben, können dich besonders anziehen oder verunsichern. Du darfst deinen eigenen Raum mit klaren Absprachen gestalten, statt Freiheit nur über Abstand zu erleben."
  },
  "8-10": {
    "0": "Empfänglichkeit und ein feines Gespür für Atmosphären können unmittelbar deine Präsenz prägen. Menschen nehmen möglicherweise unterschiedliche Seiten von dir wahr, je nachdem, wie du dich auf sie einstellst. Deine eigene Position darf erkennbar bleiben, auch wenn du andere gut nachvollziehst.",
    "60": "Du kannst Empfindsamkeit bewusst in deine Art zu begegnen einbringen, etwa über Kreativität, Zuhören oder eine feinfühlige Kommunikation. Klare Grenzen helfen dir, offen zu bleiben, ohne fremde Stimmungen zu deiner Aufgabe zu machen.",
    "90": "Dein Auftreten kann von anderen anders gelesen werden, als du es beabsichtigst. Gleichzeitig können Vorstellungen darüber, wie du wirken solltest, deinen eigenen Ausdruck vernebeln. Frage dich, was du tatsächlich vermitteln möchtest, statt jede Erwartung erfüllen zu wollen.",
    "120": "Feingefühl und Vorstellungskraft können natürlich in deiner Präsenz sichtbar werden. Du kannst anderen Raum geben, ohne viel erklären zu müssen. Diese Offenheit wird tragfähiger, wenn du deine eigene Wahrnehmung von den Gedanken anderer unterscheidest.",
    "180": "In Begegnungen kann die Grenze zwischen realen Eigenschaften eines Menschen und dem Bild, das du von ihm entwickelst, undeutlich werden. Du darfst Offenheit und Mitgefühl bewahren, ohne deine Entscheidungen auf Annahmen darüber zu stützen, wer jemand sein könnte."
  },
  "9-10": {
    "0": "Intensität und der Wunsch nach Echtheit können unmittelbar in deiner Präsenz spürbar sein. Andere reagieren möglicherweise stark auf dich, obwohl du selbst wenig von dir preisgibst. Deine Kraft muss nicht über Kontrolle oder die Wirkung auf andere definiert werden.",
    "60": "Du kannst deine Präsenz bewusst nutzen, um tiefere Themen anzusprechen oder Veränderungen anzustoßen. Entscheidend ist, dass du deine Wirkung nicht mit der Verantwortung für jede Reaktion anderer verwechselst.",
    "90": "Dein Auftreten und dein Bedürfnis nach Selbstschutz oder Einfluss können sich gegenseitig unter Spannung setzen. Du kannst besonders wachsam reagieren, wenn du dich eingeschränkt fühlst. Prüfe, ob du eine konkrete Grenze wahrnimmst oder versuchst, eine Unsicherheit unter Kontrolle zu bringen.",
    "120": "Deine Präsenz kann natürlich Tiefe und Entschlossenheit vermitteln. Du findest häufig Zugang zu Situationen, in denen Authentizität und Veränderung gefragt sind. Du musst nicht jede Begegnung intensiv gestalten, damit sie wahrhaftig ist.",
    "180": "In Beziehungen können Themen wie Einfluss, Vertrauen und Selbstbestimmung besonders deutlich werden. Du kannst auf intensive Dynamiken mit Anziehung oder Abwehr reagieren. Unterscheide die tatsächlichen Handlungen anderer von dem, was sie in dir auslösen, bevor du deine Konsequenzen ziehst."
  }
};
function personalAspect(r,unknown){
 // Unknown birth time means the exact Moon positions and angles are not dependable.
 if(unknown)return null;
 const candidates=r.aspects.filter(x=>x.i<2&&x.orb<=(x.angle===60?3:5));
 if(r.angles)r.planets.forEach((p,i)=>{const gap=Math.abs(C.signed(p.longitude-r.angles.asc));for(const [angle,limit,type] of [[0,5,"Konjunktion"],[60,3,"Sextil"],[90,5,"Quadrat"],[120,5,"Trigon"],[180,5,"Opposition"]]){const orb=Math.abs(gap-angle);if(orb<=limit)candidates.push({i,j:10,angle,orb,type});}});
 const best=candidates.filter(x=>aspectPairs[x.i+"-"+x.j]?.[x.angle]).sort((a,b)=>a.orb-b.orb)[0];
 if(!best)return null;
 const pair=aspectPairs[best.i+"-"+best.j];
 const title=r.planets[best.i].name+" "+best.type+" "+(best.j===10?"Aszendent":r.planets[best.j].name);
 return {title,description:pair[best.angle],orb:best.orb};
}
function render(r,date,time,zone,unknown,ambigMoon,instant){
 const a=r.angles,p=r.planets,base=C.foundation(date);
 $("birth-summary").textContent=date.split("-").reverse().join(".")+(unknown?" · Uhrzeit unbekannt":" · "+time)+" · "+place.label+" · "+zone;
 wheel(r,unknown);
 $("chart-note").textContent=unknown?"Ungefähre Planetenpositionen zur Ortszeit 12:00. Der Mond kann im Tagesverlauf sein Zeichen wechseln; keine Achsen oder Häuser.":a?"Tropischer Tierkreis · Placidus · geozentrisch":"Bei diesem polnahen Geburtsort zeigen wir keine Placidus-Häuser oder Achsen.";
 $("big-three").replaceChildren(card("Sonne","☉",label(p[0].longitude)),card("Mond","☽",ambigMoon?"Nicht eindeutig":label(p[1].longitude)),card("Aszendent","↑",a?label(a.asc):"Nicht berechnet"),card("Chin. Astrologie","◇",base.chinese),card("Geburtstagszahl","✦",base.birthLabel),card("Lebenszahl","✧",base.lifeLabel));
 const views=[reading("Deine Sonne","☉",p[0].longitude,sun)];
 if(!ambigMoon)views.push(reading("Dein Mond","☽",p[1].longitude,moon));
 else {const v=E("article","reading");v.append(E("h3",null,"☽ Dein Mond"),E("p",null,"An deinem Geburtstag wechselt der Mond möglicherweise sein Zeichen. Für eine eindeutige Deutung benötigen wir deine genaue Geburtsuhrzeit."));views.push(v);}
 if(a)views.push(reading("Dein Aszendent","↑",a.asc,asc));
 else{const v=E("article","reading");v.append(E("h3",null,"↑ Dein Aszendent"),E("p",null,unknown?"Der Aszendent hängt von der Geburtsuhrzeit ab. Mit einer genauen Uhrzeit können wir ihn berechnen.":"Für diesen polnahen Ort wird der Aszendent in dieser Version nicht berechnet."));views.push(v);}
 $("readings").replaceChildren(...views);
 const personal=personalAspect(r,unknown),feature=$("personal-aspect");feature.hidden=!personal;feature.replaceChildren();
 if(personal){feature.append(E("p","eyebrow","Ein Aspekt deiner Geburtskonstellation"),E("h3",null,personal.title),E("p","aspect-description",personal.description));}
 $("positions").replaceChildren(row("Position","Zeichen / Grad","Haus"),...p.map(x=>row(x.name,C.position(x.longitude),x.house?String(x.house):"",x.glyph)));
 const lunar=C.lunarPoints(instant),chiron=window.ReSoulChiron?.longitude(instant);
 const extra=(name,l,glyph)=>row(name,C.position(l),a?String(C.house(l,a.cusps)):"",glyph);
 if(Number.isFinite(chiron))$("positions").append(extra("Chiron",chiron,"⚷"));
 $("positions").append(extra("Lilith (mittel)",lunar.lilith,"⚸"),extra("Nordknoten (mittel)",lunar.north,"☊"),extra("Südknoten (mittel)",lunar.south,"☋"));
 if(a)$("positions").append(row("Aszendent (AC)",C.position(a.asc),"1","↑"),row("Deszendent (DC)",C.position(C.norm(a.asc+180)),"7","↓"),row("MC",C.position(a.mc),"10",""),row("IC",C.position(C.norm(a.mc+180)),"4",""));
 $("results").hidden=false;$("result-title").focus({preventScroll:true});$("results").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
}
$("chart-form").addEventListener("submit",ev=>{
 ev.preventDefault();errors("");
 try{
  if(!place)throw Error("Bitte wähle einen Geburtsort aus der Suche oder übernimm Koordinaten.");
  const date=$("birthday").value,unknown=$("unknown-time").checked,time=unknown?"12:00":$("birthtime").value,zone=$("zone").value.trim(),lat=Number($("lat").value),lon=Number($("lon").value);
  if(!validZone(zone))throw Error("Bitte prüfe die Zeitzone am Geburtsort.");
  if(lat!==place.lat||lon!==place.lon)throw Error("Bitte übernimm die geänderten Koordinaten zuerst.");
  if(date>$("birthday").max)throw Error("Das Geburtsdatum darf nicht in der Zukunft liegen.");
  const candidates=C.utcCandidates(date,time,zone);if(!candidates.length)throw Error("Diese Uhrzeit existiert in der gewählten Zeitzone nicht (Zeitumstellung). Bitte prüfe deine Geburtsuhrzeit.");
  const key=date+"|"+time+"|"+zone;
  if(candidates.length>1){
   if(ambiguousKey!==key){ambiguousKey=key;$("ambiguous").hidden=false;const sel=$("time-choice");sel.replaceChildren(E("option",null,"Bitte auswählen"));sel.options[0].value="";candidates.forEach((d,i)=>{const opt=E("option",null,(i===0?"Früheres Vorkommen":"Späteres Vorkommen")+" · UTC "+d.toISOString().slice(11,16));opt.value=String(i);sel.append(opt);});}
   if($("time-choice").value==="")throw Error("Bitte wähle, welche der beiden Geburtsuhrzeiten gemeint ist.");
  }
  const instant=candidates[candidates.length>1?Number($("time-choice").value):0],r=C.calculate(instant,lat,lon,!unknown);
  let uncertain=false;
  if(unknown){const early=C.utcCandidates(date,"00:00",zone)[0],late=C.utcCandidates(date,"23:59",zone).at(-1);uncertain=!early||!late||label(C.calculate(early,lat,lon,false).planets[1].longitude)!==label(C.calculate(late,lat,lon,false).planets[1].longitude);}
  render(r,date,time,zone,unknown,uncertain,instant);
 }catch(e){errors(e.message||"Die Berechnung konnte nicht abgeschlossen werden.");}
});
})();
