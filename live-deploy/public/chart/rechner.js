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
  "Mit der Sonne im Widder schöpfst du Kraft aus Bewegung, neuen Herausforderungen und dem Mut, selbst den ersten Schritt zu machen. Du möchtest aus eigener Initiative handeln und entdecken, was in dir steckt; wichtig ist, deine Energie bewusst einzusetzen, statt jeden Widerstand zum Kampf zu machen.",
  "Mit der Sonne im Stier schöpfst du Kraft aus Ruhe, Sinnlichkeit, Natur und dem Aufbau von etwas Beständigem. Du möchtest das Leben genießen und dir aus eigener Kraft Sicherheit schaffen; deine Entwicklung besteht darin, Beständigkeit von bloßem Festhalten zu unterscheiden.",
  "Mit der Sonne in den Zwillingen schöpfst du Kraft aus Austausch, Lernen und neuen Eindrücken. Deine Neugier und Fähigkeit, Informationen miteinander zu verbinden, beleben dich; dabei hilft es, dein Interesse bewusst zu bündeln, statt dich in zu vielen Möglichkeiten zu verlieren.",
  "Mit der Sonne im Krebs schöpfst du Kraft aus emotionaler Verbundenheit, Familie, deinem Zuhause und dem Gefühl, für andere da sein zu können. Die Krebs-Energie verkörpert das mütterliche Prinzip des Nährens, Schützens und Fürsorgens; dabei ist es wichtig, auch deine eigenen Bedürfnisse zu nähren.",
  "Mit der Sonne im Löwen schöpfst du Kraft aus Kreativität, Lebensfreude und dem Ausdruck deiner Individualität. Du möchtest aus deinem Herzen heraus gestalten und mit deiner Begeisterung sichtbar werden; dabei darf dein Selbstwert unabhängig von äußerer Anerkennung bleiben.",
  "Mit der Sonne in der Jungfrau schöpfst du Kraft daraus, deine Fähigkeiten einzusetzen, Zusammenhänge zu analysieren und etwas Sinnvolles zu verbessern. Du möchtest mit deiner Genauigkeit und praktischen Hilfe einen Beitrag leisten; wichtig ist, deinen Wert nicht allein daran zu messen, wie nützlich oder perfekt du bist.",
  "Mit der Sonne in der Waage schöpfst du Kraft aus Begegnung, Austausch, Schönheit und einem ausgewogenen Miteinander. Du kannst Gegensätze miteinander verbinden und dich für Fairness einsetzen; dabei darfst du deine eigene Haltung ebenso wichtig nehmen wie die deines Gegenübers.",
  "Mit der Sonne im Skorpion schöpfst du Kraft aus Tiefgang, Wahrheit und dem Verstehen verborgener Zusammenhänge. Du entwickelst dich durch intensive Erfahrungen und die Bereitschaft, Vergangenes loszulassen und dich zu verändern; dabei darfst du Vertrauen entwickeln, ohne alles kontrollieren zu müssen.",
  "Mit der Sonne im Schützen schöpfst du Kraft aus Freiheit, neuen Erfahrungen, Wissen und der Suche nach dem Sinn des Lebens. Du möchtest deinen Horizont erweitern und Erkenntnisse weitergeben; dabei bleibt Wachstum möglich, wenn du auch andere Überzeugungen gelten lässt.",
  "Mit der Sonne im Steinbock schöpfst du Kraft aus klaren Zielen, Eigenverantwortung und dem Aufbau von etwas, das langfristig Bestand hat. Du willst durch Ausdauer und Disziplin etwas verwirklichen; dabei darfst du deinen Wert unabhängig davon erkennen, wie viel du erreichst.",
  "Mit der Sonne im Wassermann schöpfst du Kraft aus Individualität, neuen Ideen und der Gestaltung von etwas, das über dich selbst hinausgeht. Freundschaften, Gemeinschaft und geistige Freiheit können dich inspirieren; deine Eigenständigkeit muss dabei nicht über Abgrenzung entstehen.",
  "Mit der Sonne in den Fischen schöpfst du Kraft aus Fantasie, Mitgefühl, Kreativität und dem Gefühl, mit etwas Größerem verbunden zu sein. Du möchtest feine Wahrnehmungen und innere Bilder ausdrücken; dabei ist es wichtig, auch deine eigenen Wünsche und Grenzen im konkreten Leben wahrzunehmen."
];
const moon=[
  "Mit dem Mond im Widder brauchst du emotional vor allem Freiheit, Selbstbestimmung und die Möglichkeit, unmittelbar auf das zu reagieren, was du fühlst. Bewegung und direkte Klärung können dir helfen, Anspannung abzubauen; ein kurzer Moment Abstand zeigt dir, welches Bedürfnis hinter deinem ersten Impuls liegt.",
  "Mit dem Mond im Stier findest du emotionalen Halt in Vertrautheit, Beständigkeit und sinnlichen Erfahrungen wie Berührung, Natur oder gutem Essen. Du brauchst Zeit, um Veränderungen innerlich anzunehmen; dabei darfst du unterscheiden, was dir echte Sicherheit gibt und was nur aus Gewohnheit vertraut ist.",
  "Mit dem Mond in den Zwillingen brauchst du geistigen Austausch, Abwechslung und die Möglichkeit, über deine Gefühle zu sprechen. Oft wird dir erst im Gespräch bewusst, was dich innerlich beschäftigt; wichtig ist, deine Empfindungen nicht nur zu analysieren, sondern auch zuzulassen.",
  "Mit dem Mond im Krebs brauchst du emotionale Geborgenheit, ein vertrautes Zuhause und das Gefühl, zu jemandem zu gehören. Familiäre Bindungen, Erinnerungen und Fürsorge können dir besonders viel Halt geben; dabei darfst du lernen, dir diese Geborgenheit auch selbst zu schenken.",
  "Mit dem Mond im Löwen brauchst du emotionale Wärme, Zuneigung und das Gefühl, dass deine Persönlichkeit und deine Gefühle gesehen werden. Kreativer Ausdruck, spielerische Momente und Freude können dich innerlich stärken; sage offen, was du brauchst, statt Verletzlichkeit hinter Stolz zu verstecken.",
  "Mit dem Mond in der Jungfrau findest du emotionale Sicherheit durch Ordnung, vertraute Abläufe und das Gefühl, eine Situation verstehen oder praktisch verbessern zu können. Bei Unsicherheit suchst du häufig nach Ursachen und Lösungen; du darfst ein Gefühl aber auch zulassen, wenn du es noch nicht einordnen kannst.",
  "Mit dem Mond in der Waage findest du emotionalen Halt in harmonischen Beziehungen, respektvollem Austausch und einer angenehmen Umgebung. Spannungen zwischen Menschen können dich stark beschäftigen; dabei ist es wichtig, deine eigenen Gefühle nicht zurückzustellen, nur um Konflikte zu vermeiden.",
  "Mit dem Mond im Skorpion brauchst du emotional Tiefe, Ehrlichkeit und Vertrauen, bevor du dich wirklich öffnen kannst. Gefühle werden häufig intensiv erlebt und nicht sofort gezeigt; bei Unsicherheit hilft es, zwischen tatsächlichen Grenzüberschreitungen und der Angst vor erneuter Verletzung zu unterscheiden.",
  "Mit dem Mond im Schützen brauchst du emotional Freiraum, Bewegung und die Möglichkeit, Erlebnissen eine größere Bedeutung zu geben. Neue Perspektiven und Erfahrungen können dich innerlich aufrichten; dabei darfst du auch schwierige Gefühle zulassen, ohne sie sofort ins Positive wenden zu müssen.",
  "Mit dem Mond im Steinbock findest du emotionalen Halt in Verlässlichkeit, Struktur und dem Gefühl, auf dich selbst zählen zu können. Du zeigst deine Gefühle möglicherweise erst, wenn du genügend Sicherheit gefunden hast; Unterstützung anzunehmen bedeutet nicht, deine Selbstständigkeit aufzugeben.",
  "Mit dem Mond im Wassermann brauchst du emotional Freiraum, geistige Verbindung und die Möglichkeit, Gefühle zunächst aus etwas Abstand zu betrachten. Freundschaften oder Gespräche können dir helfen, dich zu sortieren; dabei darfst du Nähe zulassen, ohne deine Individualität zu verlieren.",
  "Mit dem Mond in den Fischen brauchst du emotional einen geschützten Raum für Empfindsamkeit, Fantasie und Mitgefühl. Musik, Kreativität, Natur oder Rückzug können dich innerlich stärken; klare Grenzen helfen dir, zwischen deinen eigenen Gefühlen und den Stimmungen deiner Umgebung zu unterscheiden."
];
const asc=[
  "Mit dem Widder-Aszendenten gehst du häufig direkt, spontan und initiativ auf neue Situationen zu. Andere können dich als entschlossen, mutig oder ungeduldig wahrnehmen; deine Stärke liegt darin, Dinge in Bewegung zu bringen und bewusst zu wählen, wann ein entschlossenes Handeln nötig ist.",
  "Mit dem Stier-Aszendenten begegnest du Neuem meist ruhig, bodenständig und in deinem eigenen Tempo. Du orientierst dich daran, was sich vertraut, greifbar und sicher anfühlt, und kannst auf andere verlässlich wirken; Veränderungen dürfen trotzdem ihren Platz haben.",
  "Mit dem Zwillinge-Aszendenten erschließt du dir deine Umgebung über Fragen, Beobachtung und Kommunikation. Andere können dich als neugierig, offen und geistig beweglich erleben; du darfst bewusst entscheiden, welchen Eindrücken du deine Aufmerksamkeit schenkst.",
  "Mit dem Krebs-Aszendenten nimmst du zunächst die Atmosphäre einer Umgebung wahr und prüfst, ob du dich emotional sicher fühlst. Andere können dich als fürsorglich, feinfühlig oder zunächst zurückhaltend erleben; deine Schutzbedürfnisse dürfen genauso wichtig sein wie die anderer Menschen.",
  "Mit dem Löwe-Aszendenten begegnest du dem Leben häufig mit Präsenz, Wärme und einem persönlichen Ausdruck. Andere können dich als selbstbewusst oder ausdrucksstark wahrnehmen, auch wenn du innerlich unsicher bist; du musst nicht immer im Mittelpunkt stehen, um sichtbar zu sein.",
  "Mit dem Jungfrau-Aszendenten beobachtest du deine Umgebung genau, achtest auf Details und suchst nach praktischen Lösungen. Andere können dich als sachlich, hilfsbereit oder zurückhaltend erleben; du darfst dich auch auf neue Situationen einlassen, wenn noch nicht alles geklärt ist.",
  "Mit dem Waage-Aszendenten gehst du auf Menschen häufig offen, diplomatisch und mit Gespür für ihr Gegenüber zu. Andere können dich als charmant und ausgeglichen erleben; dabei darfst du deine eigene Position zeigen, auch wenn dadurch kurzfristig weniger Harmonie entsteht.",
  "Mit dem Skorpion-Aszendenten näherst du dich neuen Situationen häufig beobachtend, intensiv und mit dem Wunsch, hinter die Fassade zu blicken. Andere können dich als tiefgründig oder schwer einschätzbar erleben; gesunde Wachsamkeit bedeutet, aufmerksam zu bleiben, ohne jede Unsicherheit kontrollieren zu müssen.",
  "Mit dem Schütze-Aszendenten begegnest du dem Leben häufig offen, direkt und mit dem Wunsch nach neuen Horizonten. Andere können dich als optimistisch und freiheitsliebend erleben; du darfst genauso offen für Unsicherheit bleiben wie für die Überzeugungen, die dir Orientierung geben.",
  "Mit dem Steinbock-Aszendenten gehst du neue Situationen meist überlegt, strukturiert und zielgerichtet an. Andere können dich als ernst, kompetent oder distanziert wahrnehmen; du musst nicht in jeder Situation souverän sein, um ernst genommen zu werden.",
  "Mit dem Wassermann-Aszendenten begegnest du der Welt häufig unabhängig, beobachtend und mit einem unkonventionellen Blick. Andere können dich als eigenständig oder schwer einzuordnen erleben; deine Individualität darf auch innerhalb einer Gemeinschaft bestehen, ohne dass du dich anpassen musst.",
  "Mit dem Fische-Aszendenten nimmst du neue Menschen und Umgebungen häufig intuitiv und empfänglich wahr. Andere können dich als einfühlsam, kreativ oder schwer greifbar erleben; dabei ist es wichtig, deine eigene Haltung zu spüren, bevor du dich auf die Atmosphäre deiner Umgebung einstellst."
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
function reading(name,glyph,l,text){const d=E("article","reading"),role=text===sun?"Deine Sonne steht für deinen Wesenskern und deine Lebenskraft.":text===moon?"Dein Mond steht für deine Gefühle, Bedürfnisse und unbewussten Reaktionen.":"Dein Aszendent beschreibt, wie du dem Leben begegnest und auf andere wirkst.";d.append(E("h3",null,glyph+" "+name+" · "+label(l)),E("p",null,role+" "+text[Math.floor(C.norm(l)/30)]));return d;}
// Each eligible planet/angle pairing has its own short, practical interpretation.
const aspectPairs={
  "0-1": {
    "0": "Dein Wille und deine Gefühle sind eng miteinander verbunden. Du handelst häufig aus dem Gefühl heraus, weshalb es wichtig ist, zwischen einem momentanen Bedürfnis und einer langfristig stimmigen Entscheidung zu unterscheiden.",
    "60": "Deine Ziele und emotionalen Bedürfnisse können sich gegenseitig unterstützen. Wenn du bewusst auf beides achtest, fällt es dir leichter, Entscheidungen zu treffen, die sich auch innerlich richtig anfühlen.",
    "90": "Was du willst und was du emotional brauchst, kann sich widersprechen. Du darfst lernen, beide Seiten ernst zu nehmen, statt deine eigenen Gefühle zu übergehen, um einem Ziel gerecht zu werden.",
    "120": "Deine bewussten Wünsche und deine Gefühle finden häufig leicht zusammen. Das kann dir helfen, Entscheidungen aus innerer Sicherheit zu treffen, ohne dich ständig infrage zu stellen.",
    "180": "Du kannst dich zwischen deinem Wunsch nach Selbstverwirklichung und deinem Bedürfnis nach emotionaler Sicherheit hin- und hergerissen fühlen. Beide Seiten brauchen Raum, statt dass eine auf Kosten der anderen gelebt wird."
  },
  "0-2": {
    "0": "Dein Denken ist eng mit deinem Selbstbild verbunden. Du kannst deine Überzeugungen klar vertreten, darfst aber lernen, andere Meinungen nicht als Angriff auf deine Person zu verstehen."
  },
  "0-3": {
    "0": "Deine Werte, Beziehungen und dein Selbstbild sind eng miteinander verbunden. Du möchtest dich in dem wiederfinden, was du liebst, solltest deinen Wert aber nicht davon abhängig machen, wie viel Anerkennung du dafür erhältst."
  },
  "0-4": {
    "0": "Dein Wille ist eng mit deinem Handlungsimpuls verbunden. Du willst schnell umsetzen, was dir wichtig ist, darfst aber lernen, zwischen Entschlossenheit und dem Wunsch, dich beweisen zu müssen, zu unterscheiden.",
    "60": "Du kannst deine Ziele bewusst in konkrete Handlungen umsetzen. Sobald du selbst eine Entscheidung triffst, kannst du deine Energie nutzen, statt darauf zu warten, dass sich etwas im Außen verändert.",
    "90": "Ein starker Wille kann bei dir schnell in inneren Druck oder Ungeduld umschlagen. Nicht jeder Widerstand muss überwunden werden, und nicht jede Situation verlangt, dass du dich durchsetzt.",
    "120": "Dein Wille und deine Handlungskraft ergänzen sich häufig auf natürliche Weise. Du kannst entschlossen verfolgen, was dir wichtig ist, ohne deine Kraft ständig beweisen zu müssen.",
    "180": "Andere Menschen können deinen Wunsch nach Selbstbestimmung besonders stark herausfordern. Du darfst lernen, deine eigenen Interessen klar zu vertreten, ohne jeden Unterschied als Konfrontation zu erleben."
  },
  "0-5": {
    "0": "Dein Selbstbild ist stark mit Wachstum, Überzeugungen und Möglichkeiten verbunden. Du kannst dir viel zutrauen, solltest aber darauf achten, dass aus großen Erwartungen kein unnötiger Druck entsteht.",
    "60": "Du kannst neue Erfahrungen nutzen, um dein Selbstvertrauen und deinen Horizont zu erweitern. Chancen werden besonders wertvoll, wenn du aus ihnen konkrete Schritte entstehen lässt.",
    "90": "Große Ziele können dich motivieren, aber auch dazu führen, dass du dich überforderst. Du musst nicht immer mehr erreichen, um dir selbst zu beweisen, dass du genug bist.",
    "120": "Du findest häufig Vertrauen in dich, indem du Möglichkeiten und einen größeren Sinn erkennst. Deine Zuversicht ist eine Stärke, solange sie dich nicht dazu verleitet, Schwierigkeiten zu übersehen.",
    "180": "Deine Vorstellungen von Wachstum können mit den Erwartungen anderer in Konflikt geraten. Du darfst selbst bestimmen, welche Ziele und Überzeugungen wirklich zu dir passen."
  },
  "0-6": {
    "0": "Dein Selbstwert kann eng mit Verantwortung, Disziplin und Leistung verbunden sein. Du kannst viel aufbauen, darfst aber lernen, dir Anerkennung auch dann zu geben, wenn du gerade nichts erreichst.",
    "60": "Du kannst deinen Zielen durch Ausdauer und klare Schritte eine stabile Form geben. Selbstvertrauen wächst bei dir besonders, wenn du bewusst erlebst, was du aus eigener Kraft aufbauen kannst.",
    "90": "Du stellst möglicherweise hohe Anforderungen an dich selbst und erkennst deine Leistungen erst spät an. Deine Entwicklung besteht darin, deinen Selbstwert nicht länger davon abhängig zu machen, was du leistest.",
    "120": "Verantwortungsbewusstsein und Ausdauer können dir von Natur aus Sicherheit geben. Achte darauf, dich nicht nur in Situationen wertvoll zu fühlen, in denen du zuverlässig funktionieren musst.",
    "180": "Dein Selbstverständnis kann mit äußeren Erwartungen und Verpflichtungen in Konflikt geraten. Du darfst unterscheiden, welche Verantwortung du wirklich übernehmen möchtest und welche Maßstäbe du nur von anderen übernommen hast."
  },
  "0-7": {
    "0": "Freiheit und Eigenständigkeit sind eng mit deinem Selbstbild verbunden. Wenn du dich eingeengt fühlst, kann der Wunsch nach Veränderung schnell entstehen; nicht jede Einschränkung verlangt jedoch einen vollständigen Bruch.",
    "60": "Du kannst neue Wege bewusst ausprobieren und dein Leben dadurch eigenständiger gestalten. Veränderungen müssen nicht radikal sein, um dir mehr Freiheit zu ermöglichen.",
    "90": "Du kannst dich zwischen vertrauten Strukturen und dem Drang nach Veränderung hin- und hergerissen fühlen. Freiheit entsteht nicht nur dadurch, dass du dich gegen etwas entscheidest, sondern auch dadurch, dass du weißt, wofür du dich entscheidest.",
    "120": "Individualität und Unabhängigkeit können dir von Natur aus leichtfallen. Du findest häufig eigene Lösungen, darfst aber auch Beständigkeit zulassen, ohne sie als Einschränkung zu erleben.",
    "180": "In Begegnungen kann dein Bedürfnis nach Freiheit stark aktiviert werden, besonders wenn andere Erwartungen an dich stellen. Du darfst deine Individualität bewahren, ohne dich dafür von jeder engen Verbindung lösen zu müssen."
  },
  "0-8": {
    "0": "Fantasie, Ideale und Empfindsamkeit können dein Selbstbild stark prägen. Dabei kann es schwerfallen, zwischen deinen tatsächlichen Wünschen und den Vorstellungen zu unterscheiden, die du von dir selbst oder anderen hast.",
    "60": "Du kannst deine Vorstellungskraft und Empfindsamkeit bewusst für deinen Selbstausdruck nutzen. Besonders hilfreich ist es, innere Bilder oder Ideen in etwas Konkretes zu übersetzen.",
    "90": "Dein tatsächliches Selbstbild kann mit deinen Idealen oder Erwartungen an dich kollidieren. Du darfst dich so wahrnehmen, wie du gerade bist, statt dich an einer Vorstellung davon zu messen, wer du sein solltest.",
    "120": "Fantasie und Einfühlungsvermögen können ein natürlicher Teil deines Selbstausdrucks sein. Achte darauf, deine Wahrnehmung immer wieder mit dem abzugleichen, was tatsächlich geschieht.",
    "180": "In Beziehungen kann es schwerfallen, zwischen deiner eigenen Identität und einem idealisierten Bild deines Gegenübers zu unterscheiden. Bewerte Begegnungen auch danach, was du tatsächlich erlebst, nicht nur danach, was du dir davon erhoffst."
  },
  "0-9": {
    "0": "Dein Selbstbild ist eng mit Tiefe, Selbstbestimmung und Veränderung verbunden. Du kannst dich grundlegend weiterentwickeln, solltest aber nicht jede Unsicherheit durch Kontrolle lösen wollen.",
    "60": "Du kannst aus tiefgreifenden Erfahrungen bewusst Erkenntnisse gewinnen und alte Selbstbilder verändern. Entscheidend ist, dass du aus dem, was du erkennst, auch neue Entscheidungen ableitest.",
    "90": "Wenn du dich in deiner Selbstbestimmung bedroht fühlst, kann ein starkes Bedürfnis nach Kontrolle entstehen. Du darfst lernen, zwischen dem zu unterscheiden, was du beeinflussen kannst, und dem, was sich deiner Kontrolle entzieht.",
    "120": "Du kannst intensive Erfahrungen häufig gut nutzen, um dich selbst besser zu verstehen und weiterzuentwickeln. Dabei muss nicht jede Veränderung erst durch eine Krise ausgelöst werden.",
    "180": "In Begegnungen können Fragen nach Einfluss, Kontrolle und Selbstbestimmung besonders deutlich werden. Prüfe, ob du auf eine tatsächliche Grenzüberschreitung reagierst oder aus Angst vor Machtverlust in einen Konflikt gerätst."
  },
  "1-2": {
    "0": "Denken und Fühlen sind bei dir eng miteinander verbunden. Gespräche können dir helfen, deine Gefühle zu verstehen, doch nicht jeder Gedanke entspricht automatisch dem, was du emotional brauchst.",
    "60": "Du kannst durch Worte und Gespräche bewusst Zugang zu deinen Gefühlen finden. Wenn du aussprichst, was dich bewegt, werden auch deine Bedürfnisse und Grenzen klarer.",
    "90": "Du kannst eine Situation rational längst verstanden haben und dich emotional trotzdem noch darin befinden. Nur weil du weißt, warum dich etwas verletzt, bedeutet das nicht, dass du es bereits verarbeitet hast.",
    "120": "Du findest häufig leicht Worte für das, was in dir vorgeht. Das hilft dir, dich und andere emotional zu verstehen, ohne dass jedes Gefühl eine Erklärung braucht.",
    "180": "Dein Verstand kann dir etwas anderes sagen als dein Gefühl, besonders in Gesprächen und Konflikten. Du darfst beide Ebenen ernst nehmen, statt deine Gefühle mit rationalen Argumenten zu widerlegen."
  },
  "1-3": {
    "0": "Dein emotionales Wohlbefinden ist eng mit Zuneigung, Nähe und Harmonie verbunden. Du darfst darauf achten, dich nicht anzupassen, nur um die Zuwendung eines Menschen zu behalten.",
    "60": "Du kannst durch liebevollen Austausch, Kreativität und kleine Gesten bewusst für emotionale Geborgenheit sorgen. Deine eigenen Bedürfnisse dürfen dabei genauso wichtig sein wie die anderer Menschen.",
    "90": "Du kannst Harmonie bewahren wollen, obwohl deine Gefühle dir zeigen, dass etwas nicht stimmt. Echte Verbindung sollte nicht davon abhängen, dass du deine Bedürfnisse zurückstellst.",
    "120": "Zuneigung, Genuss und liebevolle Begegnungen können dir auf natürliche Weise emotionale Sicherheit geben. Du darfst dabei auch unangenehme Gefühle zeigen, ohne die Verbindung infrage zu stellen.",
    "180": "Das, was du in Beziehungen wertschätzt, kann sich von dem unterscheiden, was du emotional brauchst. Nicht jede schöne oder vertraute Verbindung gibt dir tatsächlich Geborgenheit."
  },
  "1-4": {
    "0": "Gefühle lösen bei dir möglicherweise sehr schnell einen Handlungsimpuls aus. Gerade bei Verletzungen kann es helfen, kurz innezuhalten, bevor du reagierst, um zu erkennen, welches Bedürfnis eigentlich dahintersteht.",
    "60": "Du kannst emotionale Bedürfnisse bewusst in Handlungen umsetzen, etwa indem du eine Grenze aussprichst. Dadurch musst du nicht erst warten, bis sich Ärger oder Anspannung aufgestaut haben.",
    "90": "Ärger kann bei dir schneller sichtbar werden als die Verletzung darunter. Ein Moment Abstand hilft dir zu erkennen, ob du gerade Schutz, Verständnis oder eine tatsächliche Veränderung brauchst.",
    "120": "Gefühle und Handlungskraft können bei dir leicht zusammenfinden. Bewegung und bewusstes Handeln können dir helfen, mit emotionalen Belastungen umzugehen, ohne deine Gefühle dabei zu übergehen.",
    "180": "Die Handlungen anderer können bei dir starke emotionale Reaktionen auslösen. Du darfst unterscheiden, ob ein Verhalten tatsächlich deine Grenze überschreitet oder ob es vor allem etwas in dir berührt."
  },
  "1-5": {
    "0": "Deine Gefühle sind eng mit deiner Suche nach Sinn und Bedeutung verbunden. Du findest darin oft Hoffnung, musst aber nicht aus jeder schmerzhaften Erfahrung sofort etwas Positives ziehen.",
    "60": "Du kannst belastende Gefühle bewusst aus einer neuen Perspektive betrachten. Das hilft dir, wieder Orientierung zu finden, ohne kleinzureden, was dich ursprünglich verletzt hat.",
    "90": "Starke Gefühle können durch große Erwartungen oder weitreichende Interpretationen zusätzlich verstärkt werden. Ein schwieriger Moment muss nicht sofort eine Aussage über dein ganzes Leben sein.",
    "120": "Du findest häufig von selbst einen weiteren Blickwinkel, wenn dich etwas emotional belastet. Deine Zuversicht kann dir Halt geben, solange du auch Enttäuschung zulässt.",
    "180": "Dein Wunsch nach neuen Erfahrungen kann mit deinem Bedürfnis nach emotionaler Sicherheit kollidieren. Entwicklung muss nicht bedeuten, alles Vertraute hinter dir zu lassen."
  },
  "1-6": {
    "0": "Du kannst deine Gefühle stark kontrollieren und trotz emotionaler Belastung weiter funktionieren. Unterstützung und Ruhe darfst du dir auch erlauben, bevor du an deine Grenzen kommst.",
    "60": "Du kannst emotionale Sicherheit bewusst über Verlässlichkeit, Routinen und klare Grenzen aufbauen. Struktur hilft dir besonders dann, wenn sie deinen Gefühlen Raum gibt, statt sie zu unterdrücken.",
    "90": "Du kannst sehr streng mit dir selbst werden, wenn deine Gefühle nicht deinen Erwartungen entsprechen. Dabei musst du nicht stärker oder vernünftiger sein, als du dich gerade fühlst.",
    "120": "Du findest häufig Halt darin, dir selbst verlässlich zu begegnen und klare Grenzen zu setzen. Diese Stabilität ist eine Stärke, bedeutet aber nicht, dass du alles allein bewältigen musst.",
    "180": "Du kannst dir Nähe und Unterstützung wünschen und gleichzeitig Schwierigkeiten haben, sie anzunehmen. Selbstständigkeit und emotionale Verbundenheit müssen sich nicht ausschließen."
  },
  "1-7": {
    "0": "Deine Gefühlswelt ist eng mit deinem Bedürfnis nach Freiheit und Unabhängigkeit verbunden. Wenn eine Situation zu eng wird, kannst du dich plötzlich distanzieren; es hilft, deinen Wunsch nach Freiraum frühzeitig auszusprechen.",
    "60": "Du kannst bewusst neue Wege finden, mit deinen Gefühlen umzugehen, wenn alte Reaktionen dir nicht mehr helfen. Abstand und ein Perspektivwechsel können dir neue Möglichkeiten eröffnen.",
    "90": "Du kannst Nähe suchen und dich kurz darauf eingeengt fühlen. Prüfe, ob du wirklich Abstand von einem Menschen brauchst oder lediglich Raum, um deine Gefühle zu sortieren.",
    "120": "Du kannst emotionale Veränderungen vergleichsweise leicht annehmen und neue Perspektiven finden. Deine Fähigkeit, unabhängig zu bleiben, darf auch mit beständigen Beziehungen vereinbar sein.",
    "180": "Dein Bedürfnis nach Geborgenheit kann in Konflikt mit deinem Wunsch nach Freiheit geraten. Du darfst lernen, Raum für dich zu schaffen, ohne dafür jede Verbindung infrage zu stellen."
  },
  "1-8": {
    "0": "Deine Gefühle können stark von Stimmungen, inneren Bildern und den Emotionen anderer geprägt sein. Dabei ist es wichtig zu unterscheiden, was du tatsächlich selbst fühlst und was du in einer Situation wahrnimmst oder dir vorstellst.",
    "60": "Du hast möglicherweise ein feines Gespür für die Gefühle und Stimmungen anderer Menschen. Dabei darfst du lernen, zwischen dem zu unterscheiden, was du selbst fühlst, und dem, was du bei anderen wahrnimmst.",
    "90": "Eigene Hoffnungen, Ängste und die Stimmungen anderer können sich in deiner Wahrnehmung vermischen. Nicht alles, was du intensiv fühlst, entspricht automatisch dem, was tatsächlich im Außen geschieht.",
    "120": "Du kannst emotionale Zwischentöne und Stimmungen häufig intuitiv wahrnehmen. Deine Feinfühligkeit ist eine Stärke, solange du deine Wahrnehmung nicht mit Gewissheit über die Gefühle anderer verwechselst.",
    "180": "In nahen Beziehungen kann es schwerfallen, zwischen deinen eigenen Gefühlen und deinen Vorstellungen von den Gefühlen anderer zu unterscheiden. Nachfragen hilft dir, Nähe zu erleben, ohne über die tatsächliche Gefühlswelt deines Gegenübers zu spekulieren."
  },
  "1-9": {
    "0": "Gefühle können bei dir besonders intensiv sein, vor allem wenn Vertrauen, Nähe oder Verlust berührt werden. Du darfst diese Intensität wahrnehmen, ohne jede Unsicherheit durch Kontrolle auflösen zu müssen.",
    "60": "Du kannst emotionale Erfahrungen bewusst nutzen, um wiederkehrende Muster zu erkennen. Daraus kann Veränderung entstehen, wenn du aus deinen Erkenntnissen neue Handlungen und Entscheidungen ableitest.",
    "90": "Gefühle können bei dir sehr intensiv werden, besonders wenn Vertrauen oder Verlustängste eine Rolle spielen. In solchen Momenten ist es wichtig zu erkennen, ob du auf die gegenwärtige Situation reagierst oder auf etwas, das du bereits erlebt hast.",
    "120": "Du kannst tiefgehende Gefühle häufig gut erfassen und daraus Erkenntnisse gewinnen. Dabei muss nicht jede Beziehung besonders intensiv sein, um emotional bedeutsam zu sein.",
    "180": "Nähe und Selbstschutz können in Beziehungen stark miteinander in Konflikt geraten. Du darfst lernen, Vertrauen zu entwickeln, ohne deine Grenzen aufzugeben oder deine innere Sicherheit von einem anderen Menschen abhängig zu machen."
  },
  "0-10": {
    "0": "Dein Selbstverständnis und dein Auftreten liegen eng beieinander. Andere können schnell wahrnehmen, was dich ausmacht, doch du darfst auch Seiten von dir zeigen, die nicht deinem gewohnten Selbstbild entsprechen.",
    "60": "Du kannst dein Auftreten bewusst nutzen, um deine tatsächliche Haltung sichtbar zu machen. Das hilft dir, dich authentisch zu zeigen, statt darauf zu warten, dass andere dich von selbst richtig einordnen.",
    "90": "Dein Auftreten kann anders wirken, als du dich selbst empfindest. Du darfst prüfen, ob deine erste Reaktion wirklich ausdrückt, was dir wichtig ist.",
    "120": "Dein Auftreten und dein Selbstverständnis ergänzen sich häufig auf natürliche Weise. Du kannst dich zeigen, ohne das Gefühl zu haben, eine Rolle spielen zu müssen.",
    "180": "Dein Selbstbild kann sich besonders durch Begegnungen und Beziehungen entwickeln. Andere Menschen können dir eigene Wünsche und Eigenschaften spiegeln, ohne dass sie bestimmen müssen, wer du bist."
  },
  "1-10": {
    "0": "Deine Gefühlswelt kann sich unmittelbar in deiner Präsenz zeigen, auch wenn du wenig aussprichst. Achte darauf, deinen eigenen emotionalen Zustand wahrzunehmen, bevor du dich von der Atmosphäre einer Begegnung bestimmen lässt.",
    "60": "Du kannst deine Gefühle bewusst in deiner Art ausdrücken, wie du anderen begegnest. Ehrliche Worte und Gesten helfen deinem Gegenüber, deine Bedürfnisse zu verstehen.",
    "90": "Du kannst auf andere anders wirken, als du dich emotional fühlst. Es ist wichtig, deine tatsächlichen Bedürfnisse auszusprechen, statt davon auszugehen, dass dein Gegenüber sie automatisch erkennt.",
    "120": "Deine Gefühle und dein Auftreten können sich leicht ergänzen. Andere nehmen möglicherweise intuitiv wahr, wie du dich fühlst, doch du entscheidest selbst, wem du dich wirklich öffnen möchtest.",
    "180": "Deine emotionalen Bedürfnisse werden dir möglicherweise besonders im Kontakt mit anderen bewusst. Du darfst Nähe und Geborgenheit erleben, ohne deine eigene innere Sicherheit vollständig von einer Beziehung abhängig zu machen."
  },
  "2-10": {
    "0": "Deine Gedanken und deine Sprache prägen dein Auftreten besonders stark. Du kannst dich gut über Kommunikation ausdrücken, darfst aber auch bewusst entscheiden, welche Wahrnehmungen du mit anderen teilen möchtest.",
    "60": "Du kannst Sprache gezielt nutzen, damit andere deine Absichten und deine Haltung besser verstehen. Klarheit entsteht oft schon dadurch, dass du aussprichst, was du tatsächlich meinst.",
    "90": "Was du sagst und wie du auf andere wirkst, kann unterschiedlich ankommen. Bei Missverständnissen hilft es dir, nachzufragen und deine Absicht zu erklären, statt sofort an dir selbst zu zweifeln.",
    "120": "Dein Auftreten und deine Art zu kommunizieren können sich natürlich ergänzen. Es fällt dir womöglich leicht, Kontakt aufzunehmen und dich verständlich auszudrücken.",
    "180": "Andere Sichtweisen können dich gedanklich besonders anregen. Du darfst offen für Rückmeldungen bleiben, ohne deine eigene Meinung ständig an die Reaktionen anderer anzupassen."
  },
  "3-10": {
    "0": "Dein Geschmack, deine Werte und dein Wunsch nach Verbindung können unmittelbar in deinem Auftreten sichtbar werden. Freundlichkeit muss dabei nicht zur Rolle werden, über die du Anerkennung suchst.",
    "60": "Du kannst durch Wertschätzung, Stil und Zugewandtheit bewusst angenehme Begegnungen gestalten. Dabei bist du nicht allein dafür verantwortlich, dass sich alle wohlfühlen.",
    "90": "Dein Wunsch nach Harmonie kann mit deiner eigentlichen Haltung in Konflikt geraten. Du darfst anderen freundlich begegnen und trotzdem klar zeigen, wenn etwas nicht deinen Werten entspricht.",
    "120": "Zugewandtheit und dein Gespür für Ästhetik können natürliche Bestandteile deiner Ausstrahlung sein. Es ist wichtig, dass deine Freundlichkeit deine eigenen Bedürfnisse nicht verdeckt.",
    "180": "Beziehungen können dir besonders deutlich zeigen, was du wertschätzt oder dir selbst noch nicht zugestehst. Du darfst erkennen, welche Eigenschaften du nicht nur bei anderen suchen, sondern auch selbst entwickeln möchtest."
  },
  "4-10": {
    "0": "Deine Entschlossenheit und Handlungskraft können in deinem Auftreten unmittelbar spürbar sein. Andere erleben dich möglicherweise als direkt, weshalb es wichtig ist, bewusst zu entscheiden, wann du handelst und wann du zunächst zuhörst.",
    "60": "Du kannst deine natürliche Präsenz bewusst nutzen, um eigene Vorhaben umzusetzen und Grenzen klar anzusprechen. Du musst dich nicht besonders laut durchsetzen, um wirksam zu sein.",
    "90": "Deine direkte Art kann bei anderen stärker ankommen, als du sie beabsichtigt hast. Es hilft dir zu prüfen, ob du gerade eine klare Grenze setzt oder aus innerer Anspannung reagierst.",
    "120": "Entschlossenheit kann ein natürlicher Teil deiner Präsenz sein. Du kannst auf neue Herausforderungen direkt zugehen, darfst aber auch Raum lassen, bevor du eine Entscheidung triffst.",
    "180": "In Begegnungen können unterschiedliche Interessen deinen Wunsch nach Durchsetzung besonders stark aktivieren. Du darfst klar für dich einstehen, ohne jede Meinungsverschiedenheit als Kampf zu erleben."
  },
  "5-10": {
    "0": "Zuversicht, Offenheit und der Wunsch nach Entwicklung können dein Auftreten stark prägen. Menschen erleben dich womöglich als ermutigend, doch du musst nicht immer mehr versprechen, als du gerade umsetzen kannst.",
    "60": "Du kannst bewusst neue Perspektiven und Möglichkeiten über Begegnungen erschließen. Daraus entsteht besonders viel, wenn du die Erkenntnisse daraus auch in konkrete Entscheidungen überführst.",
    "90": "Du kannst auf andere selbstsicherer wirken, als du dich tatsächlich fühlst. Du darfst Erwartungen realistisch halten und zeigen, was gerade noch Zeit braucht.",
    "120": "Offenheit und Zuversicht können natürliche Bestandteile deiner Ausstrahlung sein. Du kannst Menschen ermutigen, ohne dafür eigene Zweifel oder Schwierigkeiten verbergen zu müssen.",
    "180": "Andere Menschen können dir neue Möglichkeiten und Sichtweisen eröffnen. Dabei darfst du unterscheiden, welche Überzeugungen und Ziele wirklich zu dir gehören und welche du nur von anderen übernimmst."
  },
  "6-10": {
    "0": "Verantwortungsbewusstsein und Selbstbeherrschung können dein Auftreten stark prägen. Andere erleben dich möglicherweise als ernst und verlässlich, doch du musst nicht erst beweisen, dass du kompetent bist, um dich zeigen zu dürfen.",
    "60": "Du kannst durch klare Strukturen und Verlässlichkeit bewusst Sicherheit in neuen Situationen gewinnen. Nutze das als Unterstützung, nicht als Voraussetzung dafür, dass du dich überhaupt einbringst.",
    "90": "Dein Auftreten kann durch strenge Erwartungen an dich selbst gehemmt werden. Du musst nicht erst sicher sein, alles richtig zu machen, bevor du dich sichtbar machen darfst.",
    "120": "Verlässlichkeit und Ruhe können selbstverständlich zu deiner Präsenz gehören. Andere trauen dir Verantwortung zu, doch du darfst auch zeigen, wenn du selbst Unterstützung brauchst.",
    "180": "Erwartungen und Verpflichtungen können deine Art prägen, wie du Beziehungen gestaltest. Du darfst unterscheiden, welche Verantwortung du bewusst übernehmen möchtest und welche du allein übernimmst, um anderen gerecht zu werden."
  },
  "7-10": {
    "0": "Eigenständigkeit und unkonventionelles Verhalten können unmittelbar in deiner Präsenz sichtbar werden. Andere können dich schwer einschätzen, doch du musst nicht ständig anders sein, um deine Freiheit zu bewahren.",
    "60": "Du kannst deine Eigenart bewusst nutzen, um neue Wege in Begegnungen und Situationen zu finden. Kleine Veränderungen können dir Freiraum geben, ohne dass du alles Bestehende infrage stellen musst.",
    "90": "Wenn du dich durch Erwartungen eingeschränkt fühlst, kannst du abrupt auf Abstand gehen. Prüfe, ob deine Freiheit tatsächlich bedroht ist oder ob du lediglich eine klare Absprache brauchst.",
    "120": "Deine Individualität kann sich natürlich in deinem Auftreten zeigen. Du findest häufig eigene Lösungen, ohne dich zwingend von anderen abgrenzen zu müssen.",
    "180": "In Beziehungen können dich unabhängige und unkonventionelle Menschen besonders anziehen oder verunsichern. Du darfst deinen Wunsch nach Freiheit durch klare Absprachen gestalten, statt ihn nur über Distanz zu erleben."
  },
  "8-10": {
    "0": "Dein Auftreten kann stark von Empfindsamkeit und den Stimmungen deiner Umgebung geprägt sein. Wenn du dich auf andere einstellst, ist es wichtig, deine eigene Haltung trotzdem klar wahrzunehmen.",
    "60": "Du kannst deine Feinfühligkeit bewusst über deine Kommunikation und deine Art, anderen zuzuhören, ausdrücken. Dabei musst du nicht jede wahrgenommene Stimmung zu deiner Verantwortung machen.",
    "90": "Andere können dich anders wahrnehmen, als du dich selbst empfindest. Du darfst lernen, deine Haltung klar auszudrücken, statt dich an Vorstellungen darüber anzupassen, wie du wirken solltest.",
    "120": "Empfindsamkeit und ein Gespür für Atmosphäre können natürliche Bestandteile deiner Ausstrahlung sein. Klare Grenzen helfen dir, offen zu bleiben, ohne dich in den Wahrnehmungen anderer zu verlieren.",
    "180": "Du kannst Menschen stark aus deiner Vorstellung davon wahrnehmen, wer sie sein könnten. Achte darauf, deine Entscheidungen auch daran auszurichten, wie sich jemand tatsächlich verhält."
  },
  "9-10": {
    "0": "Deine Präsenz kann intensiv wirken, besonders weil du oft mehr wahrnimmst, als du von dir zeigst. Du darfst deine Stärke leben, ohne jede Reaktion anderer kontrollieren oder verstehen zu müssen.",
    "60": "Du kannst deine Präsenz bewusst nutzen, um tiefere Themen anzusprechen und Veränderungen anzustoßen. Dabei bist du nicht für jede Reaktion verantwortlich, die deine Offenheit bei anderen auslöst.",
    "90": "Wenn du dich eingeschränkt oder missverstanden fühlst, kann der Wunsch entstehen, die Situation zu kontrollieren. Du darfst unterscheiden, ob du gerade eine tatsächliche Grenze schützt oder aus innerer Unsicherheit reagierst.",
    "120": "Tiefe und Entschlossenheit können natürliche Bestandteile deiner Ausstrahlung sein. Du kannst Menschen auch dann ehrlich begegnen, wenn eine Situation nicht besonders intensiv ist.",
    "180": "In Beziehungen können Themen wie Einfluss, Vertrauen und Selbstschutz besonders sichtbar werden. Unterscheide, was dein Gegenüber tatsächlich tut, von dem, was sein Verhalten in dir auslöst."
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
