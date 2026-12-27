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
"Du findest Kraft, wenn du deinen eigenen Impulsen folgst, Initiative ergreifst und Neues wagst.",
"Beständigkeit, Sinnlichkeit und das Vertrauen in deinen eigenen Rhythmus können dir Halt geben.",
"Neugier, Austausch und unterschiedliche Perspektiven können deinem Inneren Lebendigkeit schenken.",
"Verbundenheit, emotionale Tiefe und ein Gefühl von Zugehörigkeit können für dich besonders bedeutsam sein.",
"Deine Lebendigkeit entfaltet sich dort, wo du dich authentisch ausdrückst und deiner Kreativität Raum gibst.",
"Du kannst Sinn darin finden, Zusammenhänge zu erkennen, Dinge zu verfeinern und etwas Wertvolles beizutragen.",
"Begegnung, Ausgewogenheit und ein Gespür für unterschiedliche Sichtweisen können deinen Weg prägen.",
"Du kannst dich besonders zu Tiefe, Wahrhaftigkeit und dem Verstehen verborgener Zusammenhänge hingezogen fühlen.",
"Freiheit, Sinnsuche und neue Horizonte können dein inneres Feuer nähren.",
"Selbstverantwortung, Ausdauer und das Aufbauen von etwas Tragfähigem können dir Orientierung geben.",
"Eigenständigkeit, Offenheit für neue Ideen und das Denken über Grenzen hinaus können dich inspirieren.",
"Intuition, Mitgefühl und ein Zugang zu deiner inneren Bild- und Gefühlswelt können deine Wahrnehmung prägen."];
const moon=[
"Emotionalen Raum findest du möglicherweise in Bewegung, unmittelbarem Ausdruck und der Freiheit, auf deine Gefühle zu reagieren.",
"Vertraute Rituale, körperliches Wohlbefinden und Ruhe können dir emotionale Sicherheit schenken.",
"Es kann dir helfen, Gefühle in Worte zu fassen, sie zu teilen und unterschiedliche Perspektiven zuzulassen.",
"Nähe, Geborgenheit und das Gefühl, mit deinen Empfindungen angenommen zu sein, können dich innerlich stärken.",
"Wärme, Wertschätzung und die Möglichkeit, deine Gefühle offen auszudrücken, können dir Geborgenheit geben.",
"Struktur, kleine Rituale und ein achtsamer Umgang mit deinen Bedürfnissen können dir helfen, innerlich zur Ruhe zu kommen.",
"Harmonie, gegenseitiges Verständnis und ein respektvoller Austausch können für dein emotionales Wohlbefinden wichtig sein.",
"Echte Nähe, Vertrauen und die Freiheit, auch intensive Gefühle wahrzunehmen, können dir Sicherheit geben.",
"Raum, Zuversicht und die Möglichkeit, Erlebnissen eine eigene Bedeutung zu geben, können dich emotional stärken.",
"Verlässlichkeit, klare Grenzen und Zeit, um Gefühle in deinem eigenen Rhythmus zu verarbeiten, können dir guttun.",
"Freiheit, geistiger Austausch und die Möglichkeit, auch anders empfinden zu dürfen, können dich entlasten.",
"Ruhe, Fantasie und ein geschützter Raum für deine Empfindsamkeit können dir helfen, bei dir anzukommen."];
const asc=[
"Du kannst dem Leben mit Direktheit, Entschlossenheit und einem natürlichen Impuls zum Handeln begegnen.",
"Deine Art, der Welt zu begegnen, kann von Ruhe, Bodenständigkeit und einem Gespür für das Wesentliche geprägt sein.",
"Du kannst auf andere neugierig, offen und beweglich wirken und Begegnungen über Austausch gestalten.",
"Du kannst deiner Umgebung mit Feingefühl und einem starken Gespür für Stimmungen begegnen.",
"Deine Präsenz kann Wärme, Ausdruckskraft und eine natürliche Lust an Gestaltung vermitteln.",
"Du kannst deine Umgebung aufmerksam wahrnehmen und mit einem Blick für Details auf neue Situationen reagieren.",
"Du kannst Menschen mit Offenheit, Diplomatie und einem Gespür für Atmosphäre begegnen.",
"Deine Präsenz kann intensiv, beobachtend und tiefgründig wirken; Vertrauen darf mit der Zeit wachsen.",
"Du kannst mit Entdeckergeist, Offenheit und einer Suche nach Sinn auf die Welt zugehen.",
"Du kannst auf andere gefasst, verlässlich und zielgerichtet wirken und Situationen zunächst bewusst einschätzen.",
"Du kannst der Welt auf eigenständige, unkonventionelle und ideenreiche Weise begegnen.",
"Du kannst auf deine Umgebung intuitiv, empfänglich und mit einem feinen Gespür für Zwischentöne reagieren."];
const houseTopics=["Identität und Selbstausdruck","Selbstwert und persönliche Ressourcen","Lernen und Kommunikation","Herkunft, Zuhause und innere Sicherheit","Kreativität, Lebensfreude und Ausdruck","Alltag, Fürsorge und Routinen","Beziehungen und Begegnung","Tiefe, Vertrauen und Wandlung","Sinn, Weltanschauung und Entwicklung","Berufung und öffentliche Rolle","Gemeinschaft, Netzwerke und Visionen","Rückzug, innere Welt und Verarbeitung"];
function label(l){return C.signs[Math.floor(C.norm(l)/30)];}
function point(l,r,start){const a=Math.PI-(l-start)*Math.PI/180;return [210+r*Math.cos(a),210+r*Math.sin(a)]}
function wheel(r,unknown){
 const start=r.angles?.asc||0,svg=S("svg",{viewBox:"0 0 420 420",role:"img","aria-label":unknown?"Tierkreis mit ungefähren Planetenpositionen":"Radix mit Tierkreis, Planeten, Achsen und zwölf Häusern"});
 svg.append(S("title",{},"Dein astrologischer Tierkreis"));
 const circle=(r,stroke,width=.7,fill="none")=>svg.append(S("circle",{cx:210,cy:210,r,fill,stroke,"stroke-width":width}));
 const line=(p,q,stroke,width=.7,opacity=1)=>svg.append(S("line",{x1:p[0],y1:p[1],x2:q[0],y2:q[1],stroke,"stroke-width":width,opacity}));
 function txt(p,val,color,size,weight="normal"){svg.append(S("text",{x:p[0],y:p[1],fill:color,"font-size":size,"text-anchor":"middle","dominant-baseline":"central","font-family":"Georgia, serif","font-weight":weight},val));}
 circle(198,"#bca16c",.7);circle(171,"#bca16c",.65);circle(151,"#826c4c",.6);circle(89,"#826c4c",.6);circle(76,"#745b3a",.5);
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
 if(r.angles)r.angles.cusps.forEach((v,i)=>{const axis=i%3===0;line(point(v,89,start),point(v,171,start),axis?"#f1d291":"#8a7753",axis?1.25:.65,.86);txt(point(v+C.norm(r.angles.cusps[(i+1)%12]-v)/2,98,start),String(i+1),"#c9b48c",10);if(axis)txt(point(v,162,start),["AC","IC","DC","MC"][i/3],"#f4d18c",9,"bold");});
 r.aspects.forEach(a=>{if(a.angle===0)return;const color=[60,120].includes(a.angle)?"#77a9cd":"#d98d85";line(point(r.planets[a.i].longitude,76,start),point(r.planets[a.j].longitude,76,start),color,a.orb<3?1:.6,.53);});
 // Spread neighbouring labels around the ring without changing their actual marked longitude.
 const p=r.planets.map((x,i)=>({i,l:C.norm(x.longitude)})).sort((a,b)=>a.l-b.l);
 let largest=-1,cut=0;p.forEach((x,i)=>{const gap=C.norm(p[(i+1)%p.length].l-x.l);if(gap>largest){largest=gap;cut=(i+1)%p.length;}});
 const order=p.slice(cut).concat(p.slice(0,cut));const base=order[0].l;
 const vals=order.map(x=>base+C.norm(x.l-base)),spaced=vals.slice();for(let i=1;i<spaced.length;i++)spaced[i]=Math.max(spaced[i],spaced[i-1]+12.5);
 const shift=spaced.reduce((s,v,i)=>s+v-vals[i],0)/spaced.length;
 order.forEach((x,i)=>{const actual=x.l,shown=spaced[i]-shift,planet=r.planets[x.i];line(point(actual,151,start),point(shown,125,start),"#c0a36a",.7,.8);svg.append(S("circle",{cx:point(actual,151,start)[0],cy:point(actual,151,start)[1],r:1.75,fill:"#f1d291"}));txt(point(shown,119,start),planet.glyph,"#f8dfaa",19);});
 $("wheel").replaceChildren(svg);
}
function row(name,pos,h,glyph=""){const el=E("div","table-row");const one=E("span","planet");if(glyph)one.append(E("b",null,glyph));one.append(document.createTextNode(name));el.append(one,E("span",null,pos),E("span",null,h||"—"));return el;}
function card(name,glyph,value){const a=E("div","mini");a.append(E("div","glyph",glyph),E("span",null,name),E("strong",null,value));return a;}
function reading(name,glyph,l,text,h){const d=E("article","reading");d.append(E("h3",null,glyph+" "+name+" · "+label(l)),E("p",null,text[Math.floor(C.norm(l)/30)]));if(h)d.append(E("p","house","Haus "+h+" · "+houseTopics[h-1]));return d;}
const animalHints=["findig, aufmerksam und anpassungsfähig","beständig, geduldig und verlässlich","mutig, eigenständig und entschlossen","feinfühlig, diplomatisch und friedensorientiert","visionär, ausdrucksstark und kraftvoll","beobachtend, intuitiv und umsichtig","freiheitsliebend, lebendig und beweglich","kreativ, empathisch und harmonieorientiert","neugierig, einfallsreich und flexibel","aufmerksam, direkt und gewissenhaft","loyal, aufrichtig und verantwortungsbewusst","warmherzig, großzügig und lebensfroh"];
const elementHints=["Wachstum und Entfaltung","Begeisterung und Ausdruck","Stabilität und Erdung","Klarheit und Struktur","Tiefe und Anpassungsfähigkeit"];
const birthHints={1:"Eigeninitiative und den Mut, deinen eigenen Weg zu gehen.",2:"Einfühlungsvermögen und ein Gespür für Verbindung.",3:"Kreativität, Ausdruck und die Freude am Austausch.",4:"Verlässlichkeit, Struktur und praktische Umsetzung.",5:"Neugier, Flexibilität und die Freude an Veränderung.",6:"Fürsorge, Verantwortungsgefühl und Harmonie.",7:"Tiefgang, Beobachtungsgabe und die Suche nach Erkenntnis.",8:"Gestaltungskraft, Entschlossenheit und Selbstverantwortung.",9:"Mitgefühl, Weitblick und Verständnis für andere.",11:"Intuition, Sensibilität und Inspiration.",22:"Die Fähigkeit, Ideen in etwas Tragfähiges zu übersetzen.",33:"Mitgefühl, Ausdruck und das Potenzial, andere zu ermutigen."};
const lifeHints={1:"Deinen eigenen Weg zu gestalten und deiner inneren Führung zu vertrauen.",2:"Verbindung, Eigenständigkeit und Feinfühligkeit in Einklang zu bringen.",3:"Deine Kreativität und deine authentische Stimme zu entfalten.",4:"Etwas Tragfähiges aufzubauen, ohne dich in starren Strukturen zu verlieren.",5:"Freiheit und Veränderung mit bewusster Selbstverantwortung zu verbinden.",6:"Fürsorge zu leben, ohne deine eigenen Bedürfnisse zu vergessen.",7:"Erkenntnis, Vertrauen und innere Weisheit miteinander zu verbinden.",8:"Deine Gestaltungskraft verantwortungsvoll einzusetzen und deinen Wert anzuerkennen.",9:"Mitgefühl zu leben und Vergangenes bewusst loszulassen.",11:"Deiner Intuition zu vertrauen und sie geerdet auszudrücken.",22:"Deine Visionen Schritt für Schritt in die Wirklichkeit zu bringen.",33:"Mitgefühl und Inspiration zu verkörpern, ohne dich selbst zu verlieren."};
function shortEnergy(title,glyph,value,description){const d=E("article","reading");d.append(E("h3",null,glyph+" "+title+" · "+value),E("p",null,description));return d;}
function render(r,date,time,zone,unknown,ambigMoon){
 const a=r.angles,p=r.planets,base=C.foundation(date);
 $("birth-summary").textContent=date.split("-").reverse().join(".")+(unknown?" · Uhrzeit unbekannt":" · "+time)+" · "+place.label+" · "+zone;
 wheel(r,unknown);
 $("chart-note").textContent=unknown?"Ungefähre Planetenpositionen zur Ortszeit 12:00. Der Mond kann im Tagesverlauf sein Zeichen wechseln; keine Achsen oder Häuser.":a?"Tropischer Tierkreis · Placidus · geozentrisch":"Bei diesem polnahen Geburtsort zeigen wir keine Placidus-Häuser oder Achsen.";
 $("big-three").replaceChildren(card("Sonne","☉",label(p[0].longitude)),card("Mond","☽",ambigMoon?"Nicht eindeutig":label(p[1].longitude)),card("Aszendent","↑",a?label(a.asc):"Nicht berechnet"),card("Chin. Astrologie","◇",base.chinese),card("Geburtstagszahl","✦",base.birthLabel),card("Lebenszahl","✧",base.lifeLabel));
 const views=[reading("Deine Sonne","☉",p[0].longitude,sun,p[0].house)];
 if(!ambigMoon)views.push(reading("Dein Mond","☽",p[1].longitude,moon,p[1].house));
 else {const v=E("article","reading");v.append(E("h3",null,"☽ Dein Mond"),E("p",null,"An deinem Geburtstag wechselt der Mond möglicherweise sein Zeichen. Für eine eindeutige Deutung benötigen wir deine genaue Geburtsuhrzeit."));views.push(v);}
 if(a)views.push(reading("Dein Aszendent","↑",a.asc,asc,null));
 else{const v=E("article","reading");v.append(E("h3",null,"↑ Dein Aszendent"),E("p",null,unknown?"Der Aszendent hängt von der Geburtsuhrzeit ab. Mit einer genauen Uhrzeit können wir ihn berechnen.":"Für diesen polnahen Ort wird der Aszendent in dieser Version nicht berechnet."));views.push(v);}
 views.push(shortEnergy("Chinesische Grundenergie","◇",base.chinese,"Dein Jahreszeichen steht für diese Qualitäten: "+animalHints[base.animal]+". Dein Jahreselement ergänzt sie um "+elementHints[base.element]+"."),shortEnergy("Deine Geburtstagszahl","✦",base.birthLabel,"Sie verweist symbolisch auf "+birthHints[base.birth]),shortEnergy("Deine Lebenszahl","✧",base.lifeLabel,"Dein Entwicklungsweg lädt dich ein: "+lifeHints[base.life]));
 $("readings").replaceChildren(...views);
 $("positions").replaceChildren(row("Planet","Zeichen / Grad","Haus"),...p.map(x=>row(x.name,C.position(x.longitude),x.house?String(x.house):"",x.glyph)));
 if(a)$("positions").append(row("Aszendent",C.position(a.asc),"1","↑"),row("MC",C.position(a.mc),"10",""));
 $("house-details").hidden=!a;$("houses").replaceChildren(...(a?a.cusps.map((v,i)=>row("Haus "+(i+1),C.position(v),"")):[]));
 $("aspects").replaceChildren(...r.aspects.slice().sort((x,y)=>x.orb-y.orb).map(x=>row(p[x.i].name+" – "+p[x.j].name,x.type,x.orb.toFixed(1).replace(".",",")+"°")));
 if(!r.aspects.length)$("aspects").append(E("p","muted","Keine Aspekte innerhalb der berücksichtigten Orben."));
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
  render(r,date,time,zone,unknown,uncertain);
 }catch(e){errors(e.message||"Die Berechnung konnte nicht abgeschlossen werden.");}
});
})();
