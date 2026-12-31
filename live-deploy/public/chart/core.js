/* ReSoul: tropical geocentric chart; Placidus cusps solved from proportional diurnal arcs. */
(function(root){
"use strict";
const D=Math.PI/180, norm=x=>((x%360)+360)%360, signed=x=>norm(x+180)-180, sin=x=>Math.sin(x*D),cos=x=>Math.cos(x*D),tan=x=>Math.tan(x*D),atan2=(y,x)=>Math.atan2(y,x)/D;
const names=["Sonne","Mond","Merkur","Venus","Mars","Jupiter","Saturn","Uranus","Neptun","Pluto"];
const bodies=["Sun","Moon","Mercury","Venus","Mars","Jupiter","Saturn","Uranus","Neptune","Pluto"];
const glyphs=["☉","☽","☿","♀","♂","♃","♄","♅","♆","♇"];
const signs=["Widder","Stier","Zwillinge","Krebs","Löwe","Jungfrau","Waage","Skorpion","Schütze","Steinbock","Wassermann","Fische"];
const signGlyphs=["♈","♉","♊","♋","♌","♍","♎","♏","♐","♑","♒","♓"];
function dateParts(date,time){
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date),t=/^(\d{2}):(\d{2})$/.exec(time);
 if(!m||!t)throw Error("Bitte gib ein gültiges Geburtsdatum und eine Uhrzeit ein.");
 const a=[+m[1],+m[2],+m[3],+t[1],+t[2]],ms=Date.UTC(a[0],a[1]-1,a[2],a[3],a[4]);
 const q=new Date(ms);
 if(a[0]<1900||a[0]>2099||q.getUTCFullYear()!==a[0]||q.getUTCMonth()!==a[1]-1||q.getUTCDate()!==a[2]||a[3]>23||a[4]>59)throw Error("Bitte wähle ein korrektes Datum ab 1900.");
 return {a,ms};
}
function utcCandidates(date,time,zone){
 const {a,ms}=dateParts(date,time);
 let f;try{f=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});}catch{throw Error("Die Zeitzone ist nicht gültig. Bitte prüfe die Angabe.");}
 function local(t){const p={};for(const x of f.formatToParts(new Date(t)))p[x.type]=x.value;
 return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);}
 const offsets=new Set();for(let i=-48;i<=48;i+=6){const t=ms+i*3600000;offsets.add(local(t)-t);}
 return [...offsets].map(o=>ms-o).filter(t=>local(t)===ms).sort((a,b)=>a-b).map(t=>new Date(t));
}
function angles(date,lat,lon,A){
 if(Math.abs(lat)>=66)return null;
 const theta=norm(A.SiderealTime(date)*15+lon),eps=A.e_tilt(A.MakeTime(date)).tobl;
 const mc=norm(atan2(sin(theta),cos(theta)*cos(eps)));
 const asc=norm(atan2(cos(theta),-(sin(theta)*cos(eps)+tan(lat)*sin(eps))));
 const ra=l=>norm(atan2(sin(l)*cos(eps),cos(l)));
 const arc=l=>90+Math.asin(Math.max(-1,Math.min(1,sin(ra(l))*tan(eps)*tan(lat))))/D;
 function cusp(start,end,target){
  let lo=start,hi=start+norm(end-start);
  for(let i=0;i<60;i++){let mid=(lo+hi)/2,p=signed(ra(mid)-theta)/arc(mid);if(p<target)lo=mid;else hi=mid;}
  return norm((lo+hi)/2);
 }
 const desc=norm(asc+180),c11=cusp(mc,asc,1/3),c12=cusp(mc,asc,2/3),c8=cusp(desc,mc,-2/3),c9=cusp(desc,mc,-1/3);
 const cusps=[asc,norm(c8+180),norm(c9+180),norm(mc+180),norm(c11+180),norm(c12+180),desc,c8,c9,mc,c11,c12];
 if(cusps.some((l,i)=>norm(cusps[(i+1)%12]-l)<=0)||Math.abs(cusps.reduce((s,l,i)=>s+norm(cusps[(i+1)%12]-l),0)-360)>1e-6)throw Error("Die Häuser konnten für diesen Ort nicht zuverlässig berechnet werden.");
 return {asc,mc,cusps};
}
function house(l,cusps){return cusps?cusps.findIndex((c,i)=>norm(l-c)<norm(cusps[(i+1)%12]-c))+1:null;}
function calculate(date,lat,lon,known=true,A=root.Astronomy){
 if(!A||!Number.isFinite(date.getTime())||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error("Ungültige Berechnungsdaten.");
 const a=known?angles(date,lat,lon,A):null;
 const planets=bodies.map((body,i)=>{
  const l=norm(A.Ecliptic(A.GeoVector(A.Body[body],date,true)).elon);
  return {name:names[i],glyph:glyphs[i],longitude:l,sign:Math.floor(l/30),house:house(l,a?.cusps)};
 });
 const targets=[[0,8,"Konjunktion"],[60,5,"Sextil"],[90,7,"Quadrat"],[120,7,"Trigon"],[180,8,"Opposition"]];
 const aspects=[];
 for(let i=0;i<planets.length;i++)for(let j=i+1;j<planets.length;j++){
  const gap=Math.abs(signed(planets[i].longitude-planets[j].longitude));
  const t=targets.find(([angle,orb])=>Math.abs(gap-angle)<=orb);
  if(t)aspects.push({i,j,angle:t[0],type:t[2],orb:Math.abs(gap-t[0])});
 }
 return {planets,aspects,angles:a};
}
// Mean lunar node and mean lunar apogee, Meeus lunar polynomials (J2000 TT centuries).
function lunarPoints(date,A=root.Astronomy){
 const time=A.MakeTime(date),T=time.tt/36525,psi=A.e_tilt(time).dpsi/3600;
 const north=norm(125.0445479-1934.1362891*T+.0020754*T*T+T**3/467441-T**4/60616000);
 const apogee=norm(263.3532465+4069.0137287*T-.01032*T*T-T**3/80053+T**4/18999000),u=apogee-north;
 // Project the mean orbital apogee onto the ecliptic, then refer both points to the true equinox.
 const lilith=norm(north+atan2(sin(u)*cos(5.145396),cos(u))+psi),node=norm(north+psi);
 return {north:node,south:norm(node+180),lilith};
}
function position(l){const total=Math.floor(norm(l)*60+1e-7),s=Math.floor(total/1800),degree=Math.floor((total%1800)/60),minute=total%60;return degree+"° "+String(minute).padStart(2,"0")+"′ "+signs[s];}
// Chinese New Year dates (Gregorian MMDD, 1900-2099), generated from lunar-javascript 1.8.2.
const chineseNewYear=[131,219,208,129,216,204,125,213,202,122,210,130,218,206,126,214,203,123,211,201,220,208,128,216,205,124,213,202,123,210,130,217,206,126,214,204,124,211,131,219,208,127,215,205,125,213,202,122,210,129,217,206,127,214,203,124,212,131,218,208,128,215,205,125,213,202,121,209,130,217,206,127,215,203,123,211,131,218,207,128,216,205,125,213,202,220,209,129,217,206,127,215,204,123,210,131,219,207,128,216,205,124,212,201,122,209,129,218,207,126,214,203,123,210,131,219,208,128,216,205,125,212,201,122,210,129,217,206,126,213,203,123,211,131,219,208,128,215,204,124,212,201,122,210,130,217,206,126,214,202,123,211,201,219,208,128,215,204,124,212,202,121,209,129,217,205,126,214,203,123,211,131,219,207,127,215,205,124,212,202,122,209,129,217,206,126,214,203,124,210,130,218,207,127,215,205,125,212,201,121];
const animals=["Ratte","Büffel","Tiger","Hase","Drache","Schlange","Pferd","Ziege","Affe","Hahn","Hund","Schwein"];
const elements=["Holz","Feuer","Erde","Metall","Wasser"];
const digitSum=n=>[...String(n)].reduce((s,x)=>s+Number(x),0);
function reduceNumber(n){while(n>9&&![11,22,33].includes(n))n=digitSum(n);return n;}
function numberLabel(n){return n>9?n+"/"+digitSum(n):String(n);}
function foundation(date){
 const {a}=dateParts(date,"12:00"),[year,month,day]=a,life=reduceNumber(digitSum(date.replaceAll("-",""))),birth=reduceNumber(day);
 const lunarYear=month*100+day<chineseNewYear[year-1900]?year-1:year;
 const animal=((lunarYear-4)%12+12)%12,stem=((lunarYear-4)%10+10)%10,element=Math.floor(stem/2);
 return {lunarYear,animal,element,chinese:(element===2?"Erd":elements[element])+"-"+animals[animal],birth,life,birthLabel:numberLabel(birth),lifeLabel:numberLabel(life)};
}
const api={norm,signed,signs,signGlyphs,utcCandidates,calculate,position,house,foundation,lunarPoints};
if(typeof module!=="undefined")module.exports=api;else root.ReSoulChart=api;
})(globalThis);
