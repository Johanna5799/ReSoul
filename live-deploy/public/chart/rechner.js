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
  "Du besitzt die Kraft, Dinge in Bewegung zu bringen, noch bevor alle Fragen geklärt sind. Neue Herausforderungen und die Freiheit, deinen eigenen Weg zu gestalten, können dich innerlich beleben. Deine Entschlossenheit wird besonders wertvoll, wenn du deine Energie in das investierst, was dir wirklich entspricht, statt sie in jedem Widerstand zu verlieren.",
  "Du besitzt die Fähigkeit, aus etwas Kleinem mit Geduld etwas Wertvolles und Beständiges aufzubauen. Sinnliche Erfahrungen, Natur und das Gefühl, auf dem aufzubauen, was du bereits geschaffen hast, können dir viel Kraft geben. Du darfst dir diese Sicherheit bewahren und trotzdem offen für Veränderungen bleiben, wenn etwas nicht mehr zu dir passt.",
  "Du besitzt die Fähigkeit, Zusammenhänge zu erkennen, unterschiedliche Sichtweisen miteinander zu verbinden und Wissen lebendig zu vermitteln. Neue Eindrücke und anregende Gespräche können deine Energie wecken. Wenn du aus der Vielfalt deiner Gedanken eine eigene Haltung formst, wird deine Neugier zu etwas, das nicht nur dich, sondern auch andere weiterbringt.",
  "Du besitzt die Fähigkeit, anderen Menschen ein Gefühl von Zuhause zu geben. Durch deine Fürsorge, deine emotionale Tiefe und dein Gespür für die Bedürfnisse anderer kannst du einen Raum schaffen, in dem Menschen sich angenommen und geborgen fühlen.\n\nDarin liegt eine deiner größten Stärken. Doch während du andere emotional nährst, darfst du nicht vergessen, dass auch du Geborgenheit brauchst, ohne dafür etwas geben oder leisten zu müssen.",
  "Du besitzt die Kraft, durch deine Begeisterung und deinen ganz eigenen Ausdruck etwas in anderen Menschen zu bewegen. Wenn du kreativ sein, gestalten und dein Herz in etwas hineinlegen kannst, fühlst du dich lebendig. Dein inneres Feuer gehört dir – du darfst es zeigen, auch wenn gerade niemand zusieht oder dir Anerkennung dafür gibt.",
  "Du besitzt die Fähigkeit, das zu erkennen, was anderen entgeht, und aus diesem Verständnis etwas Sinnvolles entstehen zu lassen. Es kann dich erfüllen, deine Fähigkeiten einzusetzen und etwas im Leben anderer zu verbessern. Doch nicht alles, was du wahrnimmst, musst du auch verändern. Dein Wert besteht unabhängig davon, wie viel du für andere leistest.",
  "Du besitzt die Fähigkeit, Menschen miteinander zu verbinden und auch dort verschiedene Perspektiven zu verstehen, wo andere nur Gegensätze sehen. Schönheit, Austausch und echte Gegenseitigkeit können dich innerlich beleben. Dabei darfst du deine eigene Wahrheit nicht aus dem Blick verlieren, nur um zwischen anderen Wahrheiten zu vermitteln.",
  "Du besitzt die Fähigkeit, hinter die Fassade zu blicken und dich auch mit den Seiten des Lebens auseinanderzusetzen, vor denen andere zurückschrecken. Wahrheit, tiefe Erfahrungen und das Überwinden alter Muster können dir Kraft geben. Deine eigentliche Stärke liegt nicht darin, alles zu kontrollieren, sondern darin, dich zu verändern, wenn etwas nicht mehr deiner Wahrheit entspricht.",
  "Du besitzt die Fähigkeit, auch in schwierigen Erfahrungen einen größeren Zusammenhang zu erkennen. Neue Erkenntnisse, Freiheit und das Weitergeben von Wissen können dich innerlich beleben. Dabei geht es nicht darum, für alles eine Antwort zu haben. Gerade die Bereitschaft, deine eigene Wahrheit immer wieder zu hinterfragen, lässt dich weiter wachsen.",
  "Du besitzt die Fähigkeit, aus einer Vorstellung etwas Tragfähiges zu machen und auch dann dranzubleiben, wenn der Weg nicht einfach ist. Es kann dich erfüllen, Verantwortung zu übernehmen und aus eigener Kraft etwas aufzubauen. Doch du bist mehr als das, was du erreichst. Deine Stärke darf auch darin sichtbar werden, dir selbst Pausen und Unterstützung zu erlauben.",
  "Du besitzt die Fähigkeit, Möglichkeiten zu erkennen, die außerhalb gewohnter Denkweisen liegen. Neue Ideen, geistige Freiheit und der Austausch mit Menschen, die etwas verändern möchten, können dich innerlich beleben. Deine Individualität muss niemandem etwas beweisen – sie wird besonders kraftvoll, wenn du sie nutzt, um etwas Eigenes in eine Gemeinschaft einzubringen.",
  "Du besitzt die Fähigkeit, Menschen mit ihrer inneren Welt in Verbindung zu bringen und auch das wahrzunehmen, was sich nicht leicht in Worte fassen lässt. Kreativität, Mitgefühl und ein Gefühl von tieferer Verbundenheit können dich nähren. Dabei darfst du deine eigenen Bedürfnisse ebenso ernst nehmen wie die Empfindungen, für die du so offen bist."
];
const moon=[
  "Was du fühlst, spürst du meist unmittelbar. Wenn dich etwas verletzt, entsteht möglicherweise zuerst Wut oder der Drang, etwas zu verändern. Hinter dieser Reaktion verbirgt sich häufig dein Bedürfnis nach Selbstbestimmung. Es geht nicht darum, deine emotionale Kraft zu unterdrücken, sondern zu verstehen, was sie dir über deine Bedürfnisse zeigt.",
  "Du findest inneren Halt in den Dingen, die sich vertraut, ruhig und beständig anfühlen. Eine liebevolle Berührung, die Natur oder ein vertrauter Rhythmus können dir helfen, wieder bei dir anzukommen. Wenn sich etwas verändert, darfst du dir Zeit geben – und zugleich erkennen, wann das Vertraute dir nicht mehr die Sicherheit bietet, die du suchst.",
  "Manchmal wird dir erst bewusst, was du fühlst, wenn du darüber sprichst. Austausch, neue Gedanken und ein Gespräch, in dem du dich verständlich machen kannst, geben dir emotionalen Raum. Doch nicht alles, was du fühlst, muss sofort erklärt werden. Manches darf einfach in dir da sein, bevor du die richtigen Worte dafür findest.",
  "Du kannst dich emotional besonders tief mit Menschen, Erinnerungen und Orten verbunden fühlen, die dir Geborgenheit schenken. Du brauchst ein Gefühl von Zugehörigkeit, in dem du dich nicht erst schützen oder erklären musst. Gerade weil du Nähe so intensiv wahrnehmen kannst, darfst du lernen, dir selbst ebenso viel Wärme zu geben, wie du in vertrauten Beziehungen suchst.",
  "Wenn du einem Menschen dein Herz öffnest, möchtest du spüren, dass deine Zuneigung wirklich ankommt. Wärme, Wertschätzung und gemeinsames Erleben können dich emotional stärken. Falls du dich übersehen fühlst, darfst du deine Verletzlichkeit zeigen, statt hinter Stolz oder einem Lächeln zu verstecken, dass dir etwas gefehlt hat.",
  "Wenn dich etwas emotional beschäftigt, suchst du häufig nach dem Grund dafür und danach, was du konkret verändern kannst. Ordnung, vertraute Abläufe und kleine Schritte können dir Sicherheit geben. Doch ein Gefühl ist nicht automatisch ein Problem, das du lösen musst. Manchmal darfst du dir selbst Verständnis schenken, bevor du nach einer Lösung suchst.",
  "Du kannst Spannungen zwischen Menschen schnell bemerken und dich innerlich besonders wohlfühlen, wenn Begegnungen ausgeglichen und respektvoll sind. Doch wenn du den Frieden bewahrst, indem du deine eigenen Gefühle verschweigst, geht ein Teil von dir darin verloren. Auch deine Bedürfnisse dürfen in einer harmonischen Beziehung Platz haben.",
  "Du fühlst nicht unbedingt laut, aber du kannst Dinge tief erleben. Vertrauen, emotionale Ehrlichkeit und das Gefühl, dich einem Menschen wirklich öffnen zu können, sind für dich besonders bedeutsam. Wenn Vertrauen erschüttert wird, darfst du wahrnehmen, was dich verletzt, statt allein über Kontrolle oder Rückzug wieder Sicherheit schaffen zu wollen.",
  "Wenn dich etwas belastet, kann es dir helfen, den gewohnten Rahmen zu verlassen und eine neue Perspektive zu finden. Bewegung, Freiheit und das Gefühl, dass dein Leben mehr Möglichkeiten bereithält, können dich emotional aufrichten. Doch du musst nicht in jedem Schmerz sofort einen tieferen Sinn erkennen. Auch Enttäuschung darf Teil deines Weges sein.",
  "Du kannst emotionalen Halt darin finden, selbstständig zu sein und zu wissen, dass du auf dich zählen kannst. Vielleicht übernimmst du Verantwortung, auch wenn du innerlich längst müde bist. Es ist eine Stärke, dich selbst führen zu können. Eine ebenso große Stärke liegt darin, zu erkennen, wann du Nähe, Ruhe oder Unterstützung brauchst.",
  "Du brauchst Raum, um deine Gefühle aus deiner eigenen Perspektive zu verstehen. Wenn eine Situation sehr emotional wird, kann dir etwas Abstand helfen, wieder klarer wahrzunehmen, was eigentlich in dir vorgeht. Du darfst diese Freiheit behalten, ohne dich innerlich von den Menschen zu entfernen, mit denen du dich verbunden fühlst.",
  "Du kannst von Stimmungen und emotionalen Zwischentönen tief berührt werden, auch wenn niemand etwas ausspricht. Rückzug, Musik, Kreativität oder einfach Ruhe können dir helfen, wieder deine eigene innere Welt zu spüren. Deine Empfindsamkeit ist wertvoll, wenn du erkennst, welche Gefühle wirklich zu dir gehören und welche du aus deinem Umfeld aufnimmst."
];
const asc=[
  "Wenn du einer neuen Situation begegnest, gehst du häufig eher auf sie zu, als abzuwarten, was andere tun. Deine Direktheit und Bereitschaft, Initiative zu ergreifen, können anderen Mut machen. Dabei darfst du dir Zeit geben, zu erkennen, ob dein erster Impuls wirklich deiner Absicht entspricht, bevor du daraus eine Handlung machst.",
  "Du begegnest dem Leben häufig mit einer Ruhe und Bodenständigkeit, die auch anderen Sicherheit geben können. Bevor du dich auf etwas einlässt, möchtest du spüren, ob es für dich stimmig und verlässlich ist. Dein eigenes Tempo ist eine Stärke – du darfst es bewahren und trotzdem neuen Erfahrungen Raum geben.",
  "Du begegnest dem Leben über Fragen, Beobachtung und den Austausch mit Menschen. Deine offene, neugierige Art kann anderen das Gefühl vermitteln, dass ein Gespräch mit dir viele neue Perspektiven eröffnet. Dabei darfst du selbst bestimmen, welchen Begegnungen und Eindrücken du deine Aufmerksamkeit wirklich schenken möchtest.",
  "Bevor du dich einer neuen Situation öffnest, nimmst du häufig erst wahr, wie sie sich anfühlt. Andere können in deiner feinfühligen, fürsorglichen Art Wärme und einen sicheren Anlaufpunkt finden. Doch nicht jede Atmosphäre, die du wahrnimmst, musst du verändern. Du darfst auch auf das achten, was dir selbst Sicherheit gibt.",
  "Deine Präsenz kann einen Raum verändern, auch wenn du nicht versuchst, im Mittelpunkt zu stehen. Deine Wärme und dein persönlicher Ausdruck können Menschen ermutigen, ebenfalls sichtbarer zu werden. Du darfst diese Ausstrahlung genießen, ohne dich verpflichtet zu fühlen, immer selbstbewusst, unterhaltsam oder besonders stark zu wirken.",
  "Du beobachtest häufig genauer, bevor du dich in eine neue Situation einbringst. Deine Aufmerksamkeit für Details und praktische Möglichkeiten kann anderen das Gefühl geben, dass Dinge bei dir in guten Händen sind. Doch du musst nicht erst alles verstanden oder verbessert haben, bevor du dich auf eine Erfahrung einlassen darfst.",
  "Du besitzt ein Gespür dafür, wie Begegnungen angenehm und respektvoll gestaltet werden können. Andere erleben dich dadurch häufig als offen, diplomatisch und zugewandt. Dabei darfst du deine eigene Haltung ebenso deutlich zeigen, wie du die Haltung anderer wahrnimmst – echte Verbindung braucht nicht, dass du dich selbst zurückstellst.",
  "Du nimmst häufig mehr wahr, als du von dir preisgibst. Bevor du dich einem Menschen öffnest, möchtest du verstehen, wem du wirklich begegnest. Diese Tiefe kann auf andere anziehend, aber auch schwer greifbar wirken. Deine Wahrnehmung ist eine Stärke – sie muss jedoch nicht dazu dienen, jede mögliche Verletzung vorherzusehen.",
  "Du gehst häufig mit Neugier und dem Wunsch nach neuen Erfahrungen auf das Leben zu. Deine Offenheit und Begeisterungsfähigkeit können andere ermutigen, über ihren gewohnten Horizont hinauszublicken. Dabei darfst du auch mit deinen eigenen Fragen und Unsicherheiten sichtbar sein, statt immer eine Richtung oder eine Antwort finden zu müssen.",
  "Du begegnest neuen Situationen häufig mit Bedacht und dem Wunsch, Verantwortung für dein Handeln zu übernehmen. Andere können dir schnell Verlässlichkeit und Kompetenz zutrauen. Doch du darfst auch die Seiten von dir zeigen, die Unterstützung brauchen oder noch lernen – deine Präsenz muss nicht jederzeit von Souveränität geprägt sein.",
  "Du begegnest dem Leben häufig aus einer eigenen Perspektive, statt dich sofort nach den Erwartungen deiner Umgebung zu richten. Gerade dadurch kannst du andere anregen, Gewohntes zu hinterfragen. Du darfst deine Individualität leben und dich zugleich verbunden fühlen, ohne dich für deine Eigenart erklären oder bewusst abgrenzen zu müssen.",
  "Du nimmst neue Menschen und Umgebungen häufig über dein Gespür für ihre Atmosphäre wahr. Deine empfängliche Art kann anderen das Gefühl geben, gesehen zu werden, ohne dass alles ausgesprochen werden muss. Dabei darfst du immer wieder zu dir zurückkehren und wahrnehmen, was du selbst willst, bevor du dich auf dein Gegenüber einstellst."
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
function reading(name,glyph,l,text){const d=E("article","reading"),role=text===sun?"Wesenskern und Lebenskraft":text===moon?"Gefühle und emotionale Bedürfnisse":"Auftreten und Begegnung mit dem Leben";d.append(E("h3",null,glyph+" "+name+" · "+label(l)),E("p","reading-role",role),E("p","reading-description",text[Math.floor(C.norm(l)/30)]));return d;}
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
