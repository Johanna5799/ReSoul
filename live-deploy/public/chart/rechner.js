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
    "0": "Dein Wille und deine Gefühle liegen eng beieinander. Wenn du etwas wirklich möchtest, kannst du dich mit deinem ganzen Inneren dafür einsetzen. Achte darauf, einen momentanen emotionalen Impuls nicht mit einer langfristigen Entscheidung zu verwechseln.",
    "60": "Deine bewussten Ziele und deine emotionalen Bedürfnisse können sich gegenseitig unterstützen. Du findest leichter heraus, was dir entspricht, wenn du dir Zeit nimmst, neben deinem Verstand auch dein Gefühl wahrzunehmen. Daraus kann eine innere Sicherheit entstehen, die deine Entscheidungen stärkt.",
    "90": "Was du bewusst anstrebst und was du emotional brauchst, kann sich widersprechen. Vielleicht willst du etwas verändern, während ein Teil von dir an der vertrauten Sicherheit festhält. Beide Bedürfnisse verdienen Raum, damit du nicht aus einem inneren Konflikt heraus handelst.",
    "120": "Deine bewussten Wünsche und deine Gefühle können auf natürliche Weise zusammenfinden. Wenn eine Entscheidung wirklich zu dir passt, spürst du häufig auch innerlich eine gewisse Übereinstimmung. Diese Verbindung hilft dir, dich selbst besser zu verstehen und deinen eigenen Entscheidungen zu vertrauen.",
    "180": "Selbstverwirklichung und emotionale Geborgenheit können sich für dich zeitweise wie Gegensätze anfühlen. Du möchtest deinen eigenen Weg gehen und gleichzeitig das Gefühl behalten, verbunden zu sein. Deine Entwicklung liegt darin, beide Seiten zu leben, statt eine für die andere aufzugeben."
  },
  "0-2": {
    "0": "Deine Gedanken, Überzeugungen und dein Selbstbild sind eng miteinander verbunden. Wenn dich etwas begeistert, kannst du deine Sicht besonders persönlich und überzeugend vermitteln. Du darfst lernen, zwischen deiner Meinung und deinem Wert als Mensch zu unterscheiden, damit neue Erkenntnisse dein Selbstbild erweitern können."
  },
  "0-3": {
    "0": "Deine Werte, dein Geschmack und deine Art zu lieben sind eng mit deinem Selbstbild verbunden. Du möchtest dich in den Menschen und Dingen wiederfinden, denen du deine Aufmerksamkeit schenkst. Die Verbindung zu dir selbst bleibt wichtig, auch wenn andere deine Art zu lieben oder deinen Ausdruck nicht gleichermaßen wertschätzen."
  },
  "0-4": {
    "0": "Dein Wille und deine Handlungskraft sind eng miteinander verbunden. Sobald du etwas wirklich möchtest, kann ein starker Drang entstehen, es aus eigener Kraft umzusetzen. Deine Entschlossenheit wird besonders wertvoll, wenn du sie bewusst ausrichtest, statt jede Herausforderung persönlich zu nehmen.",
    "60": "Du kannst deinen Willen aktiv in konkrete Schritte übersetzen. Wenn du ein Ziel als deins erkennst, kannst du Initiative ergreifen und auch Widerstände überwinden. Diese Verbindung wird stärker, wenn du deine Kraft in Vorhaben investierst, die dir tatsächlich wichtig sind.",
    "90": "Ein starker Wille kann bei dir mit Ungeduld und innerem Druck verbunden sein. Wenn etwas nicht so funktioniert, wie du es möchtest, kann der Impuls entstehen, noch mehr Kraft einzusetzen. Nicht jeder Widerstand verlangt Durchsetzung; manchmal erreichst du mehr, wenn du deine Energie neu ausrichtest.",
    "120": "Dein Wille und deine natürliche Handlungskraft können sich gegenseitig stärken. Du kannst zielgerichtet und mutig vorangehen, wenn du weißt, was du willst. Diese Kraft muss sich nicht ständig im Wettbewerb beweisen, sondern kann dir helfen, dein Leben aus eigener Initiative zu gestalten.",
    "180": "Dein Wunsch, selbst zu bestimmen, kann sich in Begegnungen besonders deutlich zeigen, wenn du auf den Willen anderer triffst. Unterschiedliche Interessen können einen starken Durchsetzungsimpuls auslösen. Du darfst für dich einstehen, ohne jede Gegenposition als Angriff auf deine Persönlichkeit zu verstehen."
  },
  "0-5": {
    "0": "Dein Selbstbild ist eng mit Wachstum, Überzeugungen und dem Sinn verbunden, den du deinen Erfahrungen gibst. Du kannst viel Zuversicht entwickeln, sobald du eine größere Möglichkeit erkennst. Deine Begeisterung wird tragfähig, wenn du deinen Vorstellungen auch realistische Grenzen und konkrete Schritte gibst.",
    "60": "Du kannst dein Selbstvertrauen durch neue Erfahrungen, Lernen und bewusstes Wachstum erweitern. Chancen können dir zeigen, dass mehr möglich ist, als du dir bisher zugetraut hast. Entscheidend ist, deine Erkenntnisse nicht nur zu sammeln, sondern im eigenen Leben umzusetzen.",
    "90": "Große Vorstellungen können dich motivieren und gleichzeitig unter Druck setzen. Vielleicht erwartest du von dir, immer mehr zu erreichen oder aus jeder Erfahrung sofort etwas Großes machen zu müssen. Dein Potenzial wird nicht kleiner, wenn du realistisch entscheidest, welche Möglichkeiten du tatsächlich verfolgen möchtest.",
    "120": "Zuversicht und Vertrauen in deine eigenen Möglichkeiten können dich von innen heraus stärken. Du erkennst häufig Chancen und einen größeren Sinn, wo andere sich zunächst auf Hindernisse konzentrieren. Dein Optimismus wird besonders wertvoll, wenn er auch Raum für kritische Fragen lässt.",
    "180": "Dein Wunsch nach Wachstum und deine eigenen Überzeugungen können durch die Erwartungen oder Weltanschauungen anderer herausgefordert werden. Eine Begegnung kann dich dazu bringen, größer zu denken, aber auch Erwartungen zu übernehmen, die nicht deine sind. Du darfst selbst bestimmen, was Erfolg und Entwicklung für dich bedeuten."
  },
  "0-6": {
    "0": "Dein Selbstbild kann eng mit Verantwortung, Disziplin und dem Anspruch, etwas leisten zu müssen, verbunden sein. Du kannst viel aufbauen, gerade weil du dich mit Grenzen auseinandersetzt und Ausdauer entwickelst. Dein Wert besteht aber auch dann, wenn du gerade nichts erreichst und dir selbst eine Pause erlaubst.",
    "60": "Du kannst deinen persönlichen Zielen durch Ausdauer, Geduld und klare Schritte eine stabile Form geben. Wenn du etwas aus eigener Kraft aufbaust, wächst auch dein Vertrauen in dich selbst. Diese Stärke kannst du bewusst nutzen, ohne aus jeder Aufgabe eine Pflicht machen zu müssen.",
    "90": "Du kannst hohe Anforderungen an dich selbst stellen und deine Leistungen erst spät anerkennen. Zwischen deinem Wunsch, dich frei zu entfalten, und einer inneren Stimme, die fragt, ob du gut genug bist, kann Spannung entstehen. Deine Entwicklung besteht darin, Verantwortung zu übernehmen, ohne deinen Selbstwert von deiner Leistung abhängig zu machen.",
    "120": "Ausdauer, Verantwortungsbewusstsein und Selbstdisziplin können deinen Selbstausdruck auf natürliche Weise stärken. Du kannst dir langfristige Ziele setzen und auch dann an ihnen festhalten, wenn der Erfolg noch nicht sichtbar ist. Erlaube dir neben dieser Beständigkeit auch, Freude an dem zu haben, was du bereits erreicht hast.",
    "180": "Dein Wunsch nach Selbstverwirklichung kann mit äußeren Erwartungen oder übernommenen Pflichten in Konflikt geraten. Vielleicht fühlst du dich besonders dann bewertet, wenn du deinen eigenen Weg gehst. Du darfst unterscheiden, welche Verantwortung wirklich zu dir gehört und welche Maßstäbe du nicht länger erfüllen musst."
  },
  "0-7": {
    "0": "Individualität und das Bedürfnis nach Freiheit können stark zu deinem Selbstbild gehören. Sobald du dich durch Regeln oder Erwartungen eingeengt fühlst, möchtest du möglicherweise etwas Grundlegendes verändern. Du darfst deine Eigenart leben, ohne jede Verpflichtung automatisch als Verlust deiner Freiheit zu empfinden.",
    "60": "Du kannst neue Ideen bewusst nutzen, um deine Persönlichkeit weiterzuentwickeln und deinen eigenen Weg zu gestalten. Ungewohnte Erfahrungen eröffnen dir Möglichkeiten, die du im Vertrauten vielleicht übersehen hast. Du musst nicht alles verändern, um freier zu leben.",
    "90": "Dein Wunsch nach einem klaren Selbstverständnis kann mit dem Drang kollidieren, dich von Erwartungen und Einschränkungen zu befreien. Anspannung kann entstehen, wenn du dich in einer Rolle festgelegt fühlst. Bewusste Veränderung hilft dir, aus deiner eigenen Überzeugung zu handeln, statt nur gegen etwas zu reagieren.",
    "120": "Individualität und neue Perspektiven können selbstverständlich zu deinem Selbstausdruck gehören. Du erkennst häufig eigene Wege, wenn bekannte Strukturen nicht zu dir passen. Deine Freiheit kann dabei auch in beständigen Entscheidungen sichtbar sein, die du aus Überzeugung getroffen hast.",
    "180": "In Begegnungen kann dein Wunsch nach Unabhängigkeit besonders deutlich werden, wenn andere ein festes Bild von dir haben. Freie, unkonventionelle Menschen können eigene Anteile in dir ansprechen, die mehr Raum brauchen. Du darfst deine Eigenart zeigen, ohne dafür Verbundenheit aufgeben zu müssen."
  },
  "0-8": {
    "0": "Deine Identität kann stark durch Empfindsamkeit, Vorstellungskraft und die Suche nach etwas Tieferem geprägt sein. Du kannst dich mit Ideen und Menschen so verbunden fühlen, dass deine eigenen Wünsche dabei an Kontur verlieren. Achte darauf, deine Ideale an deinen tatsächlichen Erfahrungen zu prüfen und dir selbst treu zu bleiben.",
    "60": "Du kannst Fantasie und Einfühlungsvermögen bewusst in deinen Selbstausdruck einbringen. Innere Bilder, kreative Ideen und feine Wahrnehmungen können dich zu etwas inspirieren, das auch andere berührt. Gib deinen Vorstellungen eine konkrete Form, damit aus Inspiration Wirklichkeit werden kann.",
    "90": "Zwischen deinem tatsächlichen Selbstbild und dem Menschen, den du gerne verkörpern würdest, kann eine Spannung entstehen. Vielleicht versuchst du, einem Ideal gerecht zu werden, obwohl es sich innerlich nicht stimmig anfühlt. Klarheit entsteht, wenn du Wünsche, Vorstellungen und die Wirklichkeit voneinander unterscheiden kannst.",
    "120": "Empfindsamkeit, Fantasie und die Fähigkeit, dich in andere Menschen einzufühlen, können deinen Selbstausdruck auf natürliche Weise bereichern. Du kannst Dinge vermitteln, für die sich nicht immer sofort Worte finden. Dabei ist es wertvoll, auch deiner eigenen Wahrnehmung im konkreten Leben einen festen Platz zu geben.",
    "180": "In Begegnungen können Bewunderung, Mitgefühl oder große Erwartungen beeinflussen, wie du dich selbst und andere wahrnimmst. Du kannst dich mit einem Bild identifizieren, das noch nicht dem entspricht, was du wirklich erlebst. Nähe und Inspiration dürfen bestehen, ohne dass du dich dafür in Vorstellungen verlierst."
  },
  "0-9": {
    "0": "Dein Selbstbild ist eng mit Tiefe, Selbstbestimmung und Transformation verbunden. Intensive Erfahrungen können dich dazu bewegen, alte Vorstellungen von dir selbst loszulassen und dich aus eigener Kraft neu auszurichten. Deine Stärke liegt darin, Veränderung zuzulassen, statt aus Angst vor Verletzlichkeit alles kontrollieren zu müssen.",
    "60": "Du kannst tiefgreifende Erfahrungen bewusst nutzen, um alte Muster und Selbstbilder zu hinterfragen. Wenn du erkennst, was dich bisher geprägt oder begrenzt hat, kannst du daraus neue Entscheidungen entwickeln. Diese Fähigkeit, dich selbst zu verändern, wird besonders kraftvoll, wenn du deinen Erkenntnissen Taten folgen lässt.",
    "90": "Wenn dein Selbstverständnis oder deine Selbstbestimmung bedroht scheint, kann ein starker Wunsch nach Kontrolle entstehen. Du kannst dabei viel innere Kraft entwickeln, aber auch in Kämpfen feststecken, die dich von dir selbst entfernen. Prüfe, was du tatsächlich verändern kannst und was du loslassen darfst.",
    "120": "Du kannst aus tiefgreifenden Erfahrungen Kraft gewinnen und alte Selbstbilder vergleichsweise natürlich verändern. Du erkennst häufig, wann etwas nicht mehr deiner Wahrheit entspricht, und kannst dich davon lösen. Deine innere Stärke wächst, wenn du diese Transformationsfähigkeit bewusst lebst, ohne erst auf eine Krise zu warten.",
    "180": "Macht, Einfluss und Selbstbestimmung können in Begegnungen besonders bedeutungsvoll für dich werden. Das Verhalten anderer kann dir zeigen, wo du deine eigene Stärke noch abgibst oder aus Unsicherheit versuchst, Kontrolle zu behalten. Du darfst deine Grenzen schützen, ohne deine Identität über einen Machtkampf definieren zu müssen."
  },
  "1-2": {
    "0": "Dein Denken und Fühlen greifen eng ineinander. Gespräche können dich emotional stark berühren, und indem du etwas aussprichst, verstehst du oft erst, was in dir vorgeht. Achte darauf, ob deine Gedanken ein Gefühl verständlicher machen oder ob sie es noch zusätzlich verstärken.",
    "60": "Du kannst deinen Gefühlen bewusst Worte geben und dadurch besser verstehen, was dich innerlich beschäftigt. Ein ehrliches Gespräch kann dir helfen, Bedürfnisse oder Grenzen zu erkennen, die dir zunächst noch unklar waren. Nutze Sprache auch dafür, dich selbst wahrzunehmen, statt sofort nach einer Lösung zu suchen.",
    "90": "Du kannst eine Situation rational längst verstanden haben und dich emotional trotzdem noch darin befinden. Nur weil du weißt, warum dich etwas verletzt, bedeutet das nicht, dass du es bereits verarbeitet hast. Gib deinen Gefühlen die Zeit, die sie brauchen, auch wenn dein Verstand schon weiter ist.",
    "120": "Du findest häufig auf natürliche Weise Worte für das, was du fühlst. Deine Fähigkeit, Gedanken und Emotionen miteinander zu verbinden, kann dir selbst und anderen helfen, innere Vorgänge besser zu verstehen. Du darfst Gefühle auch dann ernst nehmen, wenn du sie noch nicht erklären kannst.",
    "180": "In Gesprächen kann dir dein Verstand etwas anderes sagen als dein Gefühl, besonders wenn andere eine abweichende Sicht vertreten. Vielleicht versuchst du dann, eine Empfindung rational zu rechtfertigen oder zu widerlegen. Nimm deinen Gedanken und dein Gefühl als zwei unterschiedliche Informationen wahr, bevor du entscheidest."
  },
  "1-3": {
    "0": "Dein Bedürfnis nach emotionaler Geborgenheit ist eng mit deiner Art, Zuneigung zu geben und zu empfangen, verbunden. Liebevolle Begegnungen können dir besonders viel Sicherheit schenken. Dabei darfst du darauf achten, deine tatsächlichen Gefühle nicht hinter dem Wunsch zu verstecken, eine Verbindung harmonisch zu halten.",
    "60": "Du kannst dir durch Zuneigung, kleine Gesten, kreative Tätigkeiten und genussvolle Momente bewusst emotionale Geborgenheit schenken. Du besitzt auch die Fähigkeit, diese Wärme in Beziehungen weiterzugeben. Es ist wichtig, dass Fürsorge und Wertschätzung dabei nicht nur in eine Richtung fließen.",
    "90": "Der Wunsch, eine liebevolle Verbindung zu erhalten, kann mit deinen tatsächlichen emotionalen Bedürfnissen in Konflikt geraten. Vielleicht möchtest du Harmonie bewahren, obwohl dich etwas verletzt oder dir fehlt. Eine Beziehung wird nicht stimmiger, wenn du dafür einen Teil deiner Gefühle zurückhältst.",
    "120": "Zuneigung, Harmonie und sinnlicher Genuss können dir auf natürliche Weise emotionale Sicherheit geben. Du kannst Wärme in Begegnungen bringen und Menschen vermitteln, dass ihre Gefühle willkommen sind. Auch deine eigenen unbequemen Gefühle dürfen in liebevollen Beziehungen einen Platz haben.",
    "180": "Das, was dich in einer Beziehung anzieht und was dir emotional Sicherheit gibt, kann sich voneinander unterscheiden. Du kannst jemanden sehr mögen und dich dennoch nicht wirklich geborgen fühlen. Es hilft dir, beide Ebenen wahrzunehmen, statt eine schöne Verbindung allein an ihren harmonischen Momenten zu messen."
  },
  "1-4": {
    "0": "Gefühle und Handlungsimpulse können bei dir unmittelbar miteinander verbunden sein. Wenn dich etwas berührt oder verletzt, willst du möglicherweise sofort reagieren oder etwas verändern. Ein bewusster Moment zwischen Gefühl und Handlung hilft dir, deiner Kraft eine Richtung zu geben, die deinem tatsächlichen Bedürfnis entspricht.",
    "60": "Du kannst Gefühle bewusst in Bewegung und konkrete Handlungen übersetzen. Wenn du spürst, dass dir etwas nicht guttut, kannst du beispielsweise eine Grenze aussprechen oder dir Raum verschaffen. Nutze deine Handlungskraft frühzeitig, statt erst zu reagieren, wenn sich Anspannung angesammelt hat.",
    "90": "Ärger kann bei dir schneller sichtbar werden als das Gefühl, das darunterliegt. Wenn du dich verletzt oder übergangen fühlst, möchtest du möglicherweise schon handeln, bevor du weißt, was du brauchst. Eine kurze Pause hilft dir, zwischen dem ursprünglichen Gefühl und dem Impuls zur Reaktion zu unterscheiden.",
    "120": "Deine Gefühle können dir auf natürliche Weise Kraft und Mut zum Handeln geben. Du findest häufig wieder Zugang zu dir, indem du aktiv wirst, dich bewegst oder klar für ein Bedürfnis einstehst. Deine Energie wird besonders stimmig, wenn du nicht jedes unangenehme Gefühl sofort in eine Handlung verwandeln musst.",
    "180": "Die Handlungen anderer können deine Gefühle besonders stark berühren, vor allem wenn du dich übergangen oder bedrängt fühlst. Dadurch können der Wunsch nach Nähe und der Impuls, dich zu schützen, aufeinandertreffen. Es hilft, dein emotionales Bedürfnis und die konkrete Handlung deines Gegenübers getrennt zu betrachten."
  },
  "1-5": {
    "0": "Deine Gefühle sind eng mit deiner Suche nach Sinn und Bedeutung verbunden. Freude, Hoffnung und die Aussicht auf neue Möglichkeiten können deine Gefühlswelt besonders bereichern. Du darfst dennoch Schmerz und Enttäuschung ernst nehmen, ohne sofort eine positive Bedeutung darin finden zu müssen.",
    "60": "Du kannst bewusst einen neuen Blickwinkel finden, wenn dich eine Erfahrung emotional beschäftigt. Ein anregendes Gespräch, Lernen oder ein Ortswechsel kann dir helfen, wieder Hoffnung zu entwickeln. Dabei muss die neue Perspektive dein ursprüngliches Gefühl nicht entwerten.",
    "90": "Deine Gefühle können an Intensität gewinnen, wenn du aus einem Erlebnis weitreichende Schlüsse ziehst oder sehr große Erwartungen entwickelst. Eine Enttäuschung kann dann schnell mehr Raum einnehmen, als die Situation eigentlich verlangt. Betrachte zunächst, was wirklich geschehen ist, bevor du daraus eine Aussage über deine gesamte Zukunft machst.",
    "120": "Du kannst häufig auf natürliche Weise wieder Zuversicht finden, wenn dich eine Erfahrung belastet. Dein Blick für größere Zusammenhänge und deine emotionale Großzügigkeit können auch anderen Halt geben. Diese Fähigkeit bleibt wertvoll, wenn du unangenehme Gefühle nicht durch Optimismus überspringst.",
    "180": "Dein Bedürfnis nach emotionaler Sicherheit kann mit dem Wunsch nach Wachstum, Freiheit oder neuen Erfahrungen in Konflikt geraten. Vielleicht möchtest du weitergehen und zugleich etwas Vertrautes nicht verlieren. Suche nach einer Form von Sicherheit, die Entwicklung ermöglicht, statt dich ausschließlich an Gewohnheiten zu binden."
  },
  "1-6": {
    "0": "Deine Gefühle können eng mit Selbstkontrolle und dem Wunsch verbunden sein, Verantwortung zu übernehmen. Du kannst lange zuverlässig funktionieren, obwohl du innerlich eigentlich Trost, Ruhe oder Nähe brauchst. Verlässlichkeit bedeutet auch, für deine eigenen Bedürfnisse einzustehen, bevor du deine Belastungsgrenze erreichst.",
    "60": "Du kannst durch Beständigkeit, klare Grenzen und vertraute Abläufe bewusst emotionale Sicherheit aufbauen. Deine Fähigkeit, auch in schwierigen Zeiten Halt zu geben, kann dir selbst und anderen zugutekommen. Achte darauf, dass deine Strukturen Gefühle tragen, statt sie lediglich unter Kontrolle zu halten.",
    "90": "Wenn dich etwas emotional belastet, kann sehr schnell ein innerer Anspruch entstehen, stark, vernünftig oder gefasst bleiben zu müssen. Dadurch hältst du Gefühle vielleicht zurück, obwohl sie Aufmerksamkeit brauchen. Du musst deine Empfindungen nicht erst rechtfertigen, um dir Schutz und Unterstützung erlauben zu dürfen.",
    "120": "Du besitzt möglicherweise eine natürliche Fähigkeit, auch bei emotionaler Belastung Halt und Orientierung zu bewahren. Verlässlichkeit und klare Grenzen können dir helfen, Gefühle in deinem eigenen Tempo zu verarbeiten. Diese Stabilität ist wertvoll, solange du daraus nicht die Verpflichtung ableitest, immer alles allein zu bewältigen.",
    "180": "Dein Bedürfnis nach Geborgenheit kann mit dem Wunsch kollidieren, unabhängig und verantwortungsbewusst zu bleiben. Besonders in engen Beziehungen kann es schwerfallen, Unterstützung anzunehmen, obwohl du sie dir wünschst. Du darfst Nähe erleben, ohne das Gefühl zu haben, damit deine Selbstständigkeit aufzugeben."
  },
  "1-7": {
    "0": "Deine Gefühle können sich plötzlich verändern, wenn du neue Eindrücke erhältst oder dich emotional eingeengt fühlst. Unabhängigkeit und Freiraum sind eng mit deinem Bedürfnis nach Sicherheit verbunden. Sprich aus, wann du Raum für dich brauchst, bevor du dich hauptsächlich durch abrupten Rückzug schützt.",
    "60": "Du kannst bewusst neue Wege finden, mit deinen Gefühlen umzugehen, wenn vertraute Reaktionen dir nicht mehr helfen. Veränderungen, neue Blickwinkel und etwas Abstand können dir wieder Zugang zu deinen eigenen Bedürfnissen geben. Dadurch kann emotionale Freiheit auch ohne einen vollständigen Bruch entstehen.",
    "90": "Du kannst dir Nähe wünschen und dich kurz darauf überraschend eingeengt fühlen. Besonders wenn Gefühle intensiv werden, kann der Impuls entstehen, dich abrupt zu distanzieren. Prüfe, ob du tatsächlich Abstand von der Verbindung brauchst oder zunächst nur Raum, um wieder bei dir anzukommen.",
    "120": "Du kannst emotionale Veränderungen vergleichsweise natürlich zulassen und neue Reaktionsweisen entdecken. Deine Fähigkeit, Abstand zu gewinnen und Gewohntes zu hinterfragen, kann dich aus festgefahrenen Mustern lösen. Du darfst diese Unabhängigkeit auch innerhalb beständiger Beziehungen bewahren.",
    "180": "Dein Bedürfnis nach emotionaler Geborgenheit und der Wunsch nach persönlicher Freiheit können in Beziehungen besonders gegensätzlich wirken. Andere Menschen können den Teil in dir ansprechen, der mehr Raum oder Veränderung braucht. Du musst dich nicht zwischen enger Verbindung und völliger Unabhängigkeit entscheiden, wenn deine Bedürfnisse offen ausgesprochen werden."
  },
  "1-8": {
    "0": "Du kannst Stimmungen, innere Bilder und Gefühle sehr intensiv aufnehmen. Dabei verschwimmt möglicherweise die Grenze zwischen deinem eigenen Erleben und dem, was dich aus deinem Umfeld berührt. Ruhe, Kreativität und klare Grenzen können dir helfen, dieser Empfindsamkeit Ausdruck zu geben, ohne dich darin selbst aus dem Blick zu verlieren.",
    "60": "Du hast möglicherweise ein feines Gespür für Gefühle und Stimmungen, die andere Menschen nicht unmittelbar aussprechen. Dadurch kannst du ihnen mit viel Verständnis begegnen und deine Wahrnehmung auch kreativ ausdrücken. Wichtig ist, zwischen dem zu unterscheiden, was du selbst fühlst, und dem, was du bei anderen wahrnimmst.",
    "90": "Deine emotionale Wahrnehmung kann sich stark mit Hoffnungen, Ängsten oder Vorstellungen vermischen. Dadurch kann sich etwas vollkommen real anfühlen, obwohl du noch nicht weißt, was tatsächlich im Außen geschieht. Es hilft dir, deine Empfindung ernst zu nehmen und zugleich zwischen Gefühl, Interpretation und beobachtbaren Tatsachen zu unterscheiden.",
    "120": "Mitgefühl, Vorstellungskraft und ein feines Gespür für emotionale Zwischentöne können dir auf natürliche Weise zugänglich sein. Du kannst Menschen oder Situationen erfassen, ohne dass alles ausgesprochen werden muss, und diese Eindrücke kreativ verarbeiten. Deine Sensibilität bleibt eine Stärke, wenn du fremde Gefühle nicht automatisch zu deinen eigenen machst.",
    "180": "In engen Beziehungen kann dein Wunsch nach tiefer emotionaler Verbundenheit stark mit Vorstellungen darüber zusammenhängen, was dein Gegenüber fühlt oder braucht. Dabei kannst du dich in einer Hoffnung verlieren, obwohl seine tatsächlichen Handlungen etwas anderes zeigen. Mitgefühl und klare Wahrnehmung dürfen gleichzeitig bestehen; frag nach, statt Gefühle anderer nur aus deiner eigenen Resonanz abzuleiten."
  },
  "1-9": {
    "0": "Du kannst Gefühle mit großer Intensität erleben, besonders wenn Vertrauen, Nähe oder Verlust berührt werden. Oft möchtest du verstehen, was hinter einer emotionalen Reaktion liegt, statt sie nur oberflächlich zu betrachten. Diese Tiefe kann Veränderung ermöglichen, wenn du Gefühle zulässt, ohne aus Unsicherheit Kontrolle über sie gewinnen zu müssen.",
    "60": "Du kannst deine emotionale Tiefe bewusst nutzen, um wiederkehrende Reaktionsweisen zu erkennen und zu verändern. Gerade schwierige Erfahrungen können dir zeigen, welche Bedürfnisse oder Grenzen du bisher übergangen hast. Deine Erkenntnisse werden besonders wertvoll, wenn sie zu neuen Entscheidungen führen.",
    "90": "Gefühle können bei dir sehr intensiv werden, besonders wenn Vertrauen oder Verlustängste eine Rolle spielen. Dann kann der Wunsch entstehen, durch Kontrolle, Rückversicherung oder Rückzug wieder Sicherheit zu gewinnen. Es ist wichtig zu erkennen, ob du auf die gegenwärtige Situation reagierst oder ob etwas, das du bereits erlebt hast, die Reaktion verstärkt.",
    "120": "Du kannst tiefgehende Gefühle vergleichsweise natürlich erfassen und aus emotionalen Erfahrungen Erkenntnisse gewinnen. Auch mit schwierigen inneren Themen kannst du dich auseinandersetzen, ohne sie sofort verdrängen zu müssen. Diese innere Regenerationskraft hilft dir, Vergangenes zu verarbeiten und bewusst neue Wege zu finden.",
    "180": "In engen Beziehungen können der Wunsch nach tiefer Nähe und das Bedürfnis nach Selbstschutz besonders stark aufeinandertreffen. Fragen nach Vertrauen, Verlust oder emotionalem Einfluss können deine Gefühle intensivieren. Du darfst lernen, dich mit einem Menschen zu verbinden, ohne ihm die Verantwortung für deine gesamte innere Sicherheit zu überlassen."
  },
  "0-10": {
    "0": "Dein Wesenskern und dein Auftreten liegen eng beieinander. Menschen können häufig unmittelbar wahrnehmen, was dich ausmacht und wofür du stehst. Deine natürliche Präsenz wird besonders authentisch, wenn du auch die Seiten von dir zeigst, die noch unsicher sind oder sich verändern.",
    "60": "Du kannst deinen persönlichen Selbstausdruck bewusst mit deiner Art verbinden, anderen Menschen zu begegnen. Wenn du deine Haltung sichtbar machst, können sie leichter erkennen, was dir wirklich wichtig ist. Du musst nicht darauf warten, dass dein Gegenüber dich von allein richtig einordnet.",
    "90": "Wie du auf andere wirkst, kann sich von deinem eigentlichen Selbstverständnis unterscheiden. Vielleicht begegnen Menschen dir aufgrund deines Auftretens anders, als du es dir wünschst. Es hilft, wahrzunehmen, ob deine gewohnte Reaktion tatsächlich ausdrückt, wer du bist und was dir wichtig ist.",
    "120": "Dein Wesenskern und deine natürliche Art, dich zu zeigen, können sich gegenseitig stärken. Du kannst häufig ausstrahlen, was dir innerlich wichtig ist, ohne dich dafür in eine bestimmte Rolle bringen zu müssen. Diese Übereinstimmung erleichtert dir, deinen eigenen Weg sichtbar und authentisch zu gehen.",
    "180": "Dein Selbstverständnis kann sich besonders durch enge Begegnungen und Beziehungen entwickeln. Andere Menschen können dir Eigenschaften, Wünsche oder Stärken spiegeln, die du bisher weniger bewusst gelebt hast. Darin liegt Entwicklungspotenzial, solange du deine Identität nicht vollständig über dein Gegenüber definierst."
  },
  "1-10": {
    "0": "Deine Gefühle können unmittelbar in deinem Auftreten sichtbar werden, auch wenn du wenig aussprichst. Andere nehmen möglicherweise schnell wahr, in welcher Stimmung du bist, und auch Begegnungen können dich emotional stark beeinflussen. Es hilft dir, zunächst deinen eigenen inneren Zustand wahrzunehmen, bevor du dich an die Atmosphäre anpasst.",
    "60": "Du kannst deine emotionalen Bedürfnisse bewusst über deine Art ausdrücken, anderen Menschen zu begegnen. Eine ehrliche Geste oder ein klares Wort kann ihnen zeigen, was du gerade brauchst. Das erleichtert Verbindung, ohne dass dein Gegenüber deine Gefühle erst erraten muss.",
    "90": "Dein spontanes Auftreten kann etwas ganz anderes vermitteln, als du emotional empfindest. Du kannst freundlich, gefasst oder direkt wirken, während du innerlich ein anderes Bedürfnis hast. Du darfst deine erste Reaktion korrigieren und aussprechen, was tatsächlich in dir vorgeht.",
    "120": "Deine Gefühle und deine natürliche Art, der Welt zu begegnen, können sich leicht ergänzen. Andere spüren möglicherweise, wie du dich fühlst, ohne dass du viel erklären musst, und erleben dadurch emotionale Nähe. Du entscheidest trotzdem selbst, wem du Zugang zu deinem Inneren geben möchtest.",
    "180": "Deine emotionalen Bedürfnisse können dir besonders im Spiegel enger Beziehungen bewusst werden. Geborgenheit und ein Gefühl von Zugehörigkeit kannst du möglicherweise stark über dein Gegenüber erleben. Du darfst diese Verbundenheit genießen und zugleich lernen, dir selbst den Halt zu geben, den du in anderen findest."
  },
  "2-10": {
    "0": "Dein Denken und deine Art zu kommunizieren können unmittelbar in deiner Präsenz sichtbar werden. Oft erschließt du dir neue Situationen durch Beobachten, Fragen oder Gespräche. Du darfst bewusst entscheiden, welche Gedanken du aussprichst, statt jede Wahrnehmung sofort nach außen tragen zu müssen.",
    "60": "Du kannst deine Sprache bewusst nutzen, um anderen Zugang zu deiner Persönlichkeit zu geben. Wenn du deine Gedanken klar ausdrückst, können Menschen deine Absichten besser verstehen. Das hilft dir, Begegnungen aktiv zu gestalten, statt allein über deinen ersten Eindruck wahrgenommen zu werden.",
    "90": "Was du denkst, was du sagst und wie du auf andere wirkst, kann auseinandergehen. Ein Missverständnis kann dich deshalb dazu bringen, sehr viel darüber nachzudenken, wie du wahrgenommen wirst. Oft entsteht mehr Klarheit durch eine einfache Nachfrage als durch das gedankliche Analysieren jeder Reaktion.",
    "120": "Dein Denken und dein sprachlicher Ausdruck können sich auf natürliche Weise in deinem Auftreten zeigen. Du findest möglicherweise schnell einen Zugang zu Menschen und kannst Gedanken verständlich vermitteln. Diese Fähigkeit wird besonders wertvoll, wenn du neben dem eigenen Ausdruck auch Raum für die Perspektive deines Gegenübers lässt.",
    "180": "Gespräche und unterschiedliche Meinungen können dein Denken besonders stark anregen. In Beziehungen erkennst du möglicherweise über den Austausch, welche Haltung du selbst einnimmst. Andere Perspektiven können dich bereichern, ohne dass du deine eigenen Gedanken ständig an die Reaktionen deines Gegenübers anpassen musst."
  },
  "3-10": {
    "0": "Deine Werte, dein Geschmack und deine Art, mit Menschen Verbindung herzustellen, können unmittelbar in deiner Ausstrahlung sichtbar werden. Andere können sich durch deine Zugewandtheit schnell willkommen fühlen. Deine Freundlichkeit bleibt authentisch, wenn du sie nicht dafür einsetzen musst, grundsätzlich von allen gemocht zu werden.",
    "60": "Du kannst Wertschätzung, ästhetisches Gespür und soziale Offenheit bewusst nutzen, um Begegnungen angenehm zu gestalten. Dadurch können Menschen sich mit dir verbunden fühlen, ohne dass du besonders viel erklären musst. Du bist allerdings nicht allein dafür verantwortlich, jede Situation harmonisch zu machen.",
    "90": "Dein Wunsch nach Harmonie kann mit deiner spontanen Art aufzutreten oder deiner tatsächlichen Haltung kollidieren. Vielleicht wirkst du zugänglich, obwohl dir eine Situation nicht entspricht. Du darfst deine Werte und Grenzen sichtbar machen, auch wenn dadurch kurzfristig weniger Harmonie entsteht.",
    "120": "Deine Art, der Welt zu begegnen, kann auf natürliche Weise etwas von deinen Werten, deinem Geschmack und deiner Zugewandtheit vermitteln. Andere können sich von deiner Wärme oder deinem Stil angezogen fühlen. Deine Ausstrahlung muss nicht gefällig sein, um wertvoll oder verbindend zu wirken.",
    "180": "In Beziehungen kannst du besonders bewusst erfahren, welche Eigenschaften und Werte dich anziehen. Du fühlst dich womöglich zu Menschen hingezogen, die etwas leben, das du selbst noch zurückhältst. Die Eigenschaften, die du in anderen schätzt, dürfen auch in deinem eigenen Leben mehr Raum bekommen."
  },
  "4-10": {
    "0": "Dein Handlungsimpuls und deine Art, der Welt zu begegnen, sind eng miteinander verbunden. Andere können deine Energie, Direktheit oder Entschlossenheit unmittelbar spüren, auch wenn du noch nichts erklärt hast. Du darfst bewusst wählen, wann deine Durchsetzungskraft nötig ist und wann es sinnvoller ist, erst zuzuhören.",
    "60": "Du kannst deine natürliche Präsenz bewusst nutzen, um Initiativen zu ergreifen und persönliche Grenzen klar zu vertreten. Wenn du weißt, was du möchtest, kannst du deine Energie direkt in Bewegung bringen. Du musst dabei nicht besonders laut oder kämpferisch auftreten, um etwas zu bewirken.",
    "90": "Dein Handlungsimpuls kann stärker in deinem Auftreten sichtbar werden, als du beabsichtigst. Gerade bei Anspannung können andere deine Direktheit als Druck erleben, obwohl du eigentlich Klarheit schaffen möchtest. Es hilft dir, zwischen dem Bedürfnis, dich durchzusetzen, und einer tatsächlich notwendigen Handlung zu unterscheiden.",
    "120": "Mut und Entschlossenheit können natürliche Bestandteile deiner Präsenz sein. Du gehst häufig auf Herausforderungen zu und kannst anderen durch deine Bereitschaft zum Handeln ebenfalls Mut machen. Diese Kraft bleibt wirkungsvoll, wenn du dich nicht ständig durchsetzen musst, um deine Eigenständigkeit zu spüren.",
    "180": "In Begegnungen kann dein Bedürfnis nach Selbstbestimmung besonders stark aktiviert werden, wenn andere eigene Interessen vertreten. Du kannst dich zugleich zu entschlossenen Menschen hingezogen fühlen und durch ihren Willen herausgefordert werden. Klar für dich einzustehen bedeutet nicht, über dein Gegenüber bestimmen zu müssen."
  },
  "5-10": {
    "0": "Zuversicht, Offenheit und der Wunsch nach persönlicher Entwicklung können deine Präsenz deutlich prägen. Andere erleben dich möglicherweise als ermutigend oder großzügig und nehmen deine Begeisterung wahr. Achte darauf, dass deine Ausstrahlung nicht mehr Möglichkeiten verspricht, als du tatsächlich umsetzen möchtest.",
    "60": "Du kannst Begegnungen bewusst als Gelegenheit nutzen, deinen Horizont zu erweitern und neue Perspektiven kennenzulernen. Deine Offenheit kann dir Kontakte und Möglichkeiten eröffnen, durch die du dich weiterentwickelst. Entscheidend ist, auch aus diesen Chancen konkrete Schritte entstehen zu lassen.",
    "90": "Du lässt dich schnell von neuen Möglichkeiten begeistern und traust dir oft viel zu. Dabei kann es passieren, dass du zu viel auf einmal angehst oder mehr zusagst, als du tatsächlich umsetzen kannst. Deine Stärke liegt darin, deinen Optimismus zu bewahren und gleichzeitig realistisch einzuschätzen, was du leisten möchtest.",
    "120": "Offenheit, Zuversicht und ein Blick für Möglichkeiten können natürliche Bestandteile deiner Ausstrahlung sein. Menschen fühlen sich möglicherweise von deiner Begeisterung ermutigt, und du kannst leicht Zugang zu neuen Erfahrungen finden. Deine positive Haltung bleibt glaubwürdig, wenn auch Unsicherheit und realistische Grenzen ihren Platz haben.",
    "180": "In Beziehungen können Überzeugungen, Entwicklung und gemeinsame Zukunftsvorstellungen besonders wichtige Themen werden. Andere Menschen können deinen Horizont erweitern oder dich mit großen Erwartungen konfrontieren. Prüfe, welche Perspektiven dich wirklich bereichern und welche Ziele du nur übernimmst, weil sie jemand anderem wichtig sind."
  },
  "6-10": {
    "0": "Verantwortungsbewusstsein, Selbstbeherrschung und das Bedürfnis nach Sicherheit können deine Präsenz stark prägen. Andere können dich ernst und verlässlich erleben, bevor sie deine weicheren Seiten kennenlernen. Du darfst dich auch dann zeigen, wenn du etwas noch nicht beherrschst oder selbst Unterstützung brauchst.",
    "60": "Du kannst deinem Auftreten bewusst Klarheit und Beständigkeit geben, indem du dich vorbereitest und Verantwortung für deine Entscheidungen übernimmst. Dadurch können andere Vertrauen in deine Verlässlichkeit entwickeln. Struktur soll dir Halt geben, nicht dazu führen, dass du dich erst zeigen darfst, wenn alles perfekt ist.",
    "90": "Dein Wunsch, dich sicher und kompetent zu zeigen, kann durch einen strengen inneren Anspruch gebremst werden. Du könntest dich zurückhalten, obwohl du eigentlich bereit bist, weil du Fehler oder Kritik erwartest. Du darfst Erfahrung sammeln, ohne vorher beweisen zu müssen, dass du jede Situation beherrschst.",
    "120": "Beständigkeit, Selbstdisziplin und ein verantwortungsbewusstes Auftreten können dir natürlich zur Verfügung stehen. Menschen erleben dich möglicherweise als verlässlich und erkennen früh deine Fähigkeit, Dinge zu tragen. Du darfst diese Stärke einsetzen, ohne daraus die Verpflichtung abzuleiten, jederzeit souverän auftreten zu müssen.",
    "180": "In engen Beziehungen können Verlässlichkeit, Verpflichtungen und Grenzen eine besonders große Rolle spielen. Du kannst Menschen schätzen, die dir Stabilität geben, und dich zugleich durch ihre Ansprüche eingeschränkt fühlen. Es ist wichtig, zwischen gemeinsam gewählter Verantwortung und Erwartungen zu unterscheiden, die du allein erfüllen sollst."
  },
  "7-10": {
    "0": "Eigenständigkeit und das Bedürfnis, nicht festgelegt zu werden, können unmittelbar in deiner Präsenz sichtbar werden. Andere können dich als unkonventionell oder schwer einschätzbar erleben, weil du deinen eigenen Impulsen folgst. Du darfst deiner Individualität treu bleiben, ohne dafür ständig gegen Erwartungen handeln zu müssen.",
    "60": "Du kannst deine Eigenart bewusst nutzen, um Situationen anders zu gestalten als gewohnt. Neue Begegnungen und ungewöhnliche Perspektiven können dich dazu ermutigen, deine Freiheit konkreter zu leben. Du musst nicht alle Strukturen auflösen, um mehr Raum für deinen eigenen Weg zu schaffen.",
    "90": "Wenn du dich durch Regeln oder Erwartungen eingeengt fühlst, kann dein Auftreten abrupt wechselhaft oder abweisend werden. Du möchtest möglicherweise Freiheit bewahren, bevor du überhaupt weißt, ob deine Eigenständigkeit wirklich infrage steht. Eine bewusste Reaktion hilft dir, zwischen einer notwendigen Veränderung und dem bloßen Impuls zum Ausbruch zu unterscheiden.",
    "120": "Individualität und unkonventionelles Denken können selbstverständlich Teil deiner Präsenz sein. Du findest häufig eigene Wege und kannst mit deiner Offenheit auch andere ermutigen, Gewohntes zu hinterfragen. Deine Freiheit bleibt eine Stärke, wenn sie nicht von der ständigen Abgrenzung gegenüber anderen abhängt.",
    "180": "In engen Begegnungen können dich Menschen besonders anziehen, die unabhängig oder unkonventionell leben. Gleichzeitig kann ihr Bedürfnis nach Freiheit Unsicherheit in dir auslösen. Du darfst gemeinsam eine Form von Verbindung gestalten, in der Eigenständigkeit nicht erst durch Abstand oder plötzliche Trennung möglich wird."
  },
  "8-10": {
    "0": "Empfindsamkeit und ein Gespür für Atmosphären können unmittelbar deine Präsenz prägen. Andere nehmen möglicherweise unterschiedliche Seiten von dir wahr, weil du dich intuitiv auf sie einstellst. Deine Offenheit wird besonders wertvoll, wenn deine eigene Identität und deine Grenzen dabei erkennbar bleiben.",
    "60": "Du kannst deine feine Wahrnehmung bewusst in dein Auftreten einbringen, etwa durch Kreativität, aufmerksames Zuhören oder Mitgefühl. Dadurch können Menschen sich in deiner Nähe verstanden fühlen. Klare Grenzen helfen dir, diese Offenheit zu leben, ohne die Stimmungen deiner Umgebung übernehmen zu müssen.",
    "90": "Zwischen deinem tatsächlichen Selbstbild und dem Eindruck, den andere von dir haben, kann Unklarheit entstehen. Du kannst dich intuitiv auf Erwartungen einstellen, ohne sofort zu merken, dass du deine eigene Haltung dabei zurückstellst. Es hilft, bewusst wahrzunehmen und auszusprechen, wer du bist und was dir wichtig ist.",
    "120": "Empfindsamkeit, Fantasie und ein intuitives Gespür für Menschen können natürliche Bestandteile deiner Ausstrahlung sein. Andere öffnen sich womöglich leicht, weil sie sich von dir verstanden fühlen. Deine Feinfühligkeit bleibt tragfähig, wenn du zwischen deiner Wahrnehmung, deinen Vorstellungen und den tatsächlichen Bedürfnissen anderer unterscheidest.",
    "180": "In engen Beziehungen können Sehnsüchte, Ideale und Mitgefühl besonders stark beeinflussen, wie du einen Menschen wahrnimmst. Du kannst dich von dem angezogen fühlen, was du in ihm siehst oder erhoffst, und dabei sein tatsächliches Verhalten aus dem Blick verlieren. Offenheit und klare Grenzen helfen dir, Verbindung zu erleben, ohne dich in einem Wunschbild zu verlieren."
  },
  "9-10": {
    "0": "Deine Präsenz kann eine besondere Intensität ausstrahlen, selbst wenn du wenig über dich preisgibst. Du kannst sehr aufmerksam auf verborgene Zusammenhänge reagieren und durch tiefgreifende Erfahrungen auch dein Auftreten grundlegend verändern. Bewusst wird diese Kraft, wenn du deine Wirkung nicht dazu nutzen musst, Unsicherheit oder die Reaktionen anderer zu kontrollieren.",
    "60": "Du kannst die Tiefe deiner Wahrnehmung bewusst nutzen, um Menschen zu erreichen und Veränderungen anzustoßen. Wenn du erkennst, welche Muster dich begrenzen, kannst du deine Art, dem Leben zu begegnen, gezielt weiterentwickeln. Dabei darfst du deine persönliche Wirkung verantwortungsvoll einsetzen, ohne das Ergebnis für andere bestimmen zu wollen.",
    "90": "Dein Auftreten kann von einem starken Bedürfnis nach Selbstbestimmung, Schutz oder Kontrolle geprägt werden, besonders wenn du dich bedroht oder missverstanden fühlst. Intensive Reaktionen anderer können eigene Unsicherheiten sichtbar machen. Es hilft zu unterscheiden, wann du tatsächlich für deine Grenzen einstehst und wann du versuchst, eine Situation aus Angst vor Verletzlichkeit zu beherrschen.",
    "120": "Du kannst eine starke, tiefgehende Ausstrahlung besitzen, die Menschen berührt, auch ohne dass du bewusst im Mittelpunkt stehst. Durch dein Gespür für das, was unter der Oberfläche liegt, kannst du intensive Erfahrungen nutzen, um dich selbst weiterzuentwickeln und alte Verhaltensweisen zu verändern. Deine natürliche Transformationskraft kann auch andere ermutigen, sich ihren eigenen Themen zu stellen.",
    "180": "In engen Beziehungen können Themen wie Einfluss, Vertrauen, Kontrolle und tiefe Veränderung besonders deutlich werden. Du kannst dich zu Menschen hingezogen fühlen, die eine starke Wirkung auf dich haben, und dadurch eigene Macht- und Ohnmachtsthemen erkennen. Unterscheide das tatsächliche Verhalten deines Gegenübers von dem, was es in dir auslöst, damit du deine Selbstbestimmung bewahrst."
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
