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
let place=null,searchId=0,ambiguousKey="",searchTimer=0;
const errors=s=>{$("error").textContent=s||"";};
function clearAmbiguous(){ambiguousKey="";$("ambiguous").hidden=true;$("time-choice").replaceChildren(E("option",null,"Bitte auswählen"));}
function validZone(zone){try{new Intl.DateTimeFormat("de-DE",{timeZone:zone});return !!zone;}catch{return false;}}
function selected(p,keepInput=false){
 clearTimeout(searchTimer);++searchId;
 place=p;if(!keepInput)$("birthplace").value=p.name;$("lat").value=p.lat;$("lon").value=p.lon;$("zone").value=p.zone;
 $("place-results").replaceChildren();$("selected-place").textContent=p.label+" · "+p.zone;
 clearAmbiguous();errors("");
}
async function loadCities(bucket){
 if(cache.has(bucket))return cache.get(bucket);
 const pending=(async()=>{
  const res=await fetch("/chart/cities-"+bucket+".json.gz",{credentials:"same-origin"});
  if(!res.ok)throw Error("Ortsdaten nicht verfügbar.");
  const b=await res.arrayBuffer(),bytes=new Uint8Array(b);
  if(bytes[0]===31&&bytes[1]===139){
   if(typeof DecompressionStream==="undefined")throw Error("Dein Browser unterstützt die Ortsuche nicht. Nutze bitte Koordinaten.");
   return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return JSON.parse(new TextDecoder().decode(b));
 })();
 cache.set(bucket,pending);
 try{return await pending;}catch(e){if(cache.get(bucket)===pending)cache.delete(bucket);throw e;}
}
function chooseCity(row,keepInput=false){
 const [name,cc,region,lat,lon]=row;
 try{selected({name,label:[name,regionName(region),country(cc)].filter(Boolean).join(", "),lat,lon,zone:window.tzlookup(lat,lon)},keepInput);return true;}
 catch{errors("Die Zeitzone konnte nicht ermittelt werden. Bitte nutze die manuelle Eingabe.");return false;}
}
async function search(){
 clearTimeout(searchTimer);
 if(place)return;
 const term=normalize($("birthplace").value),id=++searchId;
 errors("");$("place-results").replaceChildren();if(term.length<2)return;
 $("place-results").append(E("p","muted","Orte werden gesucht …"));
 try{
  const bucket=/^[a-z]/.test(term)?term[0]:"other",data=await loadCities(bucket);
  if(id!==searchId)return;
  const matches=data.filter(r=>normalize(r[0]).startsWith(term));
  matches.sort((a,b)=>{const x=normalize(a[0]),y=normalize(b[0]);return Number(y===term)-Number(x===term)||Number(["DE","AT","CH"].includes(b[1]))-Number(["DE","AT","CH"].includes(a[1]))||x.localeCompare(y,"de");});
  const exact=matches.filter(r=>normalize(r[0])===term);
  $("place-results").replaceChildren();
  if(exact.length===1&&chooseCity(exact[0],true))return;
  for(const row of matches.slice(0,30)){
   const [name,cc,region]=row;
   const btn=E("button","place-option");btn.type="button";btn.append(E("span",null,name),E("small",null,[regionName(region),country(cc)].filter(Boolean).join(" · ")));
   btn.addEventListener("click",()=>chooseCity(row));$("place-results").append(btn);
  }
  if(!matches.length)$("place-results").append(E("p","muted","Kein Ort gefunden. Prüfe die Schreibweise oder nutze die Koordinaten."));
  else if(matches.length>30)$("place-results").append(E("p","muted","Weitere Treffer: bitte den Ortsnamen genauer eingeben."));
 }catch(e){if(id===searchId){$("place-results").replaceChildren(E("p","muted",e.message||"Die Ortsuche ist gerade nicht verfügbar."));}}
}
$("birthplace").addEventListener("keydown",ev=>{if(ev.key==="Enter"&&!place){ev.preventDefault();search();}});
$("birthplace").addEventListener("input",()=>{
 clearTimeout(searchTimer);++searchId;place=null;errors("");$("selected-place").textContent="";$("place-results").replaceChildren();$("lat").value="";$("lon").value="";$("zone").value="";clearAmbiguous();
 if(normalize($("birthplace").value).length>=2)searchTimer=setTimeout(search,280);
});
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
    "0": "Wenn du dir etwas wünschst, spürst du häufig auch emotional, warum es dir wichtig ist. Du kannst dich mit ganzem Herzen für etwas einsetzen. Achte darauf, einen momentanen Gefühlsimpuls nicht mit einer langfristigen Entscheidung zu verwechseln.",
    "60": "Du kannst deine Ziele so gestalten, dass auch deine emotionalen Bedürfnisse berücksichtigt werden. Wenn du dir vor einer Entscheidung einen Moment Zeit nimmst, erkennst du oft, was sich nicht nur vernünftig, sondern auch richtig anfühlt.",
    "90": "Du möchtest beispielsweise einen neuen Weg einschlagen und merkst gleichzeitig, dass dir das Vertraute Sicherheit gibt. Dadurch kannst du dich innerlich hin- und hergerissen fühlen. Beide Bedürfnisse dürfen in deine Entscheidung einfließen.",
    "120": "Was du bewusst möchtest und was du emotional brauchst, kann gut zusammenpassen. Entscheidungen, die deinem Wesen entsprechen, fühlen sich häufig auch innerlich stimmig an. Diese Übereinstimmung kann dir viel Vertrauen in deinen eigenen Weg geben.",
    "180": "Vielleicht möchtest du dich frei entfalten, brauchst aber gleichzeitig viel Geborgenheit und Verlässlichkeit. Gerade in Beziehungen kann dieser Gegensatz deutlich werden. Du darfst deine eigenen Ziele verfolgen, ohne deine emotionalen Bedürfnisse dafür aufzugeben."
  },
  "0-2": {
    "0": "Wenn dich etwas wirklich überzeugt, kannst du deine Gedanken mit viel persönlicher Überzeugung vermitteln. Manchmal identifizierst du dich dabei so sehr mit deiner Meinung, dass Widerspruch dich persönlich trifft. Du darfst deine Ansichten ändern, ohne dadurch infrage zu stellen, wer du bist."
  },
  "0-3": {
    "0": "Du bringst deine Persönlichkeit häufig über deinen Geschmack, deine Kreativität und die Art zum Ausdruck, wie du Zuneigung zeigst. Du möchtest für das geschätzt werden, was dir selbst wichtig ist. Dein Wert hängt jedoch nicht davon ab, ob andere genau diese Seiten an dir mögen."
  },
  "0-4": {
    "0": "Wenn du etwas willst, möchtest du meist nicht lange darüber reden, sondern es umsetzen. Deine Entschlossenheit kann dich weit bringen, doch Widerstand kann auch schnell deinen Kampfgeist wecken. Setze deine Kraft dort ein, wo sie dich wirklich weiterbringt.",
    "60": "Wenn du dir ein Ziel gesetzt hast, kannst du bewusst ins Handeln kommen und den ersten Schritt selbst machen. Gerade bei wichtigen Vorhaben hilft dir deine Initiative, nicht auf den perfekten Moment warten zu müssen.",
    "90": "Wenn dir jemand im Weg steht oder etwas nicht sofort gelingt, kann schnell Ungeduld entstehen. Du möchtest dich möglicherweise noch stärker durchsetzen, obwohl eine andere Vorgehensweise sinnvoller wäre. Nicht jeder Widerstand ist eine Aufforderung zum Kampf.",
    "120": "Wenn du weißt, was du willst, fällt es dir häufig leicht, ins Handeln zu kommen. Du kannst mit deiner Entschlossenheit auch andere motivieren. Deine Kraft muss sich nicht ständig im Wettbewerb beweisen, um wirksam zu sein.",
    "180": "Im Kontakt mit Menschen, die etwas anderes wollen als du, kann dein Wunsch nach Selbstbestimmung besonders deutlich werden. Du möchtest dich behaupten und erlebst vielleicht schnell Gegenwehr. Du darfst klar für dich eintreten, ohne dass jemand verlieren muss."
  },
  "0-5": {
    "0": "Du kannst dich schnell für neue Ideen begeistern und möchtest aus Erfahrungen möglichst viel lernen. Dabei traust du dir oft große Ziele zu und siehst Möglichkeiten, die andere vielleicht übersehen. Eine gute Planung hilft dir, aus deiner Begeisterung etwas Tragfähiges zu machen.",
    "60": "Du kannst aus neuen Erfahrungen, Weiterbildung und Herausforderungen viel Selbstvertrauen gewinnen. Wenn sich dir eine Gelegenheit bietet, lohnt es sich, sie bewusst zu nutzen und daraus einen konkreten Schritt für deinen Weg zu machen.",
    "90": "Du kannst dir große Ziele setzen und dabei unterschätzen, wie viel Zeit oder Kraft sie tatsächlich kosten. Wenn etwas nicht wie erhofft gelingt, kann dein eigener Anspruch Druck erzeugen. Wachstum bedeutet nicht, immer noch mehr erreichen zu müssen.",
    "120": "Du findest häufig wieder Vertrauen in dich, wenn du erkennst, welche Möglichkeiten eine Situation bietet. Deine Zuversicht kann auch andere ermutigen. Du kannst positiv nach vorn schauen und trotzdem anerkennen, wenn etwas schwierig ist.",
    "180": "Andere Menschen können dich für große Ideen oder neue Überzeugungen begeistern. Dabei kannst du gelegentlich Ziele übernehmen, die sich später gar nicht wie deine eigenen anfühlen. Prüfe, welche Vorstellungen dich wirklich erfüllen und welche nur von außen an dich herangetragen werden."
  },
  "0-6": {
    "0": "Du kannst sehr viel Verantwortung übernehmen und dich stark darüber definieren, was du aus eigener Kraft erreichst. Vielleicht erlaubst du dir eine Pause erst dann, wenn alles erledigt ist. Du bist auch dann wertvoll, wenn du gerade nichts leistest.",
    "60": "Wenn du ein Ziel hast, kannst du ihm durch klare Schritte und Beständigkeit näherkommen. Jeder Schritt, den du selbst meisterst, stärkt dein Vertrauen in deine Fähigkeiten. Du darfst dir dabei auch Anerkennung für kleine Fortschritte geben.",
    "90": "Du stellst möglicherweise hohe Anforderungen an dich selbst und erkennst deine Leistungen erst spät an. Vielleicht wartest du lange darauf, endlich gut genug oder bereit genug zu sein. Du musst deinen Selbstwert nicht durch weitere Leistung beweisen.",
    "120": "Du kannst langfristig an einem Vorhaben arbeiten, auch wenn der Erfolg noch nicht sofort sichtbar ist. Deine Ausdauer und Verlässlichkeit geben dir Sicherheit. Du darfst auch genießen, was du erreicht hast, statt gleich nach der nächsten Aufgabe zu suchen.",
    "180": "Du möchtest deinen eigenen Weg gehen, fühlst dich aber vielleicht stark an die Erwartungen oder Pflichten anderer gebunden. Es kann schwerfallen, Nein zu sagen, wenn du befürchtest, jemanden zu enttäuschen. Überlege, welche Verantwortung du wirklich selbst übernehmen möchtest."
  },
  "0-7": {
    "0": "Du möchtest deinen eigenen Weg gehen und kannst dich schnell eingeengt fühlen, wenn andere dir vorschreiben, wie du sein sollst. Gerade dann entstehen oft neue Ideen oder der Wunsch, etwas zu verändern. Deine Freiheit muss nicht bedeuten, jede Verpflichtung abzulehnen.",
    "60": "Du kannst neue Ideen ausprobieren und dadurch entdecken, welche Lebensweise wirklich zu dir passt. Schon kleine Veränderungen in einem vertrauten Alltag können dir wieder mehr Freiheit geben. Du musst dafür nicht gleich alles umwerfen.",
    "90": "Du kannst dich in vertrauten Rollen plötzlich eingeengt fühlen und dann am liebsten alles verändern. Vielleicht reagierst du dabei auch auf Erwartungen, gegen die du dich wehren möchtest. Überlege, was du wirklich anders machen willst, statt dich nur von etwas zu lösen.",
    "120": "Du findest häufig einen eigenen Weg, wenn eine übliche Vorgehensweise nicht zu dir passt. Neue Perspektiven und originelle Lösungen können dir leichtfallen. Du darfst auch an etwas festhalten, das du selbst bewusst gewählt hast.",
    "180": "Wenn andere versuchen, dich auf eine bestimmte Rolle festzulegen, kann dein Bedürfnis nach Freiheit besonders stark werden. Du kannst dadurch Menschen anziehen, die sehr unabhängig leben. Du darfst deinen eigenen Raum behalten und trotzdem enge Verbindungen eingehen."
  },
  "0-8": {
    "0": "Du kannst dich stark von deinen Idealen, deiner Fantasie und dem Gefühl tiefer Verbundenheit leiten lassen. Wenn du dir etwas sehr wünschst, ist es manchmal schwierig zu erkennen, ob es wirklich zu dir passt. Prüfe deine Vorstellungen auch anhand deiner tatsächlichen Erfahrungen.",
    "60": "Du kannst innere Bilder, Ideen oder feine Eindrücke in etwas Kreatives verwandeln. Musik, Kunst oder ein persönliches Projekt können dir helfen, dem Ausdruck zu geben, was du innerlich wahrnimmst. Aus deiner Vorstellungskraft darf etwas Greifbares entstehen.",
    "90": "Du kannst ein klares Bild davon haben, wie du gerne sein würdest, und gleichzeitig feststellen, dass dein Alltag anders aussieht. Vielleicht versuchst du dann, einem Ideal gerecht zu werden. Du darfst ehrlich anschauen, was du gerade wirklich brauchst, statt dich an deinem Wunschbild zu messen.",
    "120": "Deine Fantasie und Empfindsamkeit können dir helfen, dich kreativ auszudrücken und Menschen auf eine feinere Weise zu erreichen. Manchmal findest du für einen Eindruck erst über Musik, Bilder oder Geschichten eine passende Form. Gleichzeitig darfst du in deinem Alltag den Boden unter den Füßen behalten.",
    "180": "Du kannst andere Menschen so sehr bewundern, dass du dich an dem Bild orientierst, das du von ihnen hast. Dabei kannst du deine eigenen Wünsche oder die tatsächliche Situation aus dem Blick verlieren. Achte darauf, was du wirklich erlebst, und nicht nur darauf, was du dir erhoffst."
  },
  "0-9": {
    "0": "Du kannst dich mit großer Konsequenz mit Dingen auseinandersetzen, die dir nicht mehr entsprechen. Wenn sich dein Leben grundlegend verändert, möchtest du oft verstehen, was dahinterliegt. Du darfst Dinge loslassen, ohne vorher jede Unsicherheit kontrollieren zu müssen.",
    "60": "Du kannst schwierige Erfahrungen nutzen, um alte Gewohnheiten oder Vorstellungen von dir selbst zu hinterfragen. Wenn du erkennst, warum du etwas immer wieder tust, kannst du auch beginnen, anders zu handeln. Darin liegt deine Fähigkeit zur Veränderung.",
    "90": "Wenn du dich fremdbestimmt oder unter Druck gesetzt fühlst, kann der Wunsch entstehen, die Kontrolle zurückzugewinnen. Dadurch kannst du viel Kraft mobilisieren, aber auch in Konflikten feststecken. Prüfe, was du wirklich beeinflussen kannst und was du loslassen darfst.",
    "120": "Du kannst aus intensiven Erfahrungen innere Kraft gewinnen und dich verändern, wenn ein alter Weg nicht mehr zu dir passt. Es fällt dir möglicherweise leichter als anderen, auch unbequeme Wahrheiten anzuschauen. Du musst nicht erst in eine Krise geraten, um eine Veränderung einzuleiten.",
    "180": "In Begegnungen kann es dich besonders treffen, wenn jemand versucht, über dich zu bestimmen. Du möchtest deine eigene Stärke bewahren und könntest auf Druck mit Gegenwehr reagieren. Unterscheide, wann du eine Grenze setzt und wann du dich in einem Machtkampf verlierst."
  },
  "1-2": {
    "0": "Manchmal weißt du erst, was du fühlst, nachdem du darüber gesprochen hast. Ein Gedanke kann deine Gefühle beruhigen, aber auch noch verstärken. Achte darauf, ob du gerade dein tatsächliches Gefühl beschreibst oder dir bereits eine Geschichte dazu erzählst.",
    "60": "Wenn dich etwas beschäftigt, kann es dir helfen, es aufzuschreiben oder mit jemandem darüber zu sprechen. So erkennst du oft besser, was du brauchst und warum dich etwas berührt hat. Worte können dir helfen, dich selbst zu verstehen.",
    "90": "Du kannst eine Situation rational längst verstanden haben und dich emotional trotzdem noch darin befinden. Nur weil du weißt, warum dich etwas verletzt, bedeutet das nicht, dass du es bereits verarbeitet hast. Gib deinen Gefühlen die Zeit, die sie brauchen.",
    "120": "Du findest häufig passende Worte für das, was in dir vorgeht. Das kann dir helfen, Gefühle verständlich zu machen und anderen zu zeigen, was du brauchst. Auch dann, wenn dir die Worte einmal fehlen, sind deine Gefühle berechtigt.",
    "180": "Im Gespräch kannst du nachvollziehen, was jemand meint, und dich trotzdem verletzt oder unwohl fühlen. Dein Verstand und dein Gefühl können dir unterschiedliche Informationen geben. Du darfst beides ernst nehmen, statt dich davon zu überzeugen, dass dein Gefühl falsch ist."
  },
  "1-3": {
    "0": "Wenn du Zuneigung und Wertschätzung erlebst, kannst du dich besonders schnell geborgen fühlen. Gerade deshalb kann es dir schwerfallen, Gefühle anzusprechen, die die Harmonie stören könnten. Du darfst auch unbequeme Bedürfnisse zeigen, ohne deine Verbindung zu anderen infrage zu stellen.",
    "60": "Kleine liebevolle Gesten, kreative Momente oder gemeinsam verbrachte Zeit können dir helfen, dich emotional wohlzufühlen. Du kannst diese Wärme auch anderen schenken. Achte darauf, dass du Zuneigung nicht nur gibst, sondern auch empfängst.",
    "90": "Vielleicht sagst du in einer Beziehung, dass alles in Ordnung ist, obwohl dich etwas verletzt. Du möchtest die Nähe erhalten und stellst dafür deine Gefühle zurück. Langfristig entsteht echte Harmonie aber nur, wenn du ausdrücken darfst, was du brauchst.",
    "120": "Zuneigung, schöne gemeinsame Momente und ein liebevoller Umgang können dir viel emotionale Sicherheit geben. In deiner Gegenwart können sich auch andere schnell willkommen fühlen. Du darfst dabei genauso gut unangenehme Gefühle zeigen wie Zuneigung schenken.",
    "180": "Du kannst dich zu jemandem stark hingezogen fühlen und trotzdem merken, dass du dich emotional nicht sicher fühlst. Das, was dir an einer Person gefällt, ist nicht automatisch das, was du in einer Beziehung brauchst. Nimm beide Seiten ernst."
  },
  "1-4": {
    "0": "Wenn dich etwas verletzt, kannst du sehr schnell reagieren und erst danach merken, was du eigentlich gefühlt hast. Deine emotionale Energie kann dir helfen, für dich einzustehen. Eine kurze Pause gibt dir die Möglichkeit, deinem Impuls eine sinnvolle Richtung zu geben.",
    "60": "Wenn dir etwas nicht guttut, kannst du deine Gefühle bewusst in eine Handlung übersetzen, etwa indem du eine Grenze aussprichst oder dir Abstand verschaffst. Dadurch musst du nicht erst warten, bis sich Ärger oder Anspannung angesammelt haben.",
    "90": "Wenn dich etwas trifft, kann Ärger schneller sichtbar werden als die Verletzung darunter. Vielleicht reagierst du, bevor du weißt, was du eigentlich brauchst. Ein Moment Abstand hilft dir, zwischen deiner Emotion und deiner nächsten Handlung zu unterscheiden.",
    "120": "Deine Gefühle können dich darin bestärken, für deine Bedürfnisse einzustehen. Bewegung und bewusstes Handeln können dir helfen, innere Anspannung abzubauen. Du darfst ein Gefühl aber auch einfach wahrnehmen, ohne es sofort in eine Handlung umzusetzen.",
    "180": "Die Handlungen anderer können bei dir starke emotionale Reaktionen auslösen, besonders wenn du dich übergangen fühlst. Manchmal möchtest du unmittelbar zurückschlagen oder dich verteidigen. Prüfe, was du gerade brauchst und ob eine konkrete Grenze wirklich überschritten wurde."
  },
  "1-5": {
    "0": "Wenn du dich freust, kann deine Begeisterung schnell auch andere anstecken. Bei belastenden Erlebnissen suchst du häufig nach einem größeren Sinn oder einer Hoffnung. Du musst aber nicht aus jeder Enttäuschung sofort etwas Positives machen.",
    "60": "Wenn dich etwas belastet, kann dir ein neues Umfeld, ein gutes Gespräch oder eine andere Sichtweise helfen, wieder Hoffnung zu finden. So kannst du deinem Gefühl Raum geben, ohne darin stecken zu bleiben.",
    "90": "Ein enttäuschender Moment kann sich schnell wie ein großes Problem anfühlen, besonders wenn du vorher sehr viel erwartet hast. Deine Gefühle sind berechtigt, doch die Situation muss nicht gleich eine Aussage über deine gesamte Zukunft sein.",
    "120": "Wenn etwas schwierig wird, findest du häufig wieder einen Blick für Möglichkeiten. Diese Zuversicht kann auch Menschen in deiner Nähe Halt geben. Du darfst trotzdem traurig oder enttäuscht sein, ohne dadurch deinen Optimismus zu verlieren.",
    "180": "Du kannst dir ein vertrautes Zuhause und Sicherheit wünschen, während ein anderer Teil von dir Neues entdecken möchte. Vielleicht fällt es dir schwer, beides gleichzeitig zu leben. Entwicklung darf auch aus einer Geborgenheit entstehen, die dir Freiheit lässt."
  },
  "1-6": {
    "0": "Du kannst lange zuverlässig funktionieren, auch wenn du dich innerlich eigentlich erschöpft oder traurig fühlst. Vielleicht sprichst du erst spät aus, dass du Unterstützung brauchst. Du darfst dich um deine Gefühle kümmern, bevor alles andere erledigt ist.",
    "60": "Vertraute Abläufe, klare Grenzen und Verlässlichkeit können dir helfen, mit emotionalen Belastungen umzugehen. Du kannst dir bewusst einen Rahmen schaffen, in dem deine Gefühle Platz haben, statt dich nur durch Selbstkontrolle zusammenzuhalten.",
    "90": "Wenn dich etwas verletzt, kannst du sehr streng mit deiner eigenen Reaktion werden. Vielleicht sagst du dir, du solltest stärker sein oder dich nicht so anstellen. Ein Gefühl braucht keine Rechtfertigung, und du darfst auch dann Unterstützung annehmen, wenn du noch funktionieren könntest.",
    "120": "Du kannst auch in emotional schwierigen Momenten häufig ruhig und verlässlich bleiben. Klare Grenzen und beständige Gewohnheiten geben dir Halt. Du musst deshalb nicht immer die Person sein, die alle anderen auffängt und selbst nichts braucht.",
    "180": "Du kannst dir Unterstützung wünschen und sie gleichzeitig ablehnen, weil du niemandem zur Last fallen möchtest. Gerade in engen Beziehungen kann es schwerfallen, diese verletzliche Seite zu zeigen. Nähe anzunehmen macht dich nicht weniger selbstständig."
  },
  "1-7": {
    "0": "Du kannst Nähe genießen und plötzlich merken, dass du Raum für dich brauchst. Wenn du dich eingeengt fühlst, verändert sich deine Stimmung möglicherweise schnell. Sprich deinen Wunsch nach Freiraum aus, bevor du ihn nur noch durch Rückzug ausdrückst.",
    "60": "Wenn du in alten emotionalen Reaktionen feststeckst, können ein Ortswechsel, ein Gespräch oder ein neuer Blickwinkel dir helfen. Du kannst bewusst ausprobieren, was dir innerlich mehr Raum gibt, statt nur wieder genauso zu reagieren wie bisher.",
    "90": "Du kannst dich einer Person sehr verbunden fühlen und kurz darauf den Wunsch nach Abstand verspüren. Besonders wenn eine Situation emotional intensiv wird, möchtest du vielleicht schnell raus. Prüfe, ob du Abstand von der Beziehung brauchst oder nur einen Moment für dich selbst.",
    "120": "Wenn sich eine emotionale Situation verändert, kannst du häufig verhältnismäßig leicht neue Wege finden. Etwas Abstand hilft dir, nicht in der ersten Reaktion stecken zu bleiben. Diese Freiheit darf auch Teil beständiger Beziehungen sein.",
    "180": "Du kannst dir Geborgenheit wünschen und dich zugleich unwohl fühlen, wenn eine Beziehung dir zu wenig Freiraum lässt. Du musst jedoch nicht zwischen Nähe und Unabhängigkeit wählen. Klare Absprachen können dir beides ermöglichen."
  },
  "1-8": {
    "0": "Du kannst die Stimmung in einem Raum spüren, noch bevor jemand darüber spricht. Manchmal beschäftigt dich deshalb ein Gefühl, ohne dass du weißt, wo es herkommt. Ruhe, Musik oder Rückzug können dir helfen, wieder wahrzunehmen, was du selbst empfindest.",
    "60": "Du hast möglicherweise ein feines Gespür dafür, wenn es einem Menschen nicht gut geht, auch wenn er nichts sagt. Diese Empfindsamkeit kann dir helfen, anderen mit Verständnis zu begegnen. Wichtig ist, dass du nicht jede Stimmung auf dich beziehst oder für sie Verantwortung übernimmst.",
    "90": "Wenn du eine Situation stark empfindest, können sich deine eigenen Hoffnungen oder Befürchtungen mit dem vermischen, was du im Außen wahrnimmst. Manchmal interpretierst du dadurch mehr in ein Verhalten hinein, als du tatsächlich weißt. Frag nach, statt aus einem Gefühl sofort eine Schlussfolgerung zu ziehen.",
    "120": "Du kannst Stimmungen und emotionale Zwischentöne häufig sehr fein wahrnehmen. Musik, Kreativität oder ein tiefes Gespräch können dir helfen, diesen Eindrücken Ausdruck zu geben. Deine Sensibilität bleibt eine Stärke, wenn du zwischen deinen eigenen Gefühlen und denen anderer unterscheidest.",
    "180": "Wenn du einem Menschen sehr nah bist, kannst du stark darüber nachdenken, was er fühlt oder braucht, und dabei deine eigenen Gefühle weniger wahrnehmen. Vielleicht hältst du an einer Vorstellung fest, die sein tatsächliches Verhalten nicht bestätigt. Mitgefühl bedeutet nicht, dass du die Gefühle einer anderen Person kennen musst."
  },
  "1-9": {
    "0": "Du kannst Gefühle sehr intensiv erleben und dich lange mit einer Erfahrung beschäftigen, die dein Vertrauen berührt hat. Dabei möchtest du oft verstehen, warum etwas dich so tief getroffen hat. Deine emotionale Tiefe kann dir helfen, alte Muster zu erkennen, ohne dass du jede Unsicherheit kontrollieren musst.",
    "60": "Wenn dich eine Erfahrung stark berührt, kannst du bewusst hinschauen, warum sie in dir etwas ausgelöst hat. Daraus kannst du erkennen, welche Bedürfnisse oder Grenzen du bisher übergangen hast. Deine Erkenntnisse ermöglichen dir, beim nächsten Mal anders zu handeln.",
    "90": "Wenn du Angst hast, jemanden oder das Vertrauen zu verlieren, können deine Gefühle sehr intensiv werden und ein starkes Bedürfnis nach Kontrolle auslösen. Es hilft dir zu erkennen, ob du auf das Verhalten im aktuellen Moment reagierst oder ob dich eine frühere Erfahrung zusätzlich beeinflusst.",
    "120": "Auch mit schwierigen Gefühlen kannst du dich möglicherweise tief auseinandersetzen, statt sie schnell verdrängen zu wollen. Du kannst verstehen, was dich geprägt hat, und daraus neue Kraft entwickeln. Diese Fähigkeit kann dir helfen, alte emotionale Muster zu verändern.",
    "180": "Je näher dir ein Mensch kommt, desto stärker können auch Fragen nach Vertrauen und Selbstschutz in dir werden. Vielleicht suchst du dann Rückversicherung oder ziehst dich zurück, obwohl du Nähe möchtest. Du darfst dich öffnen und gleichzeitig deine persönlichen Grenzen bewahren."
  },
  "0-10": {
    "0": "Andere können häufig schnell erkennen, was dir wichtig ist, weil du deine Persönlichkeit unmittelbar zum Ausdruck bringst. Dein Auftreten kann mit deinem Selbstbild eng übereinstimmen. Du darfst aber auch Seiten von dir zeigen, die nicht dem bekannten Bild deiner Persönlichkeit entsprechen.",
    "60": "Du kannst deine Haltung bewusst über dein Auftreten, deine Worte und deine Entscheidungen sichtbar machen. Dadurch verstehen andere leichter, was dir wirklich wichtig ist. Du musst nicht darauf warten, dass sie dich ohne Erklärung richtig einschätzen.",
    "90": "Du kannst auf andere beispielsweise sehr selbstsicher wirken, obwohl du dich innerlich anders erlebst, oder umgekehrt. Dein Auftreten und dein Selbstbild passen nicht immer automatisch zusammen. Du darfst prüfen, wie du dich so zeigen kannst, dass es sich für dich wirklich stimmig anfühlt.",
    "120": "Wie du dich zeigst und was dir innerlich wichtig ist, kann gut zusammenpassen. Menschen können dich dadurch als authentisch erleben. Du findest häufig eine natürliche Möglichkeit, deine Persönlichkeit und deine Ziele nach außen sichtbar werden zu lassen.",
    "180": "In Beziehungen bemerkst du möglicherweise Eigenschaften, die du an anderen bewunderst und in dir selbst weniger lebst. Begegnungen können dir dadurch helfen, dich selbst besser zu verstehen. Du darfst diese Seiten entwickeln, ohne deine Identität von deinem Gegenüber abhängig zu machen."
  },
  "1-10": {
    "0": "Deine Stimmung kann dir häufig unmittelbar anzusehen sein, auch wenn du nichts sagst. Gleichzeitig können neue Begegnungen deine Gefühle schnell beeinflussen. Es hilft dir, vor dem Eingehen auf andere wahrzunehmen, wie es dir selbst gerade geht.",
    "60": "Du kannst deine Gefühle bewusst über dein Auftreten und deine Art, mit Menschen umzugehen, zeigen. Wenn du aussprichst, was du brauchst, kann dein Gegenüber dich leichter verstehen. Nicht jede emotionale Botschaft muss durch Körpersprache allein vermittelt werden.",
    "90": "Du kannst auf andere freundlich, ruhig oder sogar entschlossen wirken, obwohl du dich innerlich ganz anders fühlst. Dadurch bleiben deine Bedürfnisse möglicherweise unerkannt. Es ist wichtig, nicht nur zu zeigen, was nach außen passt, sondern auch auszusprechen, was du wirklich empfindest.",
    "120": "Deine innere Stimmung kann sich in deinem Auftreten auf natürliche Weise zeigen. Menschen können sich dadurch emotional schnell mit dir verbunden fühlen. Du entscheidest trotzdem selbst, wem du deine Gefühle zeigen möchtest.",
    "180": "In engen Beziehungen kann dir besonders deutlich werden, wie viel emotionale Nähe und Geborgenheit du brauchst. Vielleicht orientierst du dich deshalb stark daran, wie dein Gegenüber auf dich reagiert. Deine Bedürfnisse dürfen auch unabhängig von seiner Stimmung einen festen Platz haben."
  },
  "2-10": {
    "0": "Andere bemerken möglicherweise schnell, wie du denkst, weil Fragen, Gespräche und Beobachtungen dein Auftreten stark prägen. Du findest über Sprache häufig Zugang zu Menschen. Du darfst dennoch entscheiden, welche Gedanken du teilst und welche du zunächst für dich sortierst.",
    "60": "Du kannst deine Haltung durch klare Worte bewusst sichtbar machen. Wenn dir wichtig ist, wie ein Mensch dich versteht, hilft eine ehrliche Erklärung oft mehr als ein indirektes Signal. So kannst du Begegnungen aktiv gestalten.",
    "90": "Vielleicht sagst du etwas ganz anders, als es bei deinem Gegenüber ankommt, obwohl deine Absicht klar war. Solche Missverständnisse können dich lange beschäftigen. Oft schafft es mehr Klarheit, direkt nachzufragen, als die Reaktion des anderen immer wieder zu analysieren.",
    "120": "Du findest häufig schnell einen Gesprächseinstieg und kannst Gedanken so ausdrücken, dass andere dich verstehen. Diese Fähigkeit erleichtert dir den Kontakt zu unterschiedlichen Menschen. Neben deiner eigenen Sicht darf auch die deines Gegenübers Platz haben.",
    "180": "Im Austausch mit anderen entwickelst du häufig neue Gedanken und findest heraus, welche Meinung wirklich deine ist. Gespräche können dich inspirieren, aber auch verunsichern. Du darfst offen zuhören, ohne deine Haltung bei jedem Widerspruch ändern zu müssen."
  },
  "3-10": {
    "0": "Deine Art, dich zu zeigen, kann viel von deinem Geschmack, deinen Werten und deiner Freundlichkeit ausdrücken. Menschen können sich schnell in deiner Nähe wohlfühlen. Du darfst aber auch dann du selbst bleiben, wenn eine Person deine Art nicht gleichermaßen schätzt.",
    "60": "Du kannst durch kleine Gesten, deine Art zu sprechen oder deinen persönlichen Stil bewusst angenehme Begegnungen gestalten. Diese Fähigkeit kann Verbindungen erleichtern. Du bist trotzdem nicht allein dafür verantwortlich, dass sich alle in einer Situation wohlfühlen.",
    "90": "Du kannst auf andere zugewandt wirken, obwohl du dich mit einer Situation nicht wohlfühlst. Vielleicht ist es dir wichtig, dass ein Gespräch angenehm bleibt, und du zeigst deshalb deine Grenze nicht deutlich. Freundlichkeit und eine klare Position dürfen zusammengehören.",
    "120": "Deine Wärme, dein Stil oder deine freundliche Art können ganz selbstverständlich in deinem Auftreten sichtbar werden. Andere können sich von deiner Zugewandtheit angezogen fühlen. Deine Ausstrahlung bleibt authentisch, wenn du nicht versuchst, grundsätzlich allen zu gefallen.",
    "180": "Du kannst dich besonders zu Menschen hingezogen fühlen, die Eigenschaften zeigen, die du selbst gerne stärker leben würdest. Beziehungen machen dir dadurch deine eigenen Werte bewusst. Du darfst diese Qualitäten auch in dir entwickeln, statt sie ausschließlich bei anderen zu suchen."
  },
  "4-10": {
    "0": "Andere können deine Entschlossenheit bereits an deinem Auftreten erkennen, auch wenn du noch nichts gesagt hast. Du gehst häufig unmittelbar auf eine Herausforderung zu. Es hilft dir, bewusst zu entscheiden, wann du deine Kraft einsetzt und wann es sinnvoll ist, erst zuzuhören.",
    "60": "Du kannst deine Entschlossenheit gezielt einsetzen, um etwas anzustoßen oder eine Grenze klar auszusprechen. Deine Präsenz kann anderen zeigen, dass du weißt, was du willst. Du musst dafür weder laut noch besonders kämpferisch auftreten.",
    "90": "Deine direkte Art kann stärker auf andere wirken, als du es beabsichtigt hast. Vielleicht möchtest du nur eine Situation klären, während dein Gegenüber bereits Druck wahrnimmt. Prüfe, ob deine Reaktion wirklich von deiner Absicht ausgeht oder gerade von innerer Anspannung.",
    "120": "Du kannst Herausforderungen häufig direkt begegnen und anderen durch deine Initiative Mut machen. Wenn etwas getan werden muss, fällt dir der erste Schritt vielleicht leicht. Du darfst auch die Initiative anderer annehmen, statt immer selbst vorangehen zu müssen.",
    "180": "Wenn du auf jemanden triffst, der genauso entschlossen ist wie du, kann das anziehend sein und gleichzeitig zu Konflikten führen. Du möchtest deinen eigenen Willen bewahren. Es ist möglich, klare Grenzen zu setzen, ohne jede unterschiedliche Meinung zu einem Kräftemessen zu machen."
  },
  "5-10": {
    "0": "Deine Begeisterung und Offenheit können andere schnell mitreißen. Vielleicht siehst du viele Möglichkeiten und möchtest am liebsten andere gleich mitnehmen. Achte darauf, nicht mehr zu versprechen, als du tatsächlich umsetzen kannst.",
    "60": "Neue Menschen, Gespräche und ungewohnte Erfahrungen können dir immer wieder Möglichkeiten eröffnen. Wenn du offen auf Begegnungen zugehst, kannst du daraus bewusst etwas für deine eigene Entwicklung machen. Nicht jede Chance muss jedoch sofort ergriffen werden.",
    "90": "Du lässt dich schnell von neuen Möglichkeiten begeistern und traust dir oft viel zu. Dabei kann es passieren, dass du zu viel auf einmal angehst oder mehr zusagst, als du tatsächlich umsetzen kannst. Deine Stärke liegt darin, deinen Optimismus zu bewahren und gleichzeitig realistisch einzuschätzen, was du leisten möchtest.",
    "120": "Du kannst auf andere zuversichtlich und aufgeschlossen wirken und ihnen dadurch Mut machen, etwas Neues zu versuchen. Häufig erkennst du selbst in ungewohnten Situationen Möglichkeiten. Du darfst auch offen sagen, wenn du etwas nicht weißt oder gerade Zweifel hast.",
    "180": "In Beziehungen können dich Menschen faszinieren, die dir neue Möglichkeiten zeigen oder deine Überzeugungen erweitern. Vielleicht übernimmst du aus Begeisterung auch Zukunftspläne, die eigentlich ihrem Weg entsprechen. Prüfe, welche davon wirklich zu deinem eigenen Leben passen."
  },
  "6-10": {
    "0": "Andere können dich zunächst als ernst, verantwortungsbewusst oder zurückhaltend erleben. Vielleicht möchtest du sicher sein, dass du einer Aufgabe gewachsen bist, bevor du dich zeigst. Du darfst auch offen zugeben, wenn du etwas noch lernen musst.",
    "60": "Du kannst dich in neuen Situationen bewusst vorbereiten und durch klare Strukturen Sicherheit gewinnen. Andere erkennen dadurch häufig deine Verlässlichkeit. Du musst allerdings nicht jeden möglichen Fehler ausschließen, bevor du den ersten Schritt machst.",
    "90": "Du kannst dich aus Sorge, etwas falsch zu machen, zurückhalten, obwohl du eigentlich etwas beitragen möchtest. Vielleicht beobachtest du erst sehr lange, bevor du dich einbringst. Erfahrung entsteht auch, wenn du dich zeigst, bevor du dich vollkommen sicher fühlst.",
    "120": "Andere können dir früh Verantwortung zutrauen, weil du ruhig, verlässlich und gesammelt wirkst. Du kannst dich selbst in neuen Situationen gut strukturieren. Du darfst trotzdem offen sagen, wenn du Unterstützung brauchst oder etwas dir zu viel wird.",
    "180": "Du kannst dich von Menschen angezogen fühlen, die dir Stabilität geben, und dich zugleich durch ihre Ansprüche eingeschränkt fühlen. Vielleicht übernimmst du in Beziehungen schnell viele Pflichten. Unterscheide, welche Verantwortung gemeinsam getragen werden soll und was nicht allein deine Aufgabe ist."
  },
  "7-10": {
    "0": "Andere können dich schon in einer ersten Begegnung als eigenständig oder unkonventionell wahrnehmen. Wenn du das Gefühl hast, in eine Rolle gedrängt zu werden, reagierst du möglicherweise sehr spontan. Du musst nicht ständig anders sein, um frei zu bleiben.",
    "60": "Du kannst durch neue Ideen oder ungewohnte Herangehensweisen bewusst etwas in deiner Umgebung verändern. Deine Individualität muss sich nicht in einem großen Bruch ausdrücken. Auch kleine Entscheidungen, die wirklich deinen Vorstellungen entsprechen, können dir mehr Freiheit geben.",
    "90": "Wenn du dich durch Regeln oder Erwartungen eingeschränkt fühlst, möchtest du möglicherweise abrupt aus einer Situation heraus. Vielleicht lehnst du etwas schon deshalb ab, weil du das Gefühl hast, jemand anderes bestimmt über dich. Prüfe, ob deine Freiheit tatsächlich bedroht ist oder ob du vor allem anders entscheiden möchtest.",
    "120": "Du kannst auf andere unverwechselbar wirken, weil du häufig deine eigene Sicht auf eine Situation entwickelst. Neue Wege und ungewöhnliche Ideen können Teil deiner natürlichen Präsenz sein. Du darfst deine Eigenart auch in Verbindungen ausleben, die dir Beständigkeit geben.",
    "180": "Du kannst dich zu Menschen hingezogen fühlen, die frei, eigenständig und schwer vorhersehbar sind. Gleichzeitig kann genau diese Unabhängigkeit dich verunsichern. In engen Beziehungen darf Freiraum durch ehrliche Absprachen entstehen, statt erst durch Rückzug oder Distanz."
  },
  "8-10": {
    "0": "Andere können dich als feinfühlig und einfühlsam wahrnehmen, weil du dich auf die Atmosphäre einer Begegnung einstellst. Dabei zeigst du vielleicht nicht immer sofort, was du selbst möchtest. Deine Offenheit darf mit einer klaren eigenen Haltung verbunden sein.",
    "60": "Du kannst dein Gespür für andere bewusst über Zuhören, Kreativität und eine einfühlsame Art ausdrücken. Menschen können sich dadurch verstanden fühlen. Achte darauf, dass du nicht jede Stimmung, die du wahrnimmst, zu deiner eigenen Aufgabe machst.",
    "90": "Menschen können etwas in dir sehen, das nicht dem entspricht, wie du dich selbst empfindest. Wenn du versuchst, jedem dieser Bilder gerecht zu werden, kannst du deine eigene Haltung aus dem Blick verlieren. Du darfst klar zeigen, wer du bist und was du möchtest.",
    "120": "Du kannst auf andere sanft und empfänglich wirken, sodass sie sich dir vielleicht leicht öffnen. Du nimmst möglicherweise auch feine Veränderungen in ihrer Stimmung wahr. Achte darauf, deine eigene Wahrnehmung nicht mit Gewissheit über die Gefühle deines Gegenübers zu verwechseln.",
    "180": "Du kannst in einem Menschen sehr früh ein Potenzial oder Eigenschaften sehen, die du dir in einer Beziehung wünschst. Dadurch kann das Bild, das du von ihm hast, stärker sein als das, was du tatsächlich erlebst. Achte auf sein konkretes Verhalten und nicht nur auf deine Hoffnung."
  },
  "9-10": {
    "0": "Du kannst auf andere intensiv wirken, obwohl du von dir selbst zunächst wenig preisgibst. Du möchtest oft verstehen, was hinter dem sichtbaren Verhalten eines Menschen liegt, und kannst dich selbst nach intensiven Erfahrungen neu ausrichten. Deine Tiefe braucht keine Kontrolle über andere, um wirksam zu sein.",
    "60": "Du kannst in Begegnungen wahrnehmen, welche Muster oder ungelösten Themen unter der Oberfläche liegen, und sie bewusst ansprechen. Auch bei dir selbst kannst du alte Verhaltensweisen erkennen und gezielt verändern. Nutze deine Wirkung, ohne das Ergebnis für andere bestimmen zu wollen.",
    "90": "Wenn du dich angegriffen oder eingeschränkt fühlst, kann dein Bedürfnis entstehen, die Situation wieder unter Kontrolle zu bringen. Andere können diese Entschlossenheit als sehr intensiv erleben. Prüfe, ob du gerade eine echte Grenze schützt oder aus Unsicherheit versuchst, alles zu beherrschen.",
    "120": "Deine Ausstrahlung kann andere Menschen stark berühren, auch wenn du nicht bewusst auffallen möchtest. Du besitzt möglicherweise ein Gespür für das, was unter der Oberfläche liegt, und kannst tiefgreifende Erfahrungen nutzen, um dich selbst weiterzuentwickeln. Durch diese Transformationskraft kannst du auch andere ermutigen, sich ihren eigenen Themen zu stellen.",
    "180": "Du kannst dich zu Menschen hingezogen fühlen, die eine starke Wirkung auf dich haben, und gleichzeitig das Gefühl erleben, dass dir die Kontrolle über eine Beziehung entgleitet. Solche Begegnungen können Fragen nach Vertrauen und Selbstbestimmung sichtbar machen. Achte darauf, was dein Gegenüber tatsächlich tut, und was sein Verhalten in dir auslöst."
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
$("chart-form").addEventListener("submit",async ev=>{
 ev.preventDefault();errors("");
 if($("calculate").disabled)return;
 $("calculate").disabled=true;
 try{
  if(!place&&normalize($("birthplace").value).length>=2)await search();
  if(!place)throw Error("Bitte wähle deinen Geburtsort aus den angezeigten Treffern oder übernimm Koordinaten.");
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
 finally{$("calculate").disabled=false;}
});
})();
