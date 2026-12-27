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
"Du blühst auf, wenn du selbst entscheiden und etwas in Bewegung bringen kannst. Stillstand kann dich unruhig machen – vor allem, wenn du längst weißt, was du willst.",
"Du brauchst nicht ständig etwas Neues, sondern etwas, das sich wirklich richtig anfühlt. Ist dir etwas wichtig, bleibst du oft länger dabei, als andere erwarten.",
"Du willst verstehen, wie Dinge zusammenhängen. Ein gutes Gespräch kann dich mehr beleben als ein ganzer Tag voller Routine; einschränkende Antworten machen dich schnell neugierig auf Alternativen.",
"Du kannst viel Kraft daraus ziehen, dass sich Menschen bei dir angenommen fühlen. Doch nicht jede Verantwortung für andere ist auch deine – deine eigene emotionale Sicherheit verdient denselben Raum.",
"Du möchtest nicht bloß gesehen werden, sondern für das, was dich wirklich ausmacht. Wenn du dich zurückhältst, um niemandem zu viel zu sein, verlierst du leicht den Zugang zu deiner Lebensfreude.",
"Du bemerkst oft, was noch verbessert werden könnte, selbst wenn andere längst zufrieden sind. Deine Stärke liegt im genauen Hinsehen – dein Wert hängt aber nicht davon ab, alles richtig zu machen.",
"Du erkennst häufig beide Seiten einer Situation. Das kann dich zu einem wertvollen Gegenüber machen, aber auch dazu führen, dass du deine eigene Meinung erst bemerkst, wenn du schon zu viele Kompromisse gemacht hast.",
"Oberflächliche Antworten reichen dir selten. Du möchtest wissen, was unter der Fassade liegt, und kannst aus tiefgreifenden Veränderungen eine neue innere Stärke gewinnen.",
"Du brauchst das Gefühl, dass dein Leben über den nächsten Pflichttermin hinausgeht. Neue Erfahrungen, Erkenntnisse und die Freiheit, deine Überzeugungen zu hinterfragen, können dich innerlich lebendig machen.",
"Du kannst viel aushalten, wenn du weißt, wofür du es tust. Vielleicht fällt es dir leichter, Verantwortung zu übernehmen, als dir zu erlauben, auch einmal nichts leisten zu müssen.",
"Du findest oft eigene Antworten, wenn andere selbstverständlich den vorgegebenen Weg gehen. Wirkliche Zugehörigkeit entsteht für dich dort, wo du dich nicht erst anpassen musst, um angenommen zu werden.",
"Du kannst dich von Dingen berühren lassen, für die sich andere kaum Zeit nehmen. Fantasie und Mitgefühl sind wertvoll, solange du dabei nicht aus dem Blick verlierst, was du selbst brauchst."];
const moon=[
"Gefühle können bei dir sehr unmittelbar auftauchen: Du spürst schnell, wenn etwas nicht stimmt, und möchtest reagieren. Oft brauchst du erst Bewegung oder Abstand, bevor du wieder weich werden kannst.",
"Wenn es emotional unruhig wird, können dir vertraute Abläufe, Berührung oder ein ruhiger Ort helfen. Du brauchst manchmal einfach Zeit, statt sofort über alles sprechen zu müssen.",
"Manchmal verstehst du erst, was du fühlst, wenn du es aussprichst. Doch nicht jedes Gefühl braucht sofort eine Erklärung – auch Unklarheit darf einen Moment bestehen bleiben.",
"Stimmungen, kleine Veränderungen im Tonfall und das Gefühl von Nähe können dich stark berühren. Du brauchst Menschen, bei denen du nicht erst beweisen musst, dass deine Gefühle berechtigt sind.",
"Du kannst großzügig mit Wärme und Zuneigung sein. Wenn du dich emotional übersehen fühlst, trifft dich womöglich weniger das fehlende Lob als das Gefühl, mit deinem Herzen nicht wirklich gesehen zu werden.",
"Du versuchst vielleicht, Gefühle einzuordnen oder etwas Praktisches zu tun, wenn es dir nicht gut geht. Manches darf jedoch gefühlt werden, ohne dass du es vorher lösen musst.",
"Du kannst Spannungen zwischen Menschen schnell wahrnehmen und möchtest sie ausgleichen. Dabei darfst du merken, wann dein Wunsch nach Frieden dich davon abhält, ehrlich zu sagen, was dich verletzt.",
"Vertrauen ist für dich womöglich nichts, das mit schönen Worten entsteht. Du brauchst emotionale Ehrlichkeit und Beständigkeit, bevor du wirklich zeigen kannst, was dich im Innersten bewegt.",
"Wenn dich etwas belastet, kann ein Perspektivwechsel mehr bewirken als langes Grübeln. Gleichzeitig musst du nicht sofort einen Sinn in allem finden, um dir zu erlauben, traurig zu sein.",
"Vielleicht wirkst du nach außen gefasst, obwohl du innerlich viel verarbeitest. Du musst nicht erst alles alleine bewältigen, bevor du dir Nähe und Unterstützung erlauben darfst.",
"Du brauchst auch in enger Verbindung deinen eigenen Raum. Abstand kann dir helfen, Gefühle zu sortieren – er muss aber nicht bedeuten, dass dir ein Mensch weniger wichtig ist.",
"Du bemerkst möglicherweise Stimmungen, noch bevor jemand darüber spricht. Ein wichtiger Unterschied kann für dich sein, zu erkennen, was du selbst empfindest und was du aus deiner Umgebung aufnimmst."];
const asc=[
"Andere erleben dich möglicherweise als direkt und entschlossen, auch wenn du innerlich noch unsicher bist. Du gehst eher auf eine Situation zu, als lange darauf zu warten, dass sie sich von selbst verändert.",
"Du kannst auf andere ruhig und gefestigt wirken. Bevor du dich auf etwas Neues einlässt, möchtest du meist spüren, ob es zu dir passt – Druck kann genau das Gegenteil bewirken.",
"Du findest oft schnell einen Gesprächseinstieg und wirkst auf Menschen vielseitig. Was für dich ehrliche Neugier ist, können andere mitunter für Unentschlossenheit halten.",
"Du nimmst eine neue Umgebung womöglich erst über ihre Atmosphäre wahr. Deine zugängliche oder vorsichtige Art zeigt nicht unbedingt, wie bestimmt du sein kannst, wenn dir etwas wichtig ist.",
"Deine Präsenz kann auffallen, auch wenn du nicht versuchst, im Mittelpunkt zu stehen. Hinter einem selbstbewussten Auftreten kann der Wunsch liegen, einfach so gesehen zu werden, wie du bist.",
"Du beobachtest häufig erst, bevor du dich einbringst. Andere können deine zurückhaltende Aufmerksamkeit für Distanz halten, obwohl du gerade versuchst, die Situation zu verstehen.",
"Du kannst leicht eine angenehme Verbindung herstellen. Manchmal sehen andere zuerst deine entgegenkommende Seite und unterschätzen, wie klar deine eigenen Grenzen sein können.",
"Du beobachtest Menschen möglicherweise genauer, als du dich selbst zeigst. Andere können deine Präsenz als intensiv erleben, ohne zu wissen, wie viel du bereits wahrgenommen hast. Nähe entsteht für dich eher durch Echtheit als durch schnelle Vertrautheit.",
"Du wirkst vielleicht offen und unkompliziert, während du innerlich nach etwas suchst, das wirklich Sinn ergibt. Die Freiheit, deinen eigenen Weg zu wählen, kann dir wichtiger sein als ein perfekter Plan.",
"Andere können dir früh Verantwortung zutrauen, weil du gesammelt und verlässlich wirkst. Sie sehen dabei nicht unbedingt, wie viel Überwindung es dich manchmal kostet, dich verletzlich zu zeigen.",
"Du kannst auf andere unabhängig oder schwer einzuordnen wirken. Du brauchst nicht das Gefühl, überall dazuzugehören, sondern Begegnungen, in denen deine Eigenart Platz hat.",
"Du kannst mit einer leisen, empfänglichen Präsenz auf Menschen wirken. Gerade weil du dich auf unterschiedliche Atmosphären einstellen kannst, ist es wertvoll, deine eigenen Grenzen bewusst wahrzunehmen."];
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
const animalHints=["Du erkennst oft Möglichkeiten, wo andere nur Hindernisse sehen. Nicht jede Gelegenheit muss allerdings sofort genutzt werden.","Du kannst mit Geduld und Ausdauer viel bewegen. Die Frage ist, wann Beständigkeit dich stärkt und wann sie dich am Vertrauten festhalten lässt.","Du findest Kraft, wenn du selbst über deinen Weg bestimmen kannst. Nicht jeder Widerstand muss dabei zum Kampf werden.","Du hast möglicherweise ein feines Gespür dafür, was zwischen Menschen unausgesprochen bleibt. Harmonie darf aber nicht bedeuten, dass du dich selbst zurücknimmst.","Du kannst Menschen mit deinen Ideen und deiner Begeisterung mitreißen. Nicht alles muss außergewöhnlich werden, um für dich wertvoll zu sein.","Du beobachtest lieber genau, bevor du handelst. Deine innere Klarheit muss nicht für jeden sofort nachvollziehbar sein.","Du brauchst Bewegung und die Freiheit, deinen eigenen Rhythmus zu finden. Verbindlichkeit darf sich dabei wie eine Wahl anfühlen, nicht wie ein Käfig.","Du kannst Schönheit und Verbindung in kleinen Dingen finden. Du darfst deine Feinfühligkeit zeigen, ohne dich für fremde Stimmungen verantwortlich zu machen.","Du findest oft kreative Lösungen, wenn der gewohnte Weg nicht funktioniert. Manchmal lohnt es sich, einer Idee länger treu zu bleiben, statt gleich die nächste zu verfolgen.","Du nimmst Details wahr, die andere übersehen, und schätzt klare Worte. Dein Blick für Verbesserungen darf mit derselben Nachsicht einhergehen, die du dir von anderen wünschst.","Loyalität und Aufrichtigkeit können für dich wichtiger sein als bloße Worte. Du darfst prüfen, wem du deine Verlässlichkeit schenkst.","Du kannst dich an echter Nähe und den einfachen Freuden des Lebens erfreuen. Großzügigkeit darf auch bedeuten, dir selbst etwas Gutes zu tun."];
const elementHints=["Holz betont Wachstum und neue Möglichkeiten.","Feuer betont lebendigen Ausdruck und Initiative.","Erde betont Beständigkeit und innere Sicherheit.","Metall betont Klarheit und Prinzipien.","Wasser betont Anpassungsfähigkeit und Tiefgang."];
const birthHints={1:"Du möchtest Dinge auf deine eigene Art angehen, statt auf Erlaubnis zu warten. Achte darauf, dass Eigenständigkeit nicht bedeutet, alles allein zu tragen.",2:"Du bemerkst feine Veränderungen in Begegnungen. Du darfst deinem eigenen Empfinden ebenso viel Gewicht geben wie dem anderer Menschen.",3:"Deine Ideen und Gefühle finden oft über Worte, Humor oder Kreativität ihren Ausdruck. Du musst nicht immer unterhaltsam sein, um wertvoll zu sein.",4:"Du findest Halt, wenn aus Ideen etwas Greifbares wird. Nicht alles muss vorher vollständig planbar sein, damit du anfangen darfst.",5:"Du möchtest Erfahrungen machen, statt das Leben nur zu beobachten. Wenn dir alles zu vorhersehbar wird, brauchst du möglicherweise neue Impulse und mehr Raum für eigene Entscheidungen.",6:"Du hast möglicherweise ein Gespür dafür, was Menschen brauchen. Fürsorge wird erst dann stimmig, wenn du dich selbst darin nicht vergisst.",7:"Du willst wissen, was hinter einer Aussage oder Erfahrung steckt. Erkenntnis braucht manchmal Rückzug – aber auch das Vertrauen, das Leben nicht vollständig erklären zu müssen.",8:"Du erkennst Möglichkeiten, etwas zu gestalten und zu bewegen. Deine Stärke darf unabhängig davon bestehen, ob andere sie anerkennen.",9:"Du kannst vieles aus einer übergeordneten Perspektive betrachten. Verstehen bedeutet jedoch nicht, dass du alles hinnehmen musst.",11:"Du kannst von Ideen, Zwischentönen und inneren Bildern berührt werden. Es darf Zeit brauchen, bis du erkennst, was du daraus machen möchtest.",22:"Du kannst große Vorstellungen mit einem Blick für das Machbare verbinden. Ein kleiner konkreter Schritt ist oft wertvoller als der perfekte Gesamtplan.",33:"Du kannst durch Worte und Zuwendung andere ermutigen. Diese Fähigkeit braucht Grenzen, damit deine eigene Kraft erhalten bleibt."};
const lifeHints={1:"Dein Weg kann dich immer wieder vor die Frage stellen, ob du deiner eigenen Entscheidung vertraust – auch wenn andere sie nicht verstehen. Eigenständigkeit darf mit Verbundenheit zusammengehen.",2:"Dein Weg führt dich symbolisch zu einer Verbindung, in der du weder dich selbst verlierst noch alles allein tragen musst.",3:"Eine zentrale Einladung ist, dich mit deiner eigenen Stimme sichtbar zu machen – auch mit den Seiten, die nicht leicht oder unterhaltsam sind.",4:"Du möchtest etwas aufbauen, das nicht beim ersten Gegenwind zusammenbricht. Dein Entwicklungsweg liegt darin, Sicherheit auch in dir selbst zu finden und nicht ausschließlich in dem, was du kontrollieren kannst.",5:"Dein Weg verbindet Freiheit mit Verantwortung: Nicht jede Veränderung führt dich näher zu dir, aber bewusste Entscheidungen können es.",6:"Du darfst lernen, Verantwortung aus Liebe zu übernehmen statt aus dem Gefühl, für das Wohlergehen aller zuständig zu sein.",7:"Dein Weg führt dich symbolisch vom bloßen Analysieren hin zu einem Vertrauen, das auch Unsicherheit zulässt.",8:"Dein Weg berührt die Frage, wie du Einfluss, Selbstwert und Verantwortung miteinander verbindest, ohne deinen Wert an Leistung zu knüpfen.",9:"Dein Weg lädt dich ein, Mitgefühl zu leben und Vergangenes loszulassen, ohne deine eigenen Grenzen preiszugeben.",11:"Dein Weg kann darin liegen, innere Erkenntnisse in eine Form zu bringen, die dich stärkt und auch anderen Orientierung geben kann.",22:"Dein Weg verbindet Vision und Umsetzung. Du darfst große Ziele in überschaubare Schritte übersetzen, statt dich an der Größe deiner Ideen zu messen.",33:"Dein Weg lädt dazu ein, Mitgefühl zu verkörpern und andere zu inspirieren, ohne aus Liebe die Verantwortung für ihren Weg zu übernehmen."};
// One close major aspect; each pair has an individual supportive and challenging interpretation.
const aspectPairs={
"0-1":["Dein inneres Bedürfnis und das, was du bewusst willst, können sich gegenseitig stärken. Du findest leichter zu Entscheidungen, die sich auch emotional richtig anfühlen.","Vielleicht möchtest du etwas ganz anderes, als du in einem bestimmten Moment emotional brauchst. Du darfst beides ernst nehmen, statt dich innerlich für eine Seite zu entscheiden."],
"0-2":["Du kannst dich über Worte und Gedanken besonders unmittelbar ausdrücken. Gespräche helfen dir womöglich, deine eigene Haltung zu erkennen.","Du kannst dich stark mit deinen Gedanken identifizieren. Nicht jede andere Meinung muss deshalb ein Angriff auf dich sein."],
"0-3":["Dein Selbstgefühl kann wachsen, wenn du Schönheit, Verbundenheit und echte Wertschätzung erlebst. Du darfst dabei deinen eigenen Geschmack als Ausdruck deiner Identität verstehen.","Vielleicht möchtest du gemocht werden und zugleich ganz du selbst bleiben. Nicht jede Zustimmung ist es wert, dafür etwas von dir aufzugeben."],
"0-4":["Was dir wichtig ist, kann dir unmittelbar Kraft zum Handeln geben. Du erlebst dich womöglich besonders lebendig, wenn du selbst etwas in Gang bringst.","Zwischen dem, was du willst, und dem Drang, sofort zu handeln, kann Reibung entstehen. Nicht jeder Widerstand verlangt, dass du deine Stärke beweist."],
"0-5":["Du kannst besonders wachsen, wenn du dir erlaubst, größer zu denken als bisher. Vertrauen in deine Möglichkeiten kann dich zu neuen Erfahrungen führen.","Du kannst dir viel zutrauen und dabei gelegentlich mehr versprechen, als du gleichzeitig umsetzen kannst. Deine Möglichkeiten brauchen keinen ständigen Beweis."],
"0-6":["Du kannst Vertrauen in dich entwickeln, indem du Verantwortung übernimmst und Schritt für Schritt erlebst, was du selbst aufgebaut hast. Deine Stärke liegt oft in deiner Beständigkeit.","Vielleicht hast du das Gefühl, erst etwas leisten oder beweisen zu müssen, bevor du dir Anerkennung erlaubst. Dein Wert besteht auch dann, wenn du gerade nichts erreichst."],
"0-7":["Du kannst deinen eigenen Weg finden, indem du Gewohntes hinterfragst. Eigenständigkeit und neue Perspektiven können deinem Selbstausdruck Kraft geben.","Du willst womöglich dazugehören und dich zugleich nicht einschränken lassen. Freiheit muss nicht immer bedeuten, alles Bisherige hinter dir zu lassen."],
"0-8":["Fantasie, Feingefühl und Sinn für das Unsichtbare können deinen Selbstausdruck bereichern. Du darfst inneren Bildern auch eine greifbare Form geben.","Vielleicht fällt es dir manchmal schwer, zwischen deinem eigenen Wunsch und dem zu unterscheiden, was andere in dir sehen. Klarheit entsteht, wenn du dir selbst zuhörst."],
"0-9":["Du kannst aus tiefgreifenden Erfahrungen neue Kraft schöpfen. Wenn du etwas wirklich verstanden hast, verändert sich oft nicht nur dein Blick darauf, sondern dein Umgang damit.","Du kannst ein starkes Bedürfnis haben, selbst über dein Leben zu bestimmen. Nicht jede Unsicherheit muss durch Kontrolle beantwortet werden."],
"1-2":["Du kannst Worte für Empfindungen finden, die zunächst schwer zu greifen sind. Ein ehrliches Gespräch kann dir helfen, dein Inneres besser zu verstehen.","Vielleicht verstehst du etwas längst mit dem Kopf, während dein Gefühl noch nicht mitkommt. Du musst dich nicht in ein Gefühl hineindenken oder aus ihm herausreden."],
"1-3":["Zuneigung und emotionale Geborgenheit können sich für dich gegenseitig verstärken. Du fühlst dich womöglich besonders verbunden, wenn Liebe auch in kleinen Gesten spürbar wird.","Du möchtest vielleicht Nähe bewahren, obwohl du gerade etwas anderes brauchst. Deine Gefühle müssen nicht immer angenehm für andere sein, um einen Platz zu haben."],
"1-4":["Deine Gefühle können dir den Mut geben, für dich einzustehen. Bewegung und bewusstes Handeln können dir helfen, wieder bei dir anzukommen.","Wenn dich etwas trifft, kann der Impuls zu reagieren schneller sein als das Verstehen dessen, was darunterliegt. Eine kurze Pause kann dir helfen, zwischen Verletzung und Grenze zu unterscheiden."],
"1-5":["Du kannst nach belastenden Erfahrungen wieder Möglichkeiten erkennen. Wärme, persönliches Wachstum und ein neuer Blick auf das Geschehene können dich innerlich stärken.","Vielleicht versuchst du, Gefühle durch Optimismus größerer Perspektiven zu überspringen. Du darfst auch einmal enttäuscht sein, ohne sofort das Gute darin finden zu müssen."],
"1-6":["Du kannst Halt finden, indem du deinen Gefühlen verlässlich Raum gibst. Beständigkeit bedeutet nicht, Gefühle zu unterdrücken, sondern für sie da zu sein.","Du kannst nach außen funktionieren, auch wenn du innerlich Unterstützung brauchst. Vielleicht erlaubst du dir Schwäche erst, wenn niemand mehr etwas von dir erwartet."],
"1-7":["Du kannst neue emotionale Wege finden, statt jedes alte Muster zu wiederholen. Abstand und ein Perspektivwechsel können dir helfen, Nähe bewusster zu gestalten.","Vielleicht brauchst du Nähe und kurz darauf wieder viel Raum. Du darfst beides mitteilen, ohne dich zwischen völliger Unabhängigkeit und Verbundenheit entscheiden zu müssen."],
"1-8":["Du nimmst möglicherweise die Stimmung eines Menschen wahr, lange bevor er sie in Worte fasst. Deine Empfindsamkeit kann eine Stärke sein – besonders, wenn du unterscheiden lernst, was wirklich zu dir gehört und was du aus deinem Umfeld aufnimmst.","Du kannst dich stark in Stimmungen oder Vorstellungen hineinfühlen und dabei deine eigenen Bedürfnisse aus dem Blick verlieren. Nicht jedes Gefühl in deiner Nähe muss von dir getragen werden."],
"1-9":["Du kannst Gefühle tief erfassen und aus emotionalen Erfahrungen innere Erkenntnis gewinnen. Echtheit kann dir dabei mehr Sicherheit geben als das bloße Vermeiden schwieriger Themen.","Nähe kann sich besonders intensiv anfühlen, wenn Vertrauen oder Verlust berührt werden. Du darfst wahrnehmen, wann du Sicherheit suchst und wann du tatsächlich eine Grenze setzen möchtest."],
"2-10":["Du kannst deine Gedanken so ausdrücken, dass andere schnell Zugang zu dir finden. Sprache ist womöglich ein wichtiger Teil deiner Präsenz.","Was du denkst und wie du auf andere wirkst, kann auseinandergehen. Du darfst nachfragen, statt aus Missverständnissen Rückschlüsse auf deinen Wert zu ziehen."],
"3-10":["Wärme und Wertschätzung können sich in deiner Art zeigen, anderen zu begegnen. Du darfst deinen eigenen Geschmack sichtbar werden lassen.","Du willst vielleicht angenehm auf andere wirken, obwohl dir gerade etwas nicht entspricht. Du darfst dich zeigen, ohne dich zuerst gefällig zu machen."],
"4-10":["Deine Entschlossenheit kann in deiner Präsenz spürbar sein. Du kannst besonders authentisch wirken, wenn du klar für das einstehst, was dir wichtig ist.","Manchmal kann deine Direktheit stärker ankommen, als du sie gemeint hast. Du darfst für dich einstehen, ohne dich ständig im Abwehrmodus zu erleben."],
"5-10":["Dein Entdeckergeist kann andere ermutigen. Du kannst Begegnungen als Möglichkeit erleben, gemeinsam neue Perspektiven zu gewinnen.","Du kannst auf andere sehr zuversichtlich wirken, auch wenn du selbst noch Fragen hast. Du musst nicht immer mehr aus einer Situation machen, als gerade da ist."],
"6-10":["Deine Verlässlichkeit kann für andere spürbar sein. Du darfst das Vertrauen, das Menschen dir entgegenbringen, auch dir selbst schenken.","Andere können dich ernster oder gefasster wahrnehmen, als du dich innerlich fühlst. Du musst nicht erst perfekt vorbereitet sein, um dich zu zeigen."],
"7-10":["Deine Eigenart kann Menschen inspirieren, Gewohntes zu hinterfragen. Du kannst dir erlauben, sichtbar anders zu sein, ohne daraus einen Gegensatz zu anderen zu machen.","Du kannst dich schnell eingeengt fühlen, wenn andere ein festes Bild von dir haben. Deine Freiheit darf auch in beständigen Begegnungen bestehen."],
"8-10":["Du kannst auf Menschen empfänglich oder inspirierend wirken. Dein Gespür für Atmosphäre wird besonders wertvoll, wenn deine eigenen Grenzen klar bleiben.","Andere schreiben dir womöglich Eigenschaften zu, in denen du dich selbst nicht wiederfindest. Du musst nicht jede Vorstellung erfüllen, die jemand von dir entwickelt."],
"9-10":["Deine Präsenz kann eine Tiefe vermitteln, die über deine Worte hinausgeht. Du darfst diese Wirkung bewusst gestalten, ohne dich verstellen zu müssen.","Du kannst intensive Reaktionen auslösen und dich dabei selbst missverstanden fühlen. Du darfst unterscheiden zwischen deiner tatsächlichen Verantwortung und dem, was andere in dich hineinlesen."],
"0-10":["Dein bewusster Selbstausdruck und deine Art, der Welt zu begegnen, können sich gegenseitig stärken. Du kannst dich zeigen, ohne eine Rolle spielen zu müssen.","Wie andere dich erleben und wie du dich selbst verstehst, kann voneinander abweichen. Du darfst deine Identität ausdrücken, statt dich an den Erwartungen deiner Umgebung auszurichten."],
"1-10":["Deine Gefühle können sich in deiner Präsenz zeigen, auch wenn du wenig sagst. Du darfst deiner natürlichen Art der Begegnung vertrauen.","Du kannst anders wirken, als du dich gerade fühlst. Nicht jeder muss deine innere Welt sofort erkennen, aber du darfst wichtigen Menschen zeigen, was wirklich in dir vorgeht."]};
function personalAspect(r,unknown){
 // Unknown birth time means the exact Moon positions and angles are not dependable.
 if(unknown)return null;
 const candidates=r.aspects.filter(x=>x.i<2&&x.orb<=(x.angle===60?3:5));
 if(r.angles)r.planets.forEach((p,i)=>{const gap=Math.abs(C.signed(p.longitude-r.angles.asc));for(const [angle,limit,type] of [[0,5,"Konjunktion"],[60,3,"Sextil"],[90,5,"Quadrat"],[120,5,"Trigon"],[180,5,"Opposition"]]){const orb=Math.abs(gap-angle);if(orb<=limit)candidates.push({i,j:10,angle,orb,type});}});
 const best=candidates.filter(x=>aspectPairs[x.i+"-"+x.j]).sort((a,b)=>a.orb-b.orb)[0];
 if(!best)return null;
 const pair=aspectPairs[best.i+"-"+best.j];
 const title=r.planets[best.i].name+" "+best.type+" "+(best.j===10?"Aszendent":r.planets[best.j].name);
 return {title,description:pair[best.angle===90||best.angle===180?1:0],orb:best.orb};
}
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
 views.push(shortEnergy("Chinesische Grundenergie","◇",base.chinese,animalHints[base.animal]+" "+elementHints[base.element]),shortEnergy("Deine Geburtstagszahl","✦",base.birthLabel,birthHints[base.birth]),shortEnergy("Deine Lebenszahl","✧",base.lifeLabel,lifeHints[base.life]));
 $("readings").replaceChildren(...views);
 const personal=personalAspect(r,unknown),feature=$("personal-aspect");feature.hidden=!personal;feature.replaceChildren();
 if(personal){feature.append(E("p","eyebrow","Ein Aspekt deiner Geburtskonstellation"),E("h3",null,personal.title),E("p","aspect-description",personal.description),E("p","aspect-orb","Orbis: "+personal.orb.toFixed(1).replace(".",",")+"° · ein erster Reflexionsimpuls"));}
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
