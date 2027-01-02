const $=i=>document.getElementById(i);
const sid=id=>{if(id==null||id==='')return id;const s=String(id);if(/[^\d.-]/.test(s))return s;const n=+s;return isFinite(n)?n:s};
const sameId=(a,b)=>String(a)===String(b);
let map=null,layer=null;
function ensureMap(){if(map)return;map=L.map('map').setView([36,-117],6);layer=L.layerGroup().addTo(map);
 L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap'}).addTo(map)}
const P=new URLSearchParams(location.search);['s','d','dep'].forEach(k=>{if(P.get(k))$(k).value=P.get(k)});
const LS={get:(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set:(k,v)=>localStorage.setItem(k,JSON.stringify(v))};
const loadPrices=()=>LS.get('ttp_prices',{}),savePrices=p=>{LS.set('ttp_prices',p);showCount();renderRates()};
const showCount=()=>{const ids=new Set(Object.keys(loadPrices()));(typeof HIST!=='undefined'?HIST.sessions:[]).forEach(x=>{if(x.price_per_kwh||(x.kwh&&x.cost_usd))ids.add(String(x.site_id))});$('pcount').textContent=`(${ids.size} stations)`};
// ---- Superchargers: bundled list, optional live refresh (supercharge.info sends CORS *)
let SITES=[],HIST={sessions:[]},histReady=false;
async function loadHist(){try{HIST=await (await fetch('history.json')).json()}catch{}histReady=true;renderHist();renderRates();showCount();
 if(pinSel)selectPin(pinSel);if(firstSel)selectFirst(firstSel);refreshLastSearch()}
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fd=d=>MON[+d.slice(5,7)-1]+' '+(+d.slice(8,10));
const histFor=id=>HIST.sessions.filter(x=>x.site_id==id).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
const badge=id=>{const h=histFor(id);if(!h.length)return '';const x=h[0];return `<span class="hb">You charged here (${esc(x.period||'off-peak')}) — ${fd(x.date)}, $${x.cost_usd.toFixed(2)}${h.length>1?' · '+h.length+' visits':''}</span>`};
// built-in off-peak / multi-window rates from history.json schedules (else history sessions); localStorage overrides
// When PRICE_PUSH is bumped, stale ttp_prices for PRICE_PUSH_IDS are dropped so the new built-ins take effect on the phone.
const PRICE_PUSH=22,PRICE_PUSH_IDS=['192','8146','9299'];
function applyPricePush(){if(LS.get('ttp_prices_ver',0)>=PRICE_PUSH)return;const p=loadPrices();let ch=false;for(const id of PRICE_PUSH_IDS){if(Object.prototype.hasOwnProperty.call(p,id)){delete p[id];ch=true}}if(ch)savePrices(p);LS.set('ttp_prices_ver',PRICE_PUSH)}
function schedPrice(id){const s=(HIST.schedules||{})[id];if(!s||!Array.isArray(s.bands))return null;const hourly=Array(24).fill(null);
 for(const [a,b,r] of s.bands){for(let i=a%24,n=0;n<24&&(n==0||i!=b%24);i=(i+1)%24,n++)hourly[i]=+r}
 return {name:s.name,hourly,entered:s.entered,source:'built-in schedule ('+(s.source||'entered')+')',builtin:true,schedule:true,congestion:s.congestion_fee_per_min??null}}
const openHrs=id=>{const s=(HIST.schedules||{})[id];return s&&Array.isArray(s.open)&&s.open.length==2?s.open.map(Number):null};
const guessHrs=id=>{const s=(HIST.schedules||{})[id];if(!s||!Array.isArray(s.guess_bands))return null;const g=Array(24).fill(null);for(const [x,y,r] of s.guess_bands){for(let i=Math.floor(x)%24,n=0;n<24&&(n==0||i!=Math.floor(y)%24);i=(i+1)%24,n++)g[i]=+r}return g};
const congFee=id=>{const s=(HIST.schedules||{})[id];return s&&s.congestion_fee_per_min!=null?s.congestion_fee_per_min:null};
const congNote=id=>{const f=congFee(id);return f!=null?`<div class="muted">Congestion fee up to $${(+f).toFixed(2)}/min</div>`:''};
function builtinPrice(id){const sp=schedPrice(id);if(sp)return sp;const h=histFor(id).filter(x=>x.price_per_kwh||(x.kwh&&x.cost_usd));if(!h.length)return null;const x=h[0];
 const rate=x.price_per_kwh||+(x.cost_usd/x.kwh).toFixed(3),op=HIST.default_off_peak||{start:23,end:8},a=x.off_peak_start??op.start,b=x.off_peak_end??op.end;
 const hourly=Array(24).fill(null);for(let i=a;i!=b;i=(i+1)%24)hourly[i]=rate;return {name:x.label,hourly,entered:x.date,source:'built-in (charging history)',builtin:true}}
function renderHist(){const s=[...HIST.sessions].sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
 $('hist').innerHTML=s.map(x=>{const t=x.time.split(':');return `<div class="opt"><b>${esc(homeLabel(x.label)||x.label)}</b><br>${fd(x.date)}, ${x.date.slice(0,4)} · ${fh(+t[0]+t[1]/60)} · <b>$${x.cost_usd.toFixed(2)}</b> · ${esc(x.period)}${x.kwh?` · ${x.kwh} kWh`:''}${x.price_per_kwh?` · $${(+x.price_per_kwh).toFixed(2)}/kWh`:' · $/kWh not recorded'}${x.duration_min?` · ${x.duration_min} min`:''}</div>`}).join('')||'<div class="muted">No sessions.</div>'}
// Read-only rate list from history.json (schedules, then history-only off-peak). localStorage prices are shown in addition, labeled as saved on this phone.
function fmtClock(h){h=+h;if(!isFinite(h))return '';if(Math.abs(h-24)<1e-9)return '12 AM';
 const w=((h%24)+24)%24;if(w<1e-9)return '12 AM';let H=Math.floor(w+1e-9),m=Math.round((w-H)*60);if(m===60){H++;m=0}if(H>=24)return '12 AM';
 const ap=H<12?' AM':' PM',hr=H%12||12;return m?hr+':'+String(m).padStart(2,'0')+ap:hr+ap}
function allDay(a,b){return Math.abs(((+b-+a)%24+24)%24)<1e-6}
function rangeTxt(a,b){return allDay(a,b)?'all day':fmtClock(a)+'–'+fmtClock(b)}
function bandSegs(a,b){a=+a;b=+b;if(allDay(a,b))return [[0,24]];a=((a%24)+24)%24;if(Math.abs(b-24)<1e-9)return [[a,24]];b=((b%24)+24)%24;return a<b?[[a,b]]:[[a,24],[0,b]]}
// Guess bands are whole hours; clip the label to opening hours (4:00–8:00 while open from 4:30 reads 4:30 AM–8 AM).
function clipGuess(a,b,open){const raw=bandSegs(a,b);if(!open||open.length!==2)return raw;const op=bandSegs(open[0],open[1]),out=[];
 for(const [as,ae] of raw)for(const [bs,be] of op){const s=Math.max(as,bs),e=Math.min(ae,be);if(e-s>1e-6)out.push([s,e])}return out.length?out:raw}
function joinSegs(segs){if(segs.length===2){const [a,c]=segs;if(a[1]===24&&c[0]===0)return [[a[0],c[1]]];if(c[1]===24&&a[0]===0)return [[c[0],a[1]]]}return segs}
function hourlyToBands(h){const o=[];let s=0;for(let i=1;i<=24;i++)if(i===24||h[i]!==h[s]){if(h[s]!=null&&isFinite(+h[s]))o.push([s,i,+h[s]]);s=i}
 if(o.length>=2&&o[0][0]===0&&o[o.length-1][1]===24&&o[0][2]===o[o.length-1][2]){const last=o.pop();o[0]=[last[0],o[0][1],o[0][2]]}return o}
function rateRow(price,a,b,est,prefix){const p=(est?'~':'')+'$'+(+price).toFixed(2)+'/kWh';let when=rangeTxt(a,b);if(prefix)when=prefix+' '+when;if(est)when+=' (estimate)';
 return `<div class="rr${est?' unk':''}"><b>${p}</b><span class="when">${when}</span></div>`}
function fdFull(d){return d&&/^\d{4}-\d{2}-\d{2}/.test(d)?fd(d)+', '+d.slice(0,4):''}
function savedHtml(p){if(!p||!Array.isArray(p.hourly)||p.hourly.length!==24)return '';
 const rows=hourlyToBands(p.hourly).map(([a,b,r])=>rateRow(r,a,b,false)).join('');if(!rows)return '';
 const when=fdFull(p.entered);return `<div class="ys"><div class="muted">Your saved price (on this phone)${when?' · entered '+when:''}</div>${rows}</div>`}
function rateStation(name,rows,notes,saved){return `<div class="opt"><b>${esc(name)}</b>${rows}${notes.map(n=>`<div class="muted">${n}</div>`).join('')}${saved||''}</div>`}
function byName(a,b){return a.name.localeCompare(b.name,'en',{sensitivity:'base'})}
function renderRates(){const el=$('rates');if(!el||!histReady)return;const prices=loadPrices(),seen=new Set(),full=[];
 for(const [id,s] of Object.entries(HIST.schedules||{})){seen.add(String(id));const rows=[];
  for(const band of (s.bands||[]))if(Array.isArray(band)&&band.length>=3&&isFinite(+band[2]))rows.push(rateRow(band[2],band[0],band[1],false));
  for(const band of (s.guess_bands||[]))if(Array.isArray(band)&&band.length>=3&&isFinite(+band[2]))for(const [x,y] of joinSegs(clipGuess(band[0],band[1],s.open)))rows.push(rateRow(band[2],x,y,true));
  if(!rows.length)continue;const notes=[],open=Array.isArray(s.open)&&s.open.length===2?(allDay(s.open[0],s.open[1])?'Open 24 hours':'Open '+fmtClock(s.open[0])+'–'+fmtClock(s.open[1])):'';
  if(open)notes.push(open);if(s.congestion_fee_per_min!=null&&isFinite(+s.congestion_fee_per_min))notes.push(`Congestion fee $${(+s.congestion_fee_per_min).toFixed(2)}/min`);
  const ent=fdFull(s.entered);if(ent)notes.push('Entered '+ent);const name=s.name||('Station '+id);
  full.push({name,html:rateStation(name,rows.join(''),notes,savedHtml(prices[id]))})}
 full.sort(byName);
 const op=HIST.default_off_peak||{start:23,end:8},by=new Map();
 for(const x of (HIST.sessions||[])){if(x.site_id==null)continue;const id=String(x.site_id);if(seen.has(id))continue;
  const rate=x.price_per_kwh!=null&&x.price_per_kwh!==''?+x.price_per_kwh:(x.kwh&&x.cost_usd!=null?+(+x.cost_usd/+x.kwh).toFixed(3):null);
  if(rate==null||!isFinite(rate))continue;const key=(x.date||'')+(x.time||''),prev=by.get(id);if(!prev||key>prev.key)by.set(id,{x,rate})}
 const off=[];
 for(const [id,{x,rate}] of by){const name=x.label||('Station '+id),row=rateRow(rate,x.off_peak_start??op.start,x.off_peak_end??op.end,false,'off-peak');
  const notes=['Daytime rate unknown'+(fdFull(x.date)?' · session '+fdFull(x.date):'')];
  off.push({name,html:rateStation(name,row,notes,savedHtml(prices[id]))})}
 off.sort(byName);
 const extra=[];
 for(const [id,p] of Object.entries(prices)){if(seen.has(id)||by.has(id))continue;const block=savedHtml(p);if(!block)continue;const name=p.name||('Station '+id);
  extra.push({name,html:rateStation(name,'',[],block)+`<button type="button" class="sm" data-rateedit="${esc(id)}" data-name="${esc(name)}">Edit saved rate</button>`})}
 extra.sort(byName);
 const parts=[];if(full.length)parts.push('<div class="rgrp">Full schedules</div>'+full.map(s=>s.html).join(''));
 if(off.length)parts.push('<div class="rgrp">Off-peak only</div>'+off.map(s=>s.html).join(''));
 if(extra.length)parts.push('<div class="rgrp">Your saved prices</div>'+extra.map(s=>s.html).join(''));
 el.innerHTML=parts.join('')||'<div class="muted">No rates yet.</div>'}
function refreshLastSearch(){if($('last')&&!pinSel&&$('last').value.trim().length>1)renderLastSug($('last').value);if($('first')&&!firstSel&&$('first').value.trim().length>1)renderFirstSug($('first').value)}
function withAddr(sites,byId){return sites.map(s=>{
 if(s[6]||s[7]||s[9])return s;const b=byId.get(s[0]);if(!b)return s;
 return [s[0],s[1],s[2],s[3],s[4],s[5],b[6]||'',b[7]||'',b[8]||'',String(b[9]||'')]})}
function useSites(sites,label){SITES=sites||[];indexSites();refreshLastSearch();if($('sinfo'))$('sinfo').textContent=label}
async function loadSites(){
 const c=LS.get('ttp_sites',null);
 if(c&&Array.isArray(c.sites)&&c.sites.length){useSites(c.sites,`${c.sites.length} sites, updated ${c.generated}`);return}
 let bundled=[],gen='';
 try{const j=await (await fetch('sites.json')).json();bundled=j.sites||[];gen=j.generated||''}catch{}
 useSites(bundled,`${bundled.length} sites (bundled ${gen})`)}
async function refreshSitesDaily(){const today=new Date().toISOString().slice(0,10);if(LS.get('ttp_sites_day','')===today)return;
 try{const a=await (await fetch('https://supercharge.info/service/supercharge/allSites')).json(),C=new Set(['USA','Canada','Mexico']);
  const s=a.filter(x=>x.status==='OPEN'&&x.gps&&C.has(x.address?.country)).map(x=>{const ad=x.address||{};return [x.id,x.name,+x.gps.latitude.toFixed(5),+x.gps.longitude.toFixed(5),x.stallCount,x.powerKilowatt,ad.street||'',ad.city||'',ad.state||'',ad.zip||'']});
  if(s.length){LS.set('ttp_sites',{generated:today,sites:s});LS.set('ttp_sites_day',today);useSites(s,`${s.length} sites, updated ${today}`)}}
 catch(e){if($('sinfo')&&!SITES.length)$('sinfo').textContent='Station list update failed; using saved list.'}}
$('ref').onclick=async()=>{$('sinfo').textContent='Downloading…';LS.set('ttp_sites_day','');await refreshSitesDaily();if(!SITES.length)await loadSites()};
// ---- Nominatim: 1 request/sec max, cached, no per-keystroke autocomplete (per usage policy)
let lastGeo=0;const geoCache=LS.get('ttp_geo',{});
const HOME=[34.42,-118.56]; // Valencia (Santa Clarita), CA: bias bare place names toward home
const HOME_LABEL='22966 Garzota Dr, Valencia, CA 91354';
const HOME_AT=[34.4369179,-118.5377088];
function isHomePlace(p){if(!p)return false;const name=String(typeof p==='string'?p:(p.name||p.q||''));
 if(name===HOME_LABEL||/garzota/i.test(name)||/\b22966\b/.test(name)||/rancho santa clarita/i.test(name))return true;
 const lat=typeof p==='object'?+p.lat:NaN,lon=typeof p==='object'?+p.lon:NaN;
 if(isFinite(lat)&&isFinite(lon)&&havSafe([lat,lon],HOME_AT)<150/1609.34)return true;
 const raw=LS.get(PLKEY,{}),h=raw&&raw.home;if(h&&isFinite(lat)&&isFinite(+h.lat)&&havSafe([lat,lon],[+h.lat,+h.lon])<0.15&&(/garzota|22966|rancho santa clarita/i.test(h.name||'')||h.name===HOME_LABEL))return true;
 return false}
function havSafe(a,b){if(typeof hav==='function')return hav(a,b);const R=Math.PI/180,la1=a[0]*R,la2=b[0]*R,h=Math.sin((la2-la1)/2)**2+Math.cos(la1)*Math.cos(la2)*Math.sin((b[1]-a[1])*R/2)**2;return 2*3958.8*Math.asin(Math.sqrt(h))}
function homeLabel(p){if(p==null||p==='')return p;if(typeof p==='string')return isHomePlace(p)?HOME_LABEL:p;return isHomePlace(p)?HOME_LABEL:(p.name||'')}
function canonGeoHit(x){if(!x)return x;return isHomePlace(x)?{...x,name:HOME_LABEL}:x}
function canonGeoList(list){return Array.isArray(list)?list.map(canonGeoHit):list}
function rewriteGeoCache(){let ch=false;for(const key of Object.keys(geoCache)){const next=canonGeoList(geoCache[key]);
 if(JSON.stringify(next)!==JSON.stringify(geoCache[key])){geoCache[key]=next;ch=true}}
 if(ch)LS.set('ttp_geo',geoCache)}
function usFirst(g){const us=x=>/united states/i.test(x.name||'');return g.slice().sort((a,b)=>(us(b)?1:0)-(us(a)?1:0))}
function looksLikeStreet(q){return /\d/.test(q)&&/[a-z]/i.test(q)}
function withoutZip(q){return String(q||'').replace(/\b\d{5}(?:-\d{4})?\b/,'').replace(/\s+,/g,',').replace(/,\s*,/g,',').replace(/[,\s]+$/,'').trim()}
function geocodeCensus(q){return new Promise(resolve=>{const cb='ttpCensus'+Date.now()+Math.random().toString(36).slice(2,6);const s=document.createElement('script');let done=false;
 const finish=rows=>{if(done)return;done=true;clearTimeout(timer);try{delete window[cb]}catch{}s.remove();resolve(rows)};
 const timer=setTimeout(()=>finish([]),8000);
 window[cb]=data=>{const hits=((data&&data.result&&data.result.addressMatches)||[]).map(x=>({name:x.matchedAddress,lat:+x.coordinates.y,lon:+x.coordinates.x})).filter(x=>x.name&&isFinite(x.lat)&&isFinite(x.lon));finish(hits)};
 s.onerror=()=>finish([]);
 s.src='https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?'+new URLSearchParams({address:q,benchmark:'Public_AR_Current',format:'jsonp',callback:cb});
 document.head.appendChild(s)})}
async function geocode(q){q=q.trim();const key='v3:'+q.toLowerCase();const cached=geoCache[key]||geoCache['v2:'+q.toLowerCase()];
 if(Array.isArray(cached)&&cached.length){const hit=canonGeoList(cached);geoCache[key]=hit;LS.set('ttp_geo',geoCache);return hit}
 let g=[];try{g=await geocode1(q)}catch{g=[]}
 if(!g.length&&looksLikeStreet(q)){try{g=await geocodeCensus(q)}catch{g=[]}}
 if(!g.length){try{g=await geocodeOpenMeteo(q)}catch{g=[]}}
 if(!g.length&&withoutZip(q)&&withoutZip(q)!==q){try{g=await geocode1(withoutZip(q))}catch{g=[]}if(!g.length){try{g=await geocodeCensus(withoutZip(q))}catch{g=[]}}}
 if(!/[,\d]/.test(q)&&g.length){const dh=x=>hav(HOME,[x.lat,x.lon]);if(!g.some(x=>dh(x)<300)){try{g=(await geocode1(q+', CA')).concat(g)}catch{}}
  g=g.map((x,i)=>({x,i})).sort((a,b)=>(dh(a.x)<300?0:1)-(dh(b.x)<300?0:1)||(dh(a.x)<300&&dh(b.x)<300?dh(a.x)-dh(b.x):a.i-b.i)).map(o=>o.x).slice(0,5)}
 g=canonGeoList(usFirst(g).slice(0,5));if(g.length){geoCache[key]=g;LS.set('ttp_geo',geoCache)}return g}
const ST={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',DC:'District of Columbia'};
async function geocodeOpenMeteo(q){const parts=String(q||'').split(',').map(s=>s.trim()).filter(Boolean);if(!parts.length)return [];
 const name=parts[0],region=parts[1]||'',want=(ST[region.toUpperCase()]||region).toLowerCase();
 const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name,count:8,country:'US',language:'en'}));
 if(!r.ok)return [];const rows=(await r.json()).results||[];
 return rows.filter(x=>String(x.name||'').toLowerCase()===name.toLowerCase()&&(!want||String(x.admin1||'').toLowerCase()===want)).map(x=>({name:[x.name,x.admin1].filter(Boolean).join(', '),lat:+x.latitude,lon:+x.longitude})).filter(x=>x.name&&isFinite(x.lat)&&isFinite(x.lon))}
async function geocode1(q){
 const w=1100-(Date.now()-lastGeo);if(w>0)await new Promise(r=>setTimeout(r,w));lastGeo=Date.now();
 const r=await fetch('https://nominatim.openstreetmap.org/search?'+new URLSearchParams({q,format:'json',limit:5,countrycodes:'us,ca,mx'}),{headers:{'Accept-Language':'en'}});
 if(!r.ok)throw 'Address search failed ('+r.status+')';
 const j=await r.json();if(!Array.isArray(j))throw 'Address search failed';
 return j.map(x=>({name:x.display_name,lat:+x.lat,lon:+x.lon}))}
const pick={},debT={},sugGen={};
function choosePlace(k,x){const name=homeLabel(x)||x.name;$(k).value=name;pick[k]={lat:+x.lat,lon:+x.lon,name,q:name};$(k+'s').innerHTML='';if(k==='s')rememberStart();
 if(String(k).startsWith('via-')){const v=viaStops.find(s=>viaKey(s.id)===k);if(v)v.text=name}scheduleIdeal(400)}
async function resolve(k){const v=$(k).value;if(pick[k]&&pick[k].q==v){$(k+'s').innerHTML='';return pick[k]}
 const g=await geocode(v);if(!g.length)throw 'Address not found: '+v;choosePlace(k,g[0]);showAlt(k,g);return pick[k]}
function showAlt(k,g){const el=$(k+'s'),rest=g.slice(1);el.innerHTML='';if(!rest.length)return;
 const note=document.createElement('div');note.className='muted';note.textContent='Using the first match. Not right? Tap one:';el.append(note);
 rest.forEach(x=>{const d=document.createElement('div');d.className='hit';d.textContent=homeLabel(x)||x.name;d.onclick=()=>{choosePlace(k,x);go()};el.append(d)})}
function showTypeahead(k,g){const el=$(k+'s');el.innerHTML='';
 if(!g.length){el.innerHTML='<div class="hit">No address match.</div>';return}
 g.forEach(x=>{const d=document.createElement('div');d.className='hit';d.textContent=homeLabel(x)||x.name;d.onclick=()=>choosePlace(k,x);el.append(d)})}
['s','d'].forEach(k=>$(k).addEventListener('input',()=>{if(pick[k]&&pick[k].q!==$(k).value)delete pick[k];scheduleIdeal(1600);
 clearTimeout(debT[k]);$(k+'s').innerHTML='';const q=$(k).value.trim();if(q.length<4)return;
 const gen=sugGen[k]=(sugGen[k]||0)+1;
 debT[k]=setTimeout(async()=>{if(sugGen[k]!==gen)return;$(k+'s').innerHTML='<div class="muted">Searching addresses…</div>';
  try{const g=await geocode(q);if(sugGen[k]!==gen||$(k).value.trim()!==q)return;if(pick[k]&&pick[k].q===$(k).value){$(k+'s').innerHTML='';return}showTypeahead(k,g)}
  catch(e){if(sugGen[k]===gen)$(k+'s').innerHTML='<div class="hit">Address search failed.</div>'}},1200)}));// one lookup after typing stops; geocode1 also waits 1s
// Saved places live only on this phone (ttp_places). Home fills Start on a new trip.
const PLKEY='ttp_places';
function loadPlaces(){const p=LS.get(PLKEY,{});let home=p&&p.home&&p.home.name?p.home:null;
 if(home&&isHomePlace(home)&&home.name!==HOME_LABEL){home={...home,name:HOME_LABEL};LS.set(PLKEY,{home,saved:Array.isArray(p&&p.saved)?p.saved:[]})}
 return {home,saved:Array.isArray(p&&p.saved)?p.saved.filter(x=>x&&x.name&&x.label):[]}}
function savePlaces(p){LS.set(PLKEY,{home:p.home||null,saved:p.saved||[]});renderPlaces()}
function placeButtons(k){const p=loadPlaces(),bits=[];
 if(p.home)bits.push(`<button type="button" class="sm place" data-useplace="home" data-for="${esc(k)}">Home</button><button type="button" class="sm ghost x" data-clearplace="home" aria-label="Clear Home">✕</button>`);
 p.saved.forEach(pl=>bits.push(`<button type="button" class="sm place" data-useplace="${esc(pl.id)}" data-for="${esc(k)}">${esc(pl.label)}</button><button type="button" class="sm ghost x" data-clearplace="${esc(pl.id)}" aria-label="Remove ${esc(pl.label)}">✕</button>`));
 bits.push(`<button type="button" class="sm ghost" data-sethome="${esc(k)}">Set as Home</button><button type="button" class="sm ghost" data-saveplace="${esc(k)}">Save place</button>`);
 return bits.join('')}
function renderPlaces(){['s','d'].forEach(k=>{const el=$('places-'+k);if(el)el.innerHTML=placeButtons(k)});renderViaStops()}
let viaStops=[];
function viaKey(id){return 'via-'+id}
function parseDwell(raw){const t=String(raw||'').trim().toLowerCase();if(!t)return 0;
 const hm=t.match(/^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)?(?:\s*(\d+)\s*(m|min|mins|minute|minutes))?$/);
 if(hm)return Math.max(0,+hm[1]+(hm[3]?+hm[3]/60:0));
 const m=t.match(/^(\d+)\s*(m|min|mins|minute|minutes)$/);if(m)return +m[1]/60;
 const n=Number(t);return isFinite(n)&&n>=0?n:0}
function dwellParts(v){const h=Math.floor(+v.dwell||0),m=Math.round(((+v.dwell||0)-h)*60);return {h:v.dwellH!=null?v.dwellH:String(h||''),m:v.dwellM!=null?v.dwellM:String(m||'')}}
function dwellTextFromParts(h,m){h=Math.max(0,parseInt(h,10)||0);m=Math.max(0,parseInt(m,10)||0);if(!h&&!m)return '';return (h?h+' hours':'')+(h&&m?' ':'')+(m?m+' min':'')}
function renderViaStops(){const el=$('vias');if(!el)return;syncViaFromDom();
 el.innerHTML=viaStops.map((v,i)=>{const p=dwellParts(v);const home=isHomePlace({name:v.text,lat:pick[viaKey(v.id)]&&pick[viaKey(v.id)].lat,lon:pick[viaKey(v.id)]&&pick[viaKey(v.id)].lon});
  if(v.chargeAuto!==false)v.chargeHere=!!home;else if(v.chargeHere==null)v.chargeHere=!!home;if(v.chargeTo==null)v.chargeTo=+$('to').value||80;
  return `<div class="via" data-via="${esc(v.id)}"><label for="${viaKey(v.id)}">Stop ${i+1}${v.label?' · '+esc(v.label):''}</label>
 <input id="${viaKey(v.id)}" value="${esc(v.text||'')}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" placeholder="City or full street address">
 <div class="places" id="places-${viaKey(v.id)}">${placeButtons(viaKey(v.id))}</div><div class="sug" id="${viaKey(v.id)}s"></div>
 <label>Time spent at this stop</label>
 <div class="dwellrow"><input id="dwellh-${esc(v.id)}" data-dwellh="${esc(v.id)}" type="text" inputmode="numeric" pattern="[0-9]*" enterkeyhint="next" autocomplete="off" value="${esc(p.h)}" aria-label="Hours at this stop"><span>hours</span>
 <input id="dwellm-${esc(v.id)}" data-dwellm="${esc(v.id)}" type="text" inputmode="numeric" pattern="[0-9]*" enterkeyhint="done" autocomplete="off" value="${esc(p.m)}" aria-label="Minutes at this stop"><span>min</span></div>
 <label class="chk"><input type="checkbox" data-chargehere="${esc(v.id)}" ${v.chargeHere?'checked':''}> Charge here to</label>
 <input data-chargeto="${esc(v.id)}" type="text" inputmode="numeric" pattern="[0-9]*" value="${esc(String(v.chargeTo))}" aria-label="Charge here to percent"><span>%</span>
 <div class="viaacts"><button type="button" class="sm ghost" data-viaup="${esc(v.id)}" ${i===0?'disabled':''}>Up</button>
 <button type="button" class="sm ghost" data-viadown="${esc(v.id)}" ${i===viaStops.length-1?'disabled':''}>Down</button>
 <button type="button" class="sm del" data-viadel="${esc(v.id)}">Remove</button></div></div>`}).join('')}
function addVia(prefill){if(viaStops.length>=8){showMsg('You can add up to 8 stops.',true);return}
 viaStops.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,5),text:prefill||'',dwellText:'',dwell:0,chargeAuto:true});renderViaStops();scheduleIdeal(400)}
function syncViaFromDom(){viaStops.forEach(v=>{const inp=$(viaKey(v.id)),hh=$('dwellh-'+v.id),mm=$('dwellm-'+v.id),ch=document.querySelector('[data-chargehere="'+v.id+'"]'),ct=document.querySelector('[data-chargeto="'+v.id+'"]');
 if(inp)v.text=inp.value;if(hh||mm){v.dwellH=hh?hh.value:'';v.dwellM=mm?mm.value:'';v.dwellText=dwellTextFromParts(v.dwellH,v.dwellM);v.dwell=parseDwell(v.dwellText)}
 if(ch)v.chargeHere=!!ch.checked;if(ct&&ct.value!=='')v.chargeTo=Math.max(0,Math.min(100,+ct.value||0))})}
async function resolveVia(v){syncViaFromDom();const key=viaKey(v.id),typed=(v.text||'').trim();if(!typed)throw 'Enter an address for each stop, or remove the empty stop.';
 if(pick[key]&&pick[key].q===typed&&isFinite(+pick[key].lat)&&pick[key].query===typed)return pick[key];
 delete pick[key];
 const g=await geocode(typed);if(!g.length)throw 'Address not found: '+typed+'. Check the street and city, then try again.';
 choosePlace(key,g[0]);pick[key].query=$(key).value;pick[key].q=$(key).value;return pick[key]}
async function resolveVias(){syncViaFromDom();const out=[];for(const v of viaStops){const loc=await resolveVia(v);if(v.chargeAuto!==false&&(isHomePlace(loc)||isHomePlace(v.text)))v.chargeHere=true;out.push({id:v.id,name:loc.name,lat:+loc.lat,lon:+loc.lon,dwell:+v.dwell||0,text:v.text,chargeHere:!!v.chargeHere,chargeTo:+v.chargeTo||80})}return out}
function bindViaInputs(){const box=$('vias');if(!box||box._bound)return;box._bound=true;
 box.addEventListener('input',e=>{const inp=e.target;if(inp.dataset.dwellh||inp.dataset.dwellm||inp.dataset.chargeto){syncViaFromDom();scheduleIdeal(800);return}
  if(inp.dataset.chargehere||inp.type==='checkbox')return;
  const via=inp.closest('.via');if(!via||inp.tagName!=='INPUT'||!String(inp.id||'').startsWith('via-'))return;const id=via.dataset.via,key=viaKey(id),v=viaStops.find(x=>x.id===id);if(!v)return;
  v.text=inp.value;if(v.chargeAuto!==false){const home=isHomePlace(v.text);v.chargeHere=home;const box=via.querySelector('[data-chargehere]');if(box)box.checked=home}
  if(pick[key]&&pick[key].q!==inp.value)delete pick[key];scheduleIdeal(1600);
  clearTimeout(debT[key]);$(key+'s').innerHTML='';const q=inp.value.trim();if(q.length<4)return;const gen=sugGen[key]=(sugGen[key]||0)+1;
  debT[key]=setTimeout(async()=>{if(sugGen[key]!==gen||!$(key+'s'))return;$(key+'s').innerHTML='<div class="muted">Searching addresses…</div>';
   try{const g=await geocode(q);if(sugGen[key]!==gen||!$(key+'s')||inp.value.trim()!==q)return;showTypeahead(key,g)}catch{if(sugGen[key]===gen&&$(key+'s'))$(key+'s').innerHTML='<div class="hit">Address search failed.</div>'}},1200)});
 box.addEventListener('change',e=>{if(e.target.dataset&&e.target.dataset.chargehere){const v=viaStops.find(x=>x.id===e.target.dataset.chargehere);if(v)v.chargeAuto=false;syncViaFromDom();scheduleIdeal(400)}});
 box.addEventListener('click',e=>{const up=e.target.closest('[data-viaup]'),dn=e.target.closest('[data-viadown]'),rm=e.target.closest('[data-viadel]');
  if(!up&&!dn&&!rm)return;syncViaFromDom();
  if(rm){viaStops=viaStops.filter(v=>v.id!==rm.dataset.viadel);renderViaStops();scheduleIdeal(400);return}
  const id=(up||dn).dataset.viaup||(up||dn).dataset.viadown,i=viaStops.findIndex(v=>v.id===id);if(i<0)return;
  const j=up?i-1:i+1;if(j<0||j>=viaStops.length)return;[viaStops[i],viaStops[j]]=[viaStops[j],viaStops[i]];renderViaStops();scheduleIdeal(400)})}
if($('addvia'))$('addvia').onclick=()=>addVia();
bindViaInputs();
if($('round'))$('round').onchange=()=>{if(!$('round').checked){scheduleIdeal(400);return}
 const h=loadPlaces().home;if(!h){$('round').checked=false;showMsg('Set Home first, then turn on Round trip.',true);return}
 applyPlace('d',h);scheduleIdeal(400)};
$('s').addEventListener('input',rememberStart);
$('d').addEventListener('input',()=>{if($('round')&&$('round').checked){const h=loadPlaces().home;if(!h||$('d').value!==h.name)$('round').checked=false}});
function applyPlace(k,pl){if(!pl)return;choosePlace(k,{name:pl.name,lat:+pl.lat,lon:+pl.lon})}
function freshStart(){const h=loadPlaces().home;if(!h||!$('s')||$('s').value.trim())return;applyPlace('s',h)}
function rememberStart(){try{sessionStorage.setItem('ttp_start',$('s').value)}catch(e){}}
function restoreStart(){try{const v=sessionStorage.getItem('ttp_start');if(v&&v.trim())$('s').value=v}catch(e){}}
async function placeFromField(k){const v=$(k).value.trim();if(!v)throw 'Type an address first.';
 if(pick[k]&&pick[k].q===$(k).value)return pick[k];const g=await geocode(v);if(!g.length)throw 'Address not found: '+v;choosePlace(k,g[0]);return pick[k]}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-useplace],[data-clearplace],[data-sethome],[data-saveplace]');if(!b)return;
 const k=b.dataset.for,p=loadPlaces();
  if(b.dataset.useplace){const pl=b.dataset.useplace==='home'?p.home:p.saved.find(x=>x.id===b.dataset.useplace);applyPlace(b.dataset.for,pl);
  if(String(b.dataset.for||'').startsWith('via-')){const v=viaStops.find(x=>viaKey(x.id)===b.dataset.for);if(v&&pl){v.text=pl.name;if(b.dataset.useplace!=='home')v.label=pl.label||v.label;renderViaStops()}}return}
 if(b.dataset.clearplace){const id=b.dataset.clearplace;
  if(id==='home'){if(!confirm('Clear the saved Home address?'))return;p.home=null;savePlaces(p);showMsg('Home cleared on this phone.',false);return}
  const pl=p.saved.find(x=>x.id===id);if(!pl||!confirm(`Remove saved place "${pl.label}"?`))return;p.saved=p.saved.filter(x=>x.id!==id);savePlaces(p);return}
 if(b.dataset.sethome){try{const loc=await placeFromField(b.dataset.sethome);const name=isHomePlace(loc)||isHomePlace($(b.dataset.sethome).value)?HOME_LABEL:loc.name;p.home={name,lat:+loc.lat,lon:+loc.lon};savePlaces(p);if(name===HOME_LABEL)choosePlace(b.dataset.sethome,{name,lat:loc.lat,lon:loc.lon});showMsg('Home saved on this phone.',false)}catch(err){showMsg(String(err),true)}return}
 if(b.dataset.saveplace){const label=(prompt('Name this place (for example Work or Orem)','')||'').trim();if(!label)return;
  if(/^home$/i.test(label)){showMsg('Use Set as Home for your home address.',true);return}
  if(p.saved.length>=6&&!p.saved.some(x=>x.label.toLowerCase()===label.toLowerCase())){showMsg('You can save up to 6 places besides Home.',true);return}
  try{const loc=await placeFromField(b.dataset.saveplace);const row={id:p.saved.find(x=>x.label.toLowerCase()===label.toLowerCase())?.id||Date.now().toString(36),label:label.slice(0,24),name:loc.name,lat:+loc.lat,lon:+loc.lon};
   p.saved=p.saved.filter(x=>x.label.toLowerCase()!==label.toLowerCase());p.saved.push(row);savePlaces(p);showMsg(label+' saved on this phone.',false)}catch(err){showMsg(String(err),true)}}});
// ---- last-stop picker (local Supercharger search; known off-peak price first)
let pinSel=null,firstSel=null,midPins=[],avoidIds=[],lastHits=[],firstHits=[],stopOverrides={};
function locksFromOverrides(){return Object.entries(stopOverrides).map(([id,s])=>{if(!s)return null;if(s.mode==='leave'&&s.clock!=null)return {id:sid(id),leaveClock:+s.clock};if(s.pct!=null&&isFinite(+s.pct))return {id:sid(id),target:+s.pct};return null}).filter(Boolean)}
function tagOverrides(stops){if(!stops)return;for(const s of stops){const o=stopOverrides[String(s.id)];if(!o)continue;s.override=true;if(o.mode==='pct')s.override_pct=o.pct;if(o.mode==='leave')s.leave_clock=o.clock}}
function cheapRate(id){const p=loadPrices()[id]||builtinPrice(id);if(!p||!Array.isArray(p.hourly))return null;const k=p.hourly.filter(x=>x!=null&&isFinite(+x));return k.length?Math.min(...k):null}
const DROPW=new Set(['united','states','usa']);
const ABBR={w:'west',west:'west',e:'east',east:'east',n:'north',north:'north',s:'south',south:'south',ne:'northeast',nw:'northwest',se:'southeast',sw:'southwest',pkwy:'parkway',parkway:'parkway',st:'street',street:'street',dr:'drive',drive:'drive',rd:'road',road:'road',blvd:'boulevard',boulevard:'boulevard',ave:'avenue',avenue:'avenue',hwy:'highway',highway:'highway'};
function wordsOf(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(/\s+/).filter(w=>w&&!DROPW.has(w)).map(w=>ABBR[w]||w)}
let SITEIX=[];
function indexSites(){SITEIX=SITES.map(s=>{const [id,name,lat,lng,,,street='',city='',state='',zip='']=s;
 return {id,name,lat,lon:+lng,street:street||'',city:city||'',state:state||'',zip:zip==null?'':String(zip),toks:new Set(wordsOf([name,street,city,state,zip].filter(Boolean).join(' ')))}})}
function packHit(s,extra){return {id:s.id,name:s.name,lat:s.lat,lon:s.lon,street:s.street,city:s.city,state:s.state,zip:s.zip,rate:cheapRate(s.id),used:histFor(s.id).length,...extra}}
function searchStations(q){const query=String(q||'').trim();if(query.length<2||!SITEIX.length)return [];
 const words=wordsOf(query),idq=query.replace(/\s+/g,''),out=[];
 for(const s of SITEIX){if(!(String(s.id)===idq||(words.length&&words.every(w=>s.toks.has(w)))))continue;out.push(packHit(s))}
 if(allNetworks&&routePack){for(const st of routePack.stations||[]){if(st.tesla)continue;const hay=wordsOf([st.name,st.street,st.city,st.state,st.networkName,st.network].filter(Boolean).join(' '));
   if(!(String(st.id)===idq||(words.length&&words.every(w=>hay.includes(w)))))continue;
   const info=st.priceInfo||Chargers.resolvePrice(st,st.saved,st.builtin);
   out.push({id:sid(st.id),name:st.name,lat:st.lat,lon:st.lon,street:st.street,city:st.city,state:st.state,zip:st.zip,rate:info&&info.rate,used:0,tesla:false,network:st.networkName||st.network})}}
 out.sort((a,b)=>(a.rate==null)-(b.rate==null)||((a.rate??0)-(b.rate??0))||a.name.localeCompare(b.name,'en',{sensitivity:'base'}));
 return out.slice(0,12)}
function nearbyStations(lat,lon){const out=[];
 for(const s of SITEIX){const d=hav([lat,lon],[s.lat,s.lon]);if(d>5)continue;out.push(packHit(s,{dist:d}))}
 out.sort((a,b)=>a.dist-b.dist||a.name.localeCompare(b.name,'en',{sensitivity:'base'}));return out.slice(0,12)}
function addrLine(h){const city=[h.city,h.state].filter(Boolean).join(', '),tail=[city,h.zip].filter(Boolean).join(' '),line=[h.street,tail].filter(Boolean).join(', ');
 if(!line||line.toLowerCase()===String(h.name||'').toLowerCase())return '';return line}
function hitHtml(h,cheap,n,attr){const price=h.rate==null?'Price unknown':`<span class="cheap">Off-peak $${h.rate.toFixed(2)}/kWh</span>${cheap&&h.id===cheap.id&&n>1?' · cheapest known':''}`;
 const addr=addrLine(h),dist=h.dist!=null?` · ${h.dist<0.1?'nearby':h.dist.toFixed(1)+' mi'}`:'';
 return `<div class="hit" data-sid="${h.id}"${attr||''}>${esc(h.name)}${addr?`<small>${esc(addr)}</small>`:''}<small>${price}${h.used?' · charged here before':''}${dist}</small></div>`}
function lookupStations(key,q,done){const query=String(q||'').trim();const gen=sugGen[key]=(sugGen[key]||0)+1;clearTimeout(sugGen[key+'t']);
 if(query.length<2){done([],{});return}
 const hits=searchStations(query);if(hits.length){done(hits,{priced:true});return}
 done([],{looking:true});
 sugGen[key+'t']=setTimeout(async()=>{if(sugGen[key]!==gen)return;let near=[];
  try{const g=await geocode(query);if(sugGen[key]!==gen)return;if(g&&g[0])near=nearbyStations(g[0].lat,g[0].lon)}catch{}
  if(sugGen[key]!==gen)return;done(near,{})},700)}
function paintHits(el,hits,meta,attr){if(meta.looking){el.innerHTML='<div class="hit">Looking up that address…</div>';return}
 if(!hits.length){el.innerHTML='<div class="hit">No Supercharger matches. Try a city name.</div>';return}
 const cheap=meta.priced?hits.find(h=>h.rate!=null):null;el.innerHTML=hits.map(h=>hitHtml(h,cheap,hits.length,attr)).join('')}
function renderLastSug(q){const el=$('lasts'),query=String(q||'').trim();
 if(query.length<2){lastHits=[];el.innerHTML='';return}
 lookupStations('last',query,(hits,meta)=>{lastHits=hits;paintHits(el,hits,meta)})}
function selectPin(p){if(!p||p.id==null||!p.name){clearPin();return}
 pinSel={id:sid(p.id),name:p.name,lat:+p.lat,lon:+p.lon};$('last').value=p.name;$('lasts').innerHTML='';
 const rate=p.rate!=null?+p.rate:cheapRate(pinSel.id);$('lastchip').hidden=false;
 $('lastchip').innerHTML=`<span><b>${esc(p.name)}</b>${rate!=null?` · off-peak $${(+rate).toFixed(2)}/kWh`:''}</span><button type="button" class="sm ghost" id="lastclr">Clear</button>`;scheduleIdeal()}
function clearPin(){pinSel=null;$('last').value='';$('lasts').innerHTML='';$('lastchip').hidden=true;$('lastchip').innerHTML='';scheduleIdeal()}
function renderFirstSug(q){const el=$('firsts'),query=String(q||'').trim();
 if(query.length<2){firstHits=[];el.innerHTML='';return}
 lookupStations('first',query,(hits,meta)=>{firstHits=hits;paintHits(el,hits,meta)})}
function selectFirst(p){if(!p||p.id==null||!p.name){clearFirst();return}
 firstSel={id:sid(p.id),name:p.name,lat:+p.lat,lon:+p.lon};$('first').value=p.name;$('firsts').innerHTML='';
 const rate=p.rate!=null?+p.rate:cheapRate(firstSel.id);$('firstchip').hidden=false;
 $('firstchip').innerHTML=`<span><b>${esc(p.name)}</b>${rate!=null?` · off-peak $${(+rate).toFixed(2)}/kWh`:''}</span><button type="button" class="sm ghost" id="firstclr">Clear</button>`;scheduleIdeal()}
function clearFirst(){firstSel=null;$('first').value='';$('firsts').innerHTML='';$('firstchip').hidden=true;$('firstchip').innerHTML='';scheduleIdeal()}
$('first').addEventListener('input',()=>{if(firstSel&&$('first').value!==firstSel.name){firstSel=null;$('firstchip').hidden=true;$('firstchip').innerHTML=''}renderFirstSug($('first').value)});
$('first').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(firstHits[0])selectFirst(firstHits[0])}});
$('firsts').addEventListener('click',e=>{const row=e.target.closest('[data-sid]');if(!row)return;const h=firstHits.find(x=>x.id==row.dataset.sid);if(h){selectFirst(h);$('first').blur()}});
$('firstchip').addEventListener('click',e=>{if(e.target.closest('#firstclr'))clearFirst()});
$('last').addEventListener('input',()=>{if(pinSel&&$('last').value!==pinSel.name){pinSel=null;$('lastchip').hidden=true;$('lastchip').innerHTML=''}renderLastSug($('last').value)});
$('last').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(lastHits[0])selectPin(lastHits[0])}});
$('lasts').addEventListener('click',e=>{const row=e.target.closest('[data-sid]');if(!row)return;const h=lastHits.find(x=>x.id==row.dataset.sid);if(h){selectPin(h);$('last').blur()}});
$('lastchip').addEventListener('click',e=>{if(e.target.closest('#lastclr'))clearPin()});
// ---- planning logic (ported 1:1 from v1 server.py)
function hav(a,b){const R=Math.PI/180,la1=a[0]*R,la2=b[0]*R,h=Math.sin((la2-la1)/2)**2+Math.cos(la1)*Math.cos(la2)*Math.sin((b[1]-a[1])*R/2)**2;return 2*3958.8*Math.asin(Math.sqrt(h))}
async function osrmRoute(stops){const res=await fetch(`https://router.project-osrm.org/route/v1/driving/${stops.map(p=>p.lon+','+p.lat).join(';')}?overview=full&geometries=geojson`);
 if(!res.ok)throw 'Routing failed ('+res.status+')';const rt=(await res.json()).routes[0];if(!rt)throw 'No route found';
 const coords=rt.geometry.coordinates.map(c=>[c[1],c[0]]),total=rt.distance/1609.34,speed=total/(rt.duration/3600)*Planner.SPEED_F;
 return {coords,total,speed,duration:rt.duration,legs:(rt.legs||[]).map(l=>l.distance/1609.34)}}
function traceRoute(coords){const pts=[],cum=[];let d=0;coords.forEach((c,i)=>{if(i)d+=hav(coords[i-1],c);if(!pts.length||d-cum[cum.length-1]>=.5||i==coords.length-1){pts.push(c);cum.push(d)}});return {pts,cum}}
function snapRoute(pts,cum,lat,lon,after){const k=Math.cos(lat*Math.PI/180);let bi=-1,bd=1e18,pass=-1,passD=1e18,seen=false;
 for(let i=0;i<pts.length;i++){const q=pts[i];if(after!=null&&cum[i]+0.4<after)continue;const d=hav(q,[lat,lon]),v=(q[0]-lat)**2+((q[1]-lon)*k)**2;if(v<bd){bd=v;bi=i}
  if(after==null)continue;if(d<1.2){seen=true;if(d<passD){passD=d;pass=i}}else if(seen)break}
 if(after!=null&&pass>=0)bi=pass;
 if(bi<0)for(let i=0;i<pts.length;i++){const q=pts[i],v=(q[0]-lat)**2+((q[1]-lon)*k)**2;if(v<bd){bd=v;bi=i}}
 return {i:bi,off:hav(pts[bi],[lat,lon]),cum:cum[bi]}}
function snapVias(pts,cum,vias){let after=0;return (vias||[]).map(v=>{const pr=snapRoute(pts,cum,v.lat,v.lon,after),mile=+(pr.cum+pr.off).toFixed(1);after=Math.max(after+0.5,mile);
 return {name:v.name,lat:v.lat,lon:v.lon,dwell:+v.dwell||0,chargeHere:!!v.chargeHere,chargeTo:v.chargeTo!=null?+v.chargeTo:null,mile,off:+pr.off.toFixed(1)}})}
function sameStop(a,b){if(!a||!b)return false;if(isHomePlace(a)&&isHomePlace(b))return true;return isFinite(+a.lat)&&isFinite(+b.lat)&&hav([+a.lat,+a.lon],[+b.lat,+b.lon])<0.15}
function dropTrailingDest(vias,dest){const out=(vias||[]).slice();while(out.length&&sameStop(out[out.length-1],dest))out.pop();return out}
function dropLeadingStart(vias,start){const out=(vias||[]).slice();while(out.length&&sameStop(out[0],start))out.shift();return out}
function driveLegs(legs){return (legs||[]).filter(l=>l&&+l.miles>=0.05&&!sameStop({name:l.from},{name:l.to}))}
function markVias(pts,cum,vias,hopMiles){const snapped=snapVias(pts,cum,vias);
 if(hopMiles&&hopMiles.length===(vias||[]).length+1){let acc=0;return snapped.map((v,i)=>{acc+=hopMiles[i];return {...v,mile:+acc.toFixed(1)}})}
 let prev=0;return snapped.map(v=>{let mile=+v.mile;if(!(mile>prev+0.2))mile=prev+0.3;prev=mile;return {...v,mile:+mile.toFixed(1)}})}
function routeViaPins(start,vias,pins,dest){const seq=[];let pi=0;const ordered=(pins||[]).slice().sort((a,b)=>a.along-b.along);
 for(const via of vias){while(pi<ordered.length&&ordered[pi].along<=via.mile+0.2)seq.push(ordered[pi++]);seq.push(via)}
 while(pi<ordered.length)seq.push(ordered[pi++]);return [start,...seq,dest]}
function shortPlace(n){if(isHomePlace(n)||isHomePlace({name:n}))return HOME_LABEL;const parts=String(n||'Stop').split(',').map(s=>s.trim()).filter(Boolean);if(parts.length>1&&/^\d/.test(parts[0]))return parts[1];return parts[0]||'Stop'}
function clampSoc(n){return Math.max(0,Math.min(100,n))}
function buildLegs(ctx,R){const marks=[{name:ctx.start&&ctx.start.name||'Start',mile:0,dwell:0}].concat(ctx.vias||[]).concat([{name:ctx.dest&&ctx.dest.name||'Destination',mile:ctx.total,dwell:0}]);
 const legs=[];let soc=clampSoc(ctx.batt),t=ctx.dep,prev=0,si=0;const stops=R.stops||[];
 for(let i=1;i<marks.length;i++){const end=marks[i],charges=[];
  while(si<stops.length&&stops[si].mile<=end.mile+0.4){const c=stops[si++];
   soc=clampSoc(c.arrive_soc!=null?c.arrive_soc:c.arrive_pct);charges.push(c);soc=clampSoc(c.target_pct);t=(c.leave_abs!=null?c.leave_abs:c.eta_abs+c.charge_h);prev=c.mile}
  const dist=Math.max(0,end.mile-prev),drive=dist/(ctx.speed||60);
  const dwellMid=Planner.dwellBetween({vias:ctx.vias},prev,end.mile);
  t=t+dwellMid+drive;soc=clampSoc(soc-dist/ctx.rng*100);prev=Math.max(prev,end.mile);
  const arrive=Math.round(soc);let depart=arrive;
  if(end.chargeHere&&end.chargeTo!=null){soc=clampSoc(Math.max(soc,+end.chargeTo||0));depart=Math.round(soc)}
  legs.push({from:marks[i-1].name,to:end.name,miles:+Math.max(0,end.mile-marks[i-1].mile).toFixed(1),drive_h:+(Math.max(0,end.mile-marks[i-1].mile)/(ctx.speed||60)).toFixed(2),arrive_time:t,arrive_pct:arrive,depart_pct:depart,dwell:+end.dwell||0,charges,chargeHere:!!end.chargeHere,stop:i<marks.length-1});
  t+=+end.dwell||0}
 return driveLegs(legs)}
function legPlace(n){if(isHomePlace(n)||isHomePlace({name:n}))return 'Home (Valencia)';if(/sunnyhill|westlake village/i.test(String(n||'')))return "Sue & Berry's";return shortPlace(n)}
function legsHtml(legs,start){legs=driveLegs(legs);if(!legs.length)return '';
 const startName=start?legPlace(start.name):'';
 const startWhen=start&&start.when?start.when:'';
 const startPct=start?Math.round(start.batt):'';
 const startRow=start?`<div class="startline">Start: ${esc(startName)}, depart ${esc(startWhen)}, leave ${startPct}%</div>`:'';
 const timeline=`<div class="muted">Trip order</div><div class="timeline">${legs.map((l,i)=>`<div>Leg ${i+1}: ${esc(legPlace(l.from))} → ${esc(legPlace(l.to))} · ${l.miles} mi · ~${l.drive_h} h · arrive ${ft(l.arrive_time)} at ~${l.arrive_pct}% · leave ~${l.depart_pct}%</div>`).join('')}</div>`;
 return `<div class="card"><b>Legs</b>${startRow}${timeline}${legs.map((l,i)=>`<div class="leg"><b>Leg ${i+1}: ${esc(legPlace(l.from))} → ${esc(legPlace(l.to))}</b><br>${l.miles} mi · ~${l.drive_h} h driving<br>Arrive ${ft(l.arrive_time)} at ~${l.arrive_pct}%<br>Leave at ~${l.depart_pct}%${l.chargeHere&&l.depart_pct>l.arrive_pct?' after charging here':''}${l.dwell?`<br>Stay ${+l.dwell} h, then continue`:''}${l.charges.length?l.charges.map(c=>`<div class="muted">Charge at ${esc(c.name)} · arrive ${ft(c.eta_abs!=null?c.eta_abs:c.eta)} · $${(+c.cost).toFixed(2)}</div>`).join(''):'<div class="muted">No charging stop needed on this leg.</div>'}</div>`).join('')}</div>`}
async function plan(p){const a=p.start,b=p.dest,rng=+p.range,batt=+p.battery,kpm=+p.kwh_per_mile||.3,buf=+p.buffer,chg=+p.charge_to,max=+p.max_charge||90;
 const bad=[];const num=(v,lo,hi,nm)=>{if(!isFinite(v)||v<lo||v>hi)bad.push(`${nm} must be ${lo}–${hi}`)};
 num(rng,50,600,'Range at 100%');num(batt,1,100,'Battery now %');num(kpm,0.1,1,'kWh / mile');num(buf,0,50,'Min. battery at each stop %');num(chg,20,100,'Charge to %');
 num(max,50,100,'Max charge at stops %');if(p.finish)num(+p.finish_to,10,100,'Charge there to %');if(bad.length)return {error:bad.join('. ')+'.',sites:[]};
 if(buf>=chg)return {error:`Min. battery at each stop (${buf}%) is too high — it must be below Charge to (${chg}%). Try 10–20%. To charge at your destination, use the Finish at a Supercharger option.`,sites:[]};
 if(buf>=batt)return {error:`Min. battery at each stop (${buf}%) is at or above your current battery (${batt}%). Try 10–20%. To charge at your destination, use the Finish at a Supercharger option.`,sites:[]};
 const parsed=parseDepart(p.depart_hour);if(!parsed)return {error:'Start date and time not understood. Pick a date and time, or leave it blank for now.',sites:[]};
 const dep=parsed.hour;tripStart=parsed.date;
 const vias=dropLeadingStart(dropTrailingDest((p.vias||[]).filter(v=>v&&v.lat!=null&&v.lon!=null),b),a);
 const direct=await osrmRoute([a,...vias,b]);
 const wants=[];
 const addWant=(p0,role)=>{if(!p0||p0.id==null)return;const raw=SITES.find(s=>sameId(s[0],p0.id));
  if(raw){wants.push({id:raw[0],name:raw[1],lat:raw[2],lon:raw[3],stalls:raw[4],kw:raw[5],street:raw[6]||'',city:raw[7]||'',state:raw[8]||'',zip:raw[9]==null?'':String(raw[9]),role});return}
  const st=lookupExtra(p0.id)||p0;if(st&&st.lat!=null&&st.lon!=null&&st.name){wants.push({id:sid(st.id),name:st.name,lat:+st.lat,lon:+st.lon,stalls:st.stalls,kw:st.kw,street:st.street||st.address||'',city:st.city||'',state:st.state||'',zip:st.zip||'',role,nontesla:!st.tesla});return}
  return {missing:p0}};
 const missF=p.first&&addWant(p.first,'first'),missL=p.pin&&addWant(p.pin,'last');
 if(missF&&missF.missing)return {error:`That charging stop (#${missF.missing.id}) isn't in the station list anymore. Search again, or clear First stop.`,sites:[]};
 if(missL&&missL.missing)return {error:`That charging stop (#${missL.missing.id}) isn't in the station list anymore. Search again, or clear Last stop.`,sites:[]};
 for(const m of p.mids||[]){const r0=addWant(m,'mid');if(r0&&r0.missing)return {error:`Pinned stop #${r0.missing.id} isn't in the station list anymore. Remove it and plan again.`,sites:[]}}
 let route=direct,ordered=[];
 if(wants.length){const tr=traceRoute(direct.coords);
  const placed=wants.map(w=>{const pr=snapRoute(tr.pts,tr.cum,w.lat,w.lon);return {...w,off:pr.off,along:pr.cum}});
  for(const w of placed){if(w.off>35){const which=w.role==='first'?'first stop':w.role==='last'?'last stop':'pinned stop';
   return {route:direct.coords,sites:[],total_miles:+direct.total.toFixed(1),error:`${w.name} is about ${Math.round(w.off)} miles off this route, so it was not used as the ${which}. Choose a Supercharger along the way, or clear it.`}}}
  const first=placed.find(w=>w.role==='first'),last=placed.find(w=>w.role==='last'),mids=placed.filter(w=>w.role==='mid');
  if(first&&last&&first.along>last.along+5)return {route:direct.coords,sites:[],error:`${first.name} is farther along this route than ${last.name}, so it can't be the first charging stop. Swap them, or clear one.`};
  for(const m of mids){if(first&&m.along<first.along-5)return {route:direct.coords,sites:[],error:`${m.name} is before your first stop (${first.name}) on this route, so it was not added.`};
   if(last&&m.along>last.along+5)return {route:direct.coords,sites:[],error:`${m.name} is past your last stop (${last.name}) on this route, so it was not added.`}}
  if(first&&last&&first.id==last.id)ordered=[{...first,role:'both'}];
  else{if(first)ordered.push(first);
   ordered=ordered.concat(mids.filter(m=>(!first||m.along>=first.along-1)&&(!last||m.along<=last.along+1)).sort((x,y)=>x.along-y.along));
   if(last&&(!ordered.length||ordered[ordered.length-1].id!=last.id))ordered.push(last)}
  const seen=new Set();ordered=ordered.filter(w=>seen.has(w.id)?false:(seen.add(w.id),true));
  let via;try{const tr0=traceRoute(direct.coords),marks=markVias(tr0.pts,tr0.cum,vias,direct.legs).map(v=>({...v,along:v.mile,via:true}));
   const pins=ordered.map(w=>({...w,via:false}));
   via=await osrmRoute(routeViaPins(a,marks,pins,b))}catch(e){return {route:direct.coords,sites:[],error:`Couldn't route through ${ordered.map(w=>w.name.split(',')[0]).join(', ')} (${e}). Clear a pinned stop and try again.`}}
  const extra=via.total-direct.total,allow=70+Math.max(0,ordered.length-1)*25;
  if(extra>allow)return {route:direct.coords,sites:[],total_miles:+direct.total.toFixed(1),error:`Going through ${ordered.map(w=>w.name.split(',')[0]).join(', ')} adds about ${Math.round(extra)} miles versus the direct route, so ${ordered.length>1?'those stops were':'it was'} not used.`};
  route=via}
 const coords=route.coords,total=route.total,speed=route.speed,r={duration:route.duration},{pts,cum}=traceRoute(coords);
 let mnLa=1e9,mxLa=-1e9,mnLo=1e9,mxLo=-1e9;pts.forEach(([x,y])=>{mnLa=Math.min(mnLa,x);mxLa=Math.max(mxLa,x);mnLo=Math.min(mnLo,y);mxLo=Math.max(mxLo,y)});
 const prices=loadPrices(),near=[];
 for(const [id,name,lat,lng,stalls,kw,street='',city='',state='',zip=''] of SITES){if(!(mnLa-.1<lat&&lat<mxLa+.1&&mnLo-.1<lng&&lng<mxLo+.1))continue;
  const k=Math.cos(lat*Math.PI/180);let bi=0,bd=1e18;pts.forEach((q,i)=>{const v=(q[0]-lat)**2+((q[1]-lng)*k)**2;if(v<bd){bd=v;bi=i}});
  const off=hav(pts[bi],[lat,lng]);if(off<=5)near.push({id,name,lat,lon:lng,stalls,kw,street:street||'',city:city||'',state:state||'',zip:zip==null?'':String(zip),mile:+(cum[bi]+off).toFixed(1),off:+off.toFixed(1),price:prices[id]||builtinPrice(id),open:openHrs(id),guess:guessHrs(id),used:histFor(id).length})}
 near.sort((x,y)=>x.mile-y.mile);
 if(p.allNetworks){showMsg('Searching non-Tesla DC fast chargers…',false);try{await ensureRouteChargers(coords,near)}catch(e){}
  mergeNetworkSites(near,pts,cum,prices)}
 let finish=null;if(p.finish){const cand=[];
  for(const [id,name,lat,lng,stalls,kw,street='',city='',state='',zip=''] of SITES){const dd=hav([b.lat,b.lon],[lat,lng]);if(dd>10)continue;
   const pr=prices[id]||builtinPrice(id),k=pr?pr.hourly.filter(x=>x!=null):[];cand.push({id,name,lat,lon:lng,stalls,kw,street:street||'',city:city||'',state:state||'',zip:zip==null?'':String(zip),dd,price:pr,open:openHrs(id),guess:guessHrs(id),used:histFor(id).length,min:k.length?Math.min(...k):null})}
  if(!cand.length)return {route:coords,sites:near,error:'No Supercharger found within 10 miles of your destination. Turn off "Finish at a Supercharger".'};
  cand.sort((x,y)=>(!!y.used-!!x.used)||((x.min==null)-(y.min==null))||((x.min??0)-(y.min??0))||x.dd-y.dd);
  const f=cand[0],kk=Math.cos(f.lat*Math.PI/180);let bi=0,bd=1e18;pts.forEach((q,i)=>{const v=(q[0]-f.lat)**2+((q[1]-f.lon)*kk)**2;if(v<bd){bd=v;bi=i}});
  const off=hav(pts[bi],[f.lat,f.lon]);const {dd,min,...site}=f;site.mile=+(cum[bi]+off).toFixed(1);site.off=+off.toFixed(1);
  finish={site,to:+p.finish_to,toDest:dd*1.3}}
 const placePin=w=>{const pr=snapRoute(pts,cum,w.lat,w.lon),mile=+(pr.cum+pr.off).toFixed(1),off=+pr.off.toFixed(1);
  const extra=lookupExtra(w.id)||{};
  const ps={id:w.id,name:w.name,lat:w.lat,lon:w.lon,stalls:w.stalls,kw:w.kw,street:w.street||'',city:w.city||'',state:w.state||'',zip:w.zip||'',mile,off,price:priceForId(w.id,w),open:openHrs(w.id),guess:guessHrs(w.id),used:histFor(w.id).length,tesla:!w.nontesla,network:w.nontesla?(extra.networkName||extra.network):'Tesla',ccsAdapter:!!extra.ccsAdapter,priceInfo:extra.priceInfo||null,perMin:extra.parsed&&extra.parsed.perMin};
  const ex=near.find(s=>s.id==ps.id);if(ex){ex.mile=mile;ex.off=off;Object.assign(ex,ps,ex.price?{price:ex.price}:{})}else near.push(ps);return ex||ps};
 for(const w of ordered)placePin(w);near.sort((x,y)=>x.mile-y.mile);
 const keep=new Set(ordered.map(w=>String(w.id)));
 const avoidList=Array.isArray(p.avoid)?p.avoid:avoidIds;
 if(avoidList.length){const av=new Set(avoidList.map(String));for(let i=near.length-1;i>=0;i--)if(av.has(String(near[i].id))&&!keep.has(String(near[i].id)))near.splice(i,1)}
 let pin=null;const lastW=ordered.filter(w=>w.role==='last'||w.role==='both').pop();
 if(lastW){const site=near.find(s=>s.id==lastW.id),toDest=+Math.max(0,total-(site.mile-site.off)+site.off).toFixed(1);
  if(buf+toDest/rng*100>100)return {route:coords,sites:near,total_miles:+total.toFixed(1),drive_hours:+(r.duration/3600/Planner.SPEED_F).toFixed(1),dep,error:`${site.name} is about ${Math.round(toDest)} miles from the destination. Even a 100% charge there is not enough to arrive with ${buf}% battery. Pick a closer last stop, or clear Last stop.`};
  pin={site,toDest,toFinish:finish?hav([site.lat,site.lon],[finish.site.lat,finish.site.lon])*1.3:null}}
 if(p.allNetworks)near.sort((x,y)=>x.mile-y.mile);
 const firstW=ordered.find(w=>w.role==='first'||w.role==='both');
 const locks=[];const used=new Set();
 const chargeLocks=Array.isArray(p.locks)?p.locks:locksFromOverrides();
 const takeCharge=id=>{const hit=chargeLocks.find(l=>sameId(l.id,id));used.add(String(id));return hit||{}};
 if(firstW){const c=takeCharge(firstW.id);locks.push({id:firstW.id,first:true,forced:true,target:c.leaveClock!=null?undefined:c.target,leaveClock:c.leaveClock})}
 for(const w of ordered){if(w.role!=='mid')continue;const c=takeCharge(w.id);locks.push({id:w.id,forced:true,target:c.leaveClock!=null?undefined:c.target,leaveClock:c.leaveClock})}
 for(const l of chargeLocks){if(used.has(String(l.id)))continue;if(firstW){const fs=near.find(s=>s.id==firstW.id),st=near.find(s=>s.id==l.id);if(fs&&st&&st.mile<fs.mile-0.5)continue}locks.push(l)}
 const viaMarks=markVias(pts,cum,vias,route.legs&&route.legs.length===vias.length+1?route.legs:null);
 const o={total,speed,rng,batt,kpm,buf,chg,max,dep,finish,pin,vias:viaMarks};if(locks.length)o.locks=locks;
 const R=Planner.optimize(near,o),base={route:coords,sites:near,total_miles:+total.toFixed(1),drive_hours:+(r.duration/3600/Planner.SPEED_F).toFixed(1),dep};
 if(R.error)return {...base,error:R.error};tagOverrides(R.stops);
 const legs=buildLegs({start:a,dest:b,vias:viaMarks,total,speed,batt,rng,dep},R);if(legs.length){R.arrive_pct=legs[legs.length-1].arrive_pct;R.arrive_time=legs[legs.length-1].arrive_time}
 const cur={...base,dep_date:parsed.date,...R,legs,alts:Planner.alternatives(near,R,o),ctx:{near,o}},S=Planner.bestDeparture(near,o,R);
 if(S){const o2={...o,dep:S.hour},R2=Planner.optimize(near,o2);
  if(!R2.error){tagOverrides(R2.stops);const legs2=buildLegs({start:a,dest:b,vias:viaMarks,total,speed,batt,rng,dep:S.hour},R2);if(legs2.length){R2.arrive_pct=legs2[legs2.length-1].arrive_pct;R2.arrive_time=legs2[legs2.length-1].arrive_time}const best={...base,dep:S.hour,...R2,alts:Planner.alternatives(near,R2,o2),ctx:{near,o:o2}},w=x=>x.stops.filter(s=>s.warn).length;
   if(w(best)<w(cur)||best.total_cost<cur.total_cost-0.005){if(p.depart_hour!=='')return {...cur,suggest:S,other:best,user_time:true};return {...best,dep_date:parsed.date,legs:legs2,suggest:S,other:cur,user_time:!!(p.depart_hour!=='')}}}}
 return cur}
// ---- rendering
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fh=h=>{h=((h%24)+24)%24;let t=Math.round(h*60)%1440;const H=Math.floor(t/60),m=t%60;return (H%12||12)+':'+String(m).padStart(2,'0')+(H<12?' AM':' PM')};
let tripStart=null;
function todayISO(d){d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function parseDepart(raw){raw=String(raw||'').trim();
 if(!raw){const n=new Date();return {hour:n.getHours()+n.getMinutes()/60,date:todayISO(n),empty:true}}
 const m=raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/);
 if(m)return {hour:+m[2]+ +m[3]/60,date:m[1],empty:false};
 const hour=Planner.parseTime(raw);if(hour==null||isNaN(hour))return null;
 return {hour,date:todayISO(),empty:false}}
function ft(h){if(!tripStart)return fh(h);const d=new Date(tripStart+'T00:00:00');if(isNaN(+d))return fh(h);d.setMinutes(Math.round(h*60));
 return d.toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
function setDepartHour(hour){const cur=parseDepart($('dep').value)||{date:todayISO()};const H=Math.floor(((hour%24)+24)%24),M=Math.round((hour-Math.floor(hour))*60)%60;
 $('dep').value=cur.date+'T'+String(H).padStart(2,'0')+':'+String(M).padStart(2,'0')}
function depForSave(raw){if(!raw||!String(raw).trim())return '';const p=parseDepart(raw);if(!p)return String(raw).trim();
 const H=Math.floor(p.hour),M=Math.round((p.hour-H)*60)%60;return p.date+'T'+String(H).padStart(2,'0')+':'+String(M).padStart(2,'0')}
const hl=h=>h==0||h==24?'12 AM':h==12?'12 PM':h<12?h+' AM':(h-12)+' PM';
let last=null;
const appleURL=(la,lo,q)=>`https://maps.apple.com/?ll=${(+la).toFixed(6)},${(+lo).toFixed(6)}&q=${encodeURIComponent(q)}`;
const gmURL=(la,lo)=>`https://www.google.com/maps/search/?api=1&query=${(+la).toFixed(6)},${(+lo).toFixed(6)}`;
function showMsg(text,bad){$('msg').className=bad?'warnb':'muted';$('msg').textContent=text}
function departureBanner(r){const off=n=>n?`${n} stop${n===1?'':'s'} outside off-peak`:'all stops off-peak';
 if(r.suggest){const s=r.suggest,save=s.save>=0.5?`, saves $${s.save.toFixed(2)}`:'',field=$('dep').value.trim();
  let same=false;if(field){const p=parseDepart(field);if(p){const d=Math.abs(((p.hour-s.hour)%24+24)%24);same=d<0.2||Math.abs(d-24)<0.2}}
  const btn=same?'':`<button type="button" class="use-time" data-use-hour="${s.hour}">Use this time</button>`;
  const first=(r.stops||[]).find(t=>t.kwh>0)||(r.stops||[])[0];
  const reach=first?` to reach ${esc(shortPlace(first.name))} at off-peak`:'';
  return `<div class="tip big bestleave"><b>Suggested: leave at ${fh(s.hour)}</b>${reach}, ${off(s.warns)}${save}.${btn}</div>`}
 const n=(r.stops||[]).filter(t=>t.warn).length;
 return `<div class="tip big bestleave"><b>Best time to leave: ${fh(r.dep)}</b>, ${off(n)}. This is already the cheapest time to leave.</div>`}
function stopEditor(o){const pct=o.target_pct,leave=fh(o.leave_clock!=null?o.leave_clock:(o.leave_abs!=null?o.leave_abs:o.eta_abs+o.charge_h));
 return `<div class="leaverow"><label for="lv${o.id}">Leave</label><input id="lv${o.id}" data-leave="${o.id}" data-prev="${esc(leave)}" type="text" inputmode="text" enterkeyhint="done" autocomplete="off" value="${esc(leave)}" aria-label="Leave time"><span class="battout">with <b>${pct}%</b></span></div>
 <div class="chgrow"><label for="chg${o.id}">Charge to %</label><input id="chg${o.id}" data-chg="${o.id}" data-prev="${pct}" type="number" inputmode="numeric" min="1" max="100" step="1" enterkeyhint="done" value="${pct}" aria-label="Charge to percent">${o.override?`<button type="button" class="sm ghost reset" data-reset="${o.id}">Reset</button>`:''}</div>`}
function renderPlan(r){ensureMap();tripStart=r.dep_date||(parseDepart($('dep').value)||{}).date||null;const s=lastPick&&lastPick.s||{},d=lastPick&&lastPick.d||{};
 layer.clearLayers();if(r.route){const pl=L.polyline(r.route,{color:'#3e6ae1',weight:5}).addTo(layer);try{map.fitBounds(pl.getBounds(),{padding:[12,12]})}catch(e){}}
 const ids=new Set((r.stops||[]).map(x=>x.id));
 (r.sites||[]).forEach(x=>L.circleMarker([x.lat,x.lon],{radius:ids.has(x.id)?10:x.used?8:6,color:ids.has(x.id)?'#16a34a':x.used?'#7c3aed':'#e11d48',fillOpacity:.8})
  .bindPopup(`<b>${esc(x.name)}</b>${addrLine(x)?`<br>${esc(addrLine(x))}`:''}<br>${badge(x.id)}${x.used?'<br>':''}${x.stalls} stalls · ${x.kw||'?'} kW · mile ${x.mile}<br>${x.price?'Prices entered '+esc(x.price.entered):'Price unknown'}`).addTo(layer));
 if(r.error||!r.stops){if(r.error)showMsg(r.error,true);$('sum').innerHTML='';$('out').innerHTML='';return}
 const nwOf=x=>x.stops.filter(t=>t.warn).length,nw=nwOf(r),dest=esc(shortPlace(homeLabel(d)||$('d').value||'destination'));
 const T=h=>`<b class="tm">${ft(h)}</b>`;
 const pinStop=x=>(x.stops||[]).find(t=>t.pinned);
 const fromName=homeLabel(s)||s.name;
 const summ=x=>`${fromName?`From ${esc(isHomePlace(s)?HOME_LABEL:String(fromName).split(',').slice(0,2).join(','))}<br>`:''}${x.stops.length} stop(s) · ${x.total_miles} mi · ~${x.drive_hours} h driving<br>Leave ${T(x.dep)} · Arrive ${dest} ~${T(x.arrive_time)} with ~${x.arrive_pct}% battery left${pinStop(x)?`<br>📌 Last stop: ${esc(pinStop(x).name)}`:''}`;
 $('sum').innerHTML=`<div class="card">${departureBanner(r)}${summ(r)}
 ${nw?`<div class="warnb">⚠️ ${nw} stop(s) arrive outside off-peak hours.</div>`:''}
 ${r.has_est?`<div class="muted">* Includes estimates for stations with unknown prices ($${r.penalty.toFixed(2)}/kWh = your average + 20%).</div>`:''}
 <div class="muted">Leave time and Charge to % set the same stop. The last one you edit wins. Reset returns that stop to automatic.</div>
 <div class="muted">${r.sites.length} ${allNetworks?'chargers':'Superchargers'} within 5 mi of route. Green = planned stop · Purple = you've charged there.</div>
 <button type="button" class="sm" id="alongjump">Chargers along this route</button>
 <div class="muted">Tesla and non-Tesla DC fast chargers, cheapest first, with prices when known.</div></div>${legsHtml(r.legs,{name:homeLabel(s)||s.name||$('s').value,batt:+$('bat').value,when:r.dep!=null?ft(r.dep):''})}`;
 const rateTxt=o=>o.bands&&o.bands.length>1?o.bands.map(b=>`$${b.rate.toFixed(2)}/kWh`).join(' then '):o.rate_est?`<span class="unk">~$${o.rate.toFixed(2)}/kWh (estimate)</span>`:o.rate_outside?`<span class="unk">≥$${o.rate.toFixed(2)}/kWh (your off-peak rate; likely higher now)</span>`:`$${o.rate.toFixed(2)}/kWh`;
 const stopRateTxt=o=>{const extra=lookupExtra(o.id),info=o.priceInfo||(extra&&extra.priceInfo),perMin=o.perMin!=null?o.perMin:(extra&&extra.parsed&&extra.parsed.perMin);
  if(o.tesla===false||(extra&&extra.tesla===false)){
   if(perMin!=null&&(!info||info.source==='unlisted'||(info.parsed&&info.parsed.convertedFromMin)||info.rate==null))return `$${Number(perMin).toFixed(2)}/min`;
   if(!info||info.source==='unlisted'||info.rate==null)return 'Price not listed';
   if(info.label)return esc(info.label)}
  return rateTxt(o)};
 const netBits=o=>{const extra=lookupExtra(o.id),tesla=o.tesla!==false&&!(extra&&extra.tesla===false);if(tesla)return '';
  const net=Chargers.prettyNet(o.network||(extra&&(extra.networkName||extra.network))||'')||'Non-Tesla';
  const ccs=o.ccsAdapter||(extra&&extra.ccsAdapter);
  return `<span class="badge net">${esc(net)}</span>${ccs?'<span class="badge ccs">CCS adapter needed</span>':''}<br>`};
 const nav=o=>`<div class="nav"><a class="car" href="${appleURL(o.lat,o.lon,o.name+' Tesla Supercharger')}" target="_blank" rel="noopener">🚗 Send to car</a> <a class="gm" href="${gmURL(o.lat,o.lon)}" target="_blank" rel="noopener">Google Maps</a></div>`;
 const btn=o=>nav(o)+`<button class="sm" data-id="${o.id}" data-name="${esc(o.name)}">${o.price&&!o.price.builtin?'Edit':'Add'} prices</button>`;
 const altLeave=a=>(a.eta_abs!=null?a.eta_abs:a.eta)+Planner.chargeHours(a.kwh,a.arrive_pct,a.target_pct,a.kw);
 const arriveAt=o=>o.eta_abs!=null?o.eta_abs:o.eta;
 const stationActs=(o,i,alts)=>{const list=(alts&&alts[i]||[]).filter(a=>a.id!=o.id&&!a.closed).slice(0,6);
  return `<div class="stopacts"><button type="button" class="sm" data-change="${o.id}">Change station</button><button type="button" class="sm ghost" data-remove="${o.id}">Remove stop</button></div><div class="chgbox" id="box${o.id}" hidden><input class="chgfind" data-find="${o.id}" placeholder="Search a replacement" autocomplete="off" enterkeyhint="search"><div class="sug" id="find${o.id}"></div>${list.length?list.map(a=>`<button type="button" class="sm ghost pickst" data-use="${a.id}" data-for="${o.id}" data-name="${esc(a.name)}" data-lat="${a.lat}" data-lon="${a.lon}">${esc(a.name)}</button>`).join(''):'<div class="muted">Search for a station. Nothing else on this leg is in range.</div>'}</div>`};
 const cards=(x,alts,edit)=>x.stops.map((o,i)=>`<div class="card"><div class="opt best"><b>${o.pinned?'📌 Last stop':o.firstStop?'📌 First stop':o.forced?'📌 Stop '+(i+1):'Stop '+(i+1)}: ${esc(o.name)}</b> (mile ${o.mile}, ${o.off} mi off route)<br>${netBits(o)}${addrLine(o)?`<span class="muted">${esc(addrLine(o))}</span><br>`:''}${o.used?badge(o.id)+'<br>':''}
 Arrive ${T(arriveAt(o))} at ${o.arrive_pct}%<br>${edit?stopEditor(o):`Leave ${T(o.leave_abs!=null?o.leave_abs:o.eta_abs+o.charge_h)} with ${o.target_pct}%<br>`}<b>${o.kwh} kWh</b> · ${stopRateTxt(o)} · <b>$${o.cost.toFixed(2)}${o.rate_est?' (est.)':''}</b>
 ${o.pinned&&!(o.kwh>0)?'<div class="muted">No charge needed — battery already covers the destination with your minimum left.</div>':''}
 ${o.full_note?`<div class="muted">🔋 ${esc(o.full_note)}</div>`:''}${o.leg_warn?`<div class="warnb">⚠️ ${esc(o.leg_warn)}</div>`:''}${o.cap_note?`<div class="warnb">🔋 ${esc(o.cap_note)}</div>`:''}${o.warn?`<div class="warnb">⚠️ ${esc(o.warn)}</div>`:''}${o.open_note?`<div class="muted">🕗 ${esc(o.open_note)}</div>`:''}${congNote(o.id)}${o.price?`<div class="muted">Cheapest window: ${Planner.windows(o.price.hourly.map(v=>v??1e9))[1].join(', ')}</div>`:''}${isSavedStation(o)?'<span class="badge savedflag">Saved</span>':''}${saveStationBtn(o,isCheapestStation(o))}${btn(o)}${edit?stationActs(o,i,x.alts):''}</div>
 ${alts&&!o.pinned?`<details><summary>Other stations for this leg (${x.alts[i].length})</summary>${x.alts[i].filter(a=>a.id!=o.id).map(a=>`<div class="opt"><b>${esc(a.name)}</b> (mile ${a.mile}, ${a.off} mi off route)<br>${addrLine(a)?`<span class="muted">${esc(addrLine(a))}</span><br>`:''}${a.used?badge(a.id)+'<br>':''}
 ${netBits(a)}Arrive ${T(arriveAt(a))} at ${a.arrive_pct}% → ${a.target_pct}% · Leave ${T(altLeave(a))}<br>${a.kwh} kWh · ${stopRateTxt(a)} · $${a.cost.toFixed(2)}${a.rate_est?' (est.)':''}${a.closed_note?`<div class="warnb">🚫 ${esc(a.closed_note)}</div>`:''}${a.warn&&!a.closed?`<div class="warnb">⚠️ ${esc(a.warn)}</div>`:''}${congNote(a.id)}<br>${isSavedStation(a)?'<span class="badge savedflag">Saved</span>':''}${saveStationBtn(a,isCheapestStation(a))}${btn(a)}</div>`).join('')||'<div class="muted">No other stations in range.</div>'}</details>`:''}</div>`).join('');
 const tot=`<div class="card"><b>Trip total: est. $${r.total_cost.toFixed(2)}${r.has_est?' (includes estimates)':''}</b> · Arrive ${dest} ~${T(r.arrive_time)} with ~${r.arrive_pct}% battery left<div class="muted">Prices are estimates; confirm in the car before charging.</div></div>`;
 let oth='';if(r.other&&r.other.stops){const x=r.other,n2=nwOf(x),lbl=r.suggest&&x.dep===r.suggest.hour?`at ${fh(x.dep)} (best time)`:r.user_time?`at ${fh(x.dep)} (cheapest)`:$('dep').value.trim()?`at ${fh(x.dep)}`:`now (${fh(x.dep)})`;
  oth=`<div class="card"><details><summary>If you leave ${lbl}: est. $${x.total_cost.toFixed(2)}, ${n2?n2+' stop(s) outside off-peak':'all stops off-peak'}</summary><div class="muted">${summ(x)}</div>${cards(x,false,false)}</details></div>`}
 const hint=`<div class="muted hint">Tap Send to car → Share → Tesla. Send the first stop; add later stops in the car as you go.</div>`;
 const dnav=d.lat!=null?`<div class="card"><b>Destination: ${dest}</b> · Arrive ${T(r.arrive_time)} at ~${r.arrive_pct}%<div class="nav"><a class="car" href="${appleURL(d.lat,d.lon,($('d').value||'Destination').split(',')[0])}" target="_blank" rel="noopener">🚗 Send destination to car</a> <a class="gm" href="${gmURL(d.lat,d.lon)}" target="_blank" rel="noopener">Google Maps</a></div></div>`:'';
 const editSave=editingId?'<div class="card"><button type="button" data-act="save">Save changes</button><button type="button" class="ghost" data-act="saveas">Save as new trip</button></div>':'';
 const addBox='<div class="card" id="addcard"><button type="button" class="sm" id="addstop">+ Add a charging stop</button><div id="addbox" hidden><input id="addfind" placeholder="Search a city or Supercharger" autocomplete="off" enterkeyhint="search"><div id="adds" class="sug"></div></div></div>';
 $('out').innerHTML=cards(r,true,true)+addBox+hint+dnav+tot+oth+editSave;$('save').hidden=!!editingId||!r.stops}
let routePack=null,routePackKey='',netMode='all',sortMode='cheap',allNetworks=false,searchGen=0,allNetPlan=null,teslaOnlyPlan=null;
const NETKEY='ttp_nontesla';
function syncNonTesla(on,persist){allNetworks=!!on;if($('nontesla'))$('nontesla').checked=allNetworks;if(persist)LS.set(NETKEY,allNetworks)}
function routeSig(coords){if(!coords||!coords.length)return '';const a=coords[0],b=coords[coords.length-1];return [a[0].toFixed(3),a[1].toFixed(3),b[0].toFixed(3),b[1].toFixed(3),coords.length].join('|')}
function teslaSitesFromNear(near){return (near||[]).filter(s=>s.tesla!==false).map(s=>({id:s.id,name:s.name,lat:s.lat,lon:s.lon,raw:[s.id,s.name,s.lat,s.lon,s.stalls,s.kw,s.street,s.city,s.state,s.zip],price:s.price,builtin:builtinPrice(s.id),street:s.street,city:s.city,state:s.state}))}
async function ensureRouteChargers(coords,near){const key=routeSig(coords);if(routePack&&routePackKey===key)return routePack;
 const {pts,cum}=traceRoute(coords);
 const pack=await Chargers.searchRoute({pts,cum,teslaSites:teslaSitesFromNear(near),maxOff:8,every:14});
 pack.stations.forEach(st=>{st.saved=loadPrices()[st.id]||loadPrices()[st.teslaId]||null;st.builtin=st.teslaId?builtinPrice(st.teslaId):null;st.priceInfo=Chargers.resolvePrice(st,st.saved,st.builtin);st.ccsAdapter=Chargers.ccsAdapterNeeded(st)});
 routePack=pack;routePackKey=key;return pack}
function lookupExtra(id){return ((routePack&&routePack.stations)||[]).find(s=>sameId(s.id,id)||sameId(s.teslaId,id)||sameId(s.caId,id))||null}
function priceForId(id,st){const prices=loadPrices();if(prices[id])return prices[id];if(st&&st.teslaId&&prices[st.teslaId])return prices[st.teslaId];
 const teslaNum=typeof id==='number'||/^\d+$/.test(String(id));if(teslaNum){const b=builtinPrice(id);if(b)return b}
 const extra=st&&st.lat!=null?st:lookupExtra(id);if(!extra||typeof Chargers==='undefined')return teslaNum?builtinPrice(id):null;
 const info=Chargers.resolvePrice(extra,prices[extra.id]||prices[extra.teslaId],extra.teslaId?builtinPrice(extra.teslaId):null);
 if(info.hourly)return {name:extra.name,hourly:info.hourly,entered:new Date().toISOString().slice(0,10),source:info.source,builtin:info.source!=='saved'};
 if(info.rate!=null)return {name:extra.name,hourly:Array(24).fill(info.rate),entered:new Date().toISOString().slice(0,10),source:info.source,builtin:info.source!=='saved'};
 return null}
function mergeNetworkSites(near,pts,cum,prices){if(!routePack||!routePack.stations)return;
 for(const st of routePack.stations){if(st.off>5)continue;if(near.some(x=>sameId(x.id,st.id)||sameId(x.id,st.teslaId)))continue;
  const pr=snapRoute(pts,cum,st.lat,st.lon);if(pr.off>5)continue;
  near.push({id:sid(st.tesla&&st.teslaId?st.teslaId:st.id),name:st.name,lat:st.lat,lon:st.lon,stalls:st.stalls,kw:st.kw,street:st.street||'',city:st.city||'',state:st.state||'',zip:st.zip||'',
   mile:+(pr.cum+pr.off).toFixed(1),off:+pr.off.toFixed(1),price:priceForId(st.teslaId||st.id,st),open:null,guess:null,used:0,tesla:!!st.tesla,network:st.networkName||st.network,ccsAdapter:Chargers.ccsAdapterNeeded(st),priceInfo:st.priceInfo||Chargers.resolvePrice(st,st.saved,st.builtin),perMin:st.parsed&&st.parsed.perMin})}}
function planArgs(extra){return {start:lastPick&&lastPick.s,dest:lastPick&&lastPick.d,vias:lastPick&&lastPick.vias||[],range:$('rng').value,battery:$('bat').value,kwh_per_mile:$('kpm').value,buffer:$('buf').value,charge_to:$('to').value,max_charge:$('mx').value,finish:$('fin').checked,finish_to:$('finto').value,depart_hour:$('dep').value.trim(),pin:pinSel,first:firstSel,mids:midPins,avoid:avoidIds,allNetworks:!!allNetworks,...extra}}
function plugshareURL(st){return `https://www.plugshare.com/search?latitude=${(+st.lat).toFixed(5)}&longitude=${(+st.lon).toFixed(5)}`}
function priceBadge(info){const src=info&&info.source||'unlisted';return `<span class="badge ${src}">${esc(info&&info.badge||'Unlisted')}</span>`}
const SAVEDST='ttp_saved_stations';
function loadSavedStations(){const t=LS.get(SAVEDST,[]);return Array.isArray(t)?t:[]}
function stationIds(st){return [st&&st.id,st&&st.teslaId,st&&st.caId].filter(x=>x!=null&&x!=='').map(String)}
function isSavedStation(st){if(!st)return false;const ids=new Set(stationIds(st));return loadSavedStations().some(s=>stationIds(s).some(id=>ids.has(id))||(isFinite(+st.lat)&&isFinite(+s.lat)&&hav([+st.lat,+st.lon],[+s.lat,+s.lon])<0.15))}
function isCheapestStation(st){if(!routePack||!st)return false;const ranked=Chargers.rankStations(routePack.stations,{range:+$('rng').value,kpm:+$('kpm').value,buffer:+$('buf').value,chargeTo:+$('to').value,battery:+$('bat').value,speed:last&&last.ctx&&last.ctx.o.speed||65,dep:last&&last.dep||0,sort:'cheap'});
 const cheap=ranked.find(s=>s.rate!=null);return !!(cheap&&(sameId(cheap.id,st.id)||sameId(cheap.teslaId,st.id)||sameId(cheap.id,st.teslaId)))}
function saveStationBtn(st,cheap){const saved=isSavedStation(st);const label=saved?'Saved':cheap?'Save cheapest station':'Save';
 return `<button type="button" class="sm savebtn${cheap&&!saved?' cheap':''}" data-savestation="${esc(st.id)}">${saved?'★ Saved':'★ '+label}</button>`}
function stationPriceText(st){if(st.rate!=null)return '$'+(+st.rate).toFixed(2)+'/kWh';
 if(st.priceInfo&&st.priceInfo.rate!=null)return '$'+(+st.priceInfo.rate).toFixed(2)+'/kWh';
 if(st.priceInfo&&st.priceInfo.label&&st.priceInfo.label!=='Rate not listed')return st.priceInfo.label;
 if(st.price&&st.price.hourly){const k=st.price.hourly.filter(x=>x!=null);if(k.length)return '$'+Math.min(...k).toFixed(2)+'/kWh'}
 return 'Price not listed'}
function stationOffpeakText(st){const price=st.price||priceForId(st.teslaId||st.id,st);
 if(price&&price.hourly){const w=Planner.windows(price.hourly.map(v=>v??1e9));if(w&&w[1]&&w[1].length)return 'Cheapest window: '+w[1].join(', ')}
 if(st.priceInfo&&st.priceInfo.label&&/off-peak|peak/i.test(st.priceInfo.label))return st.priceInfo.label;
 return ''}
function stationById(id){const extra=lookupExtra(id);if(extra)return extra;const pools=[];
 if(last){pools.push(...(last.stops||[]),...(last.sites||[]));(last.alts||[]).forEach(list=>pools.push(...(list||[])))}
 return pools.find(s=>sameId(s.id,id)||sameId(s.teslaId,id))||null}
function saveStationById(id){const st=stationById(id);if(!st){showMsg('That station is not on this trip anymore. Plan again, then save it.',true);return}
 const list=loadSavedStations(),sid0=sid(st.tesla&&st.teslaId?st.teslaId:st.id);
 const rec={id:sid0,teslaId:st.teslaId||null,name:st.name,address:addrLine(st)||[st.street,st.city,st.state,st.zip].filter(Boolean).join(', ')||st.name,lat:+st.lat,lon:+st.lon,tesla:st.tesla!==false,network:st.tesla===false?(st.networkName||st.network||'Non-Tesla'):'Tesla',price:stationPriceText(st),offpeak:stationOffpeakText(st),saved:new Date().toISOString()};
 const i=list.findIndex(s=>sameId(s.id,rec.id)||sameId(s.teslaId,rec.id));if(i>=0)list[i]=rec;else list.unshift(rec);
 LS.set(SAVEDST,list);renderSavedStations();if(routePack)renderAlong();if(last&&last.stops)renderPlan(last);
 showMsg('Saved '+rec.name+'.',false)}
function appleAddrURL(addr){return 'https://maps.apple.com/?q='+encodeURIComponent(addr||'')}
function savedNearRoute(st){if(!last||!last.route||!isFinite(+st.lat))return false;const tr=traceRoute(last.route);const pr=snapRoute(tr.pts,tr.cum,+st.lat,+st.lon);return pr.off<=8}
function stationCopyText(s){const lines=[s.name||'',s.address||'',s.network||''];
 if(s.price&&s.price!=='Price not listed')lines.push(s.price);
 if(s.offpeak)lines.push(s.offpeak);
 return lines.filter(Boolean).join('\n')}
function allStationsCopyText(){return loadSavedStations().map(stationCopyText).join('\n\n')}
function copyFallback(text){const ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.left='-9999px';document.body.appendChild(ta);ta.focus();ta.select();ta.setSelectionRange(0,text.length);
 let ok=false;try{ok=document.execCommand('copy')}catch(e){ok=false}ta.remove();return ok}
function showCopyBox(text){let box=$('copybox');if(!box){box=document.createElement('div');box.id='copybox';box.className='copybox';($('savedst')||document.body).appendChild(box)}
 box.innerHTML='<div class="muted">Copy did not finish. Long-press the text and tap Copy.</div><textarea readonly></textarea>';
 box.querySelector('textarea').value=text;box.hidden=false}
function flashCopied(btn){if(!btn)return;const old=btn.textContent;btn.textContent='Copied';clearTimeout(btn._copied);btn._copied=setTimeout(()=>{btn.textContent=old},1600)}
function copyStationText(text,btn){const finish=ok=>{if(ok)flashCopied(btn);else showCopyBox(text)};
 if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(()=>finish(true)).catch(()=>finish(copyFallback(text)));return}
 finish(copyFallback(text))}
function renderSavedStations(){const list=loadSavedStations(),el=$('savedst');if(!el)return;
 if($('savedstcount'))$('savedstcount').textContent=list.length?`(${list.length})`:'';
 if(!list.length){el.innerHTML='<div class="muted">No saved charging stations yet. Plan a trip, then tap Save on a station.</div>';return}
 el.innerHTML=`<button type="button" class="sm" id="copyallst">Copy all</button>`+list.map(s=>{const when=s.saved?new Date(s.saved).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'';
  const near=savedNearRoute(s)?'<span class="badge savedflag">Saved · near this route</span>':'';
  return `<div class="savedst" data-saved="${esc(s.id)}"><div class="copytext"><b>${esc(s.name)}</b> ${near}<div class="muted">${esc(s.address||'')}</div>
  <div>${esc(s.network||'')} · ${esc(s.price||'Price not listed')}</div>
  ${s.offpeak?`<div class="muted">${esc(s.offpeak)}</div>`:''}
  <div class="muted">Saved ${esc(when)}</div></div>
  <div class="tacts"><button type="button" class="sm" data-copysaved="${esc(s.id)}">Copy</button>
  <button type="button" class="sm" data-addsaved="${esc(s.id)}">Add as stop</button>
  <a href="${appleAddrURL(s.address||s.name)}" target="_blank" rel="noopener">Open in Maps</a>
  <button type="button" class="sm del" data-rmsaved="${esc(s.id)}">Remove</button></div></div>`}).join('')}
function setSavedFolded(folded){folded=!!folded;if($('savedst'))$('savedst').hidden=folded;if($('savedstfold'))$('savedstfold').hidden=folded;
 if($('savedstbtn')){$('savedstbtn').setAttribute('aria-expanded',folded?'false':'true');const chev=$('savedstbtn').querySelector('.chev');if(chev)chev.textContent=folded?'▸':'▾';if($('savedstword'))$('savedstword').textContent=folded?'Show':'Hide'}}
if($('savedstbtn'))$('savedstbtn').onclick=()=>setSavedFolded(!$('savedst').hidden);
if($('savedstfold'))$('savedstfold').onclick=()=>setSavedFolded(true);
if($('savedst'))$('savedst').addEventListener('click',e=>{const copy=e.target.closest('[data-copysaved]'),all=e.target.closest('#copyallst'),add=e.target.closest('[data-addsaved]'),rm=e.target.closest('[data-rmsaved]');
 if(copy){const s=loadSavedStations().find(x=>sameId(x.id,copy.dataset.copysaved));if(s)copyStationText(stationCopyText(s),copy);return}
 if(all){copyStationText(allStationsCopyText(),all);return}
 if(add){const s=loadSavedStations().find(x=>sameId(x.id,add.dataset.addsaved));if(!s)return;if(!last||!last.stops){showMsg('Plan a trip first, then add this saved station as a stop.',true);return}addPinned({id:s.id,name:s.name,lat:s.lat,lon:s.lon,tesla:!!s.tesla});return}
 if(rm){const s=loadSavedStations().find(x=>sameId(x.id,rm.dataset.rmsaved));if(!s)return;if(!confirm('Remove saved station "'+s.name+'"?'))return;LS.set(SAVEDST,loadSavedStations().filter(x=>!sameId(x.id,s.id)));renderSavedStations();if(routePack)renderAlong();if(last&&last.stops)renderPlan(last)}});
function stationCard(st,cheap){const info=st.priceInfo||{},addr=addrLine(st)||st.street||'';
 const conn=(st.connectors||[]).join(', ')|| (st.tesla?'NACS':'connector unknown');
 const raw=info.raw||st.rawPrice||'';
 return `<div class="stcard" data-sid="${esc(st.id)}"><b>${esc(st.name)}</b> ${priceBadge(info)}<span class="badge net">${esc(st.tesla?'Tesla':(Chargers.prettyNet(st.networkName||st.network)||'Non-Tesla'))}</span>${st.ccsAdapter?'<span class="badge ccs">CCS adapter needed</span>':''}${cheap&&st.rate!=null?' <span class="cheap">cheapest listed</span>':''}
 ${addr?`<div class="muted">${esc(addr)}</div>`:''}
 <div>${esc(info.source==='unlisted'||!info.label||info.label==='Rate not listed'?'Price not listed':info.label)}${st.parsed&&st.parsed.perMin!=null?` · $${(+st.parsed.perMin).toFixed(2)}/min`:''}${st.stopCost!=null?` · est. stop $${st.stopCost.toFixed(2)} for ${st.kwhNeeded} kWh`:''}</div>
 <div class="muted">mile ${st.mile} · ${st.off} mi off route · ${st.kw||'?'} kW · ${esc(conn)}${st.eta!=null?' · arrive ~'+ft(st.eta):''}</div>
 ${st.warn?`<div class="warnb">⚠️ ${esc(st.warn)}</div>`:''}
 ${raw?`<div class="muted">API pricing: ${esc(raw)}</div>`:''}
 ${isSavedStation(st)?'<span class="badge savedflag">Saved</span>':''}
 ${saveStationBtn(st,cheap)}
 <div class="stacts"><button type="button" class="sm" data-usestop="${esc(st.id)}">Use this stop</button>
 <button type="button" class="sm" data-id="${esc(st.id)}" data-name="${esc(st.name)}">${loadPrices()[st.id]||loadPrices()[st.teslaId]||st.saved||st.builtin?'Edit':'Save'} rate</button>
 <a href="${plugshareURL(st)}" target="_blank" rel="noopener">PlugShare</a>
 <a href="${gmURL(st.lat,st.lon)}" target="_blank" rel="noopener">Google Maps</a></div></div>`}
function renderAlong(){const card=$('alongcard');if(!card)return;if(!routePack){card.hidden=true;return}card.hidden=false;
 const o={range:+$('rng').value,kpm:+$('kpm').value,buffer:+$('buf').value,chargeTo:+$('to').value,battery:+$('bat').value,speed:last&&last.ctx&&last.ctx.o.speed||65,dep:last&&last.dep||0,sort:sortMode};
 const ranked=Chargers.rankStations(Chargers.filterNetwork(routePack.stations,netMode),o);
 const cheap=ranked.find(s=>s.rate!=null);
 $('along').innerHTML=ranked.length?ranked.map(s=>stationCard(s,cheap&&sameId(s.id,cheap.id)&&ranked.length>1)).join(''):'<div class="muted">No matching DC fast chargers on this filter.</div>';
 const teslaCost=allNetworks?(teslaOnlyPlan&&teslaOnlyPlan.total_cost): (last&&last.total_cost);
 let cmp='';
 if(teslaCost!=null)cmp+=`<div class="opt"><b>Tesla-only plan:</b> est. $${(+teslaCost).toFixed(2)} · ${((allNetworks?teslaOnlyPlan:last).stops||[]).length} stop(s)</div>`;
 if(allNetworks&&last&&last.total_cost!=null)cmp+=`<div class="opt"><b>Plan with non-Tesla stations:</b> est. $${(+last.total_cost).toFixed(2)} · ${(last.stops||[]).length} stop(s)${teslaCost!=null&&last.total_cost+0.005<teslaCost?' · cheaper than Tesla-only':''}</div>`;
 else if(allNetPlan&&!allNetPlan.error)cmp+=`<div class="opt"><b>Cheapest all-network plan:</b> est. $${(+allNetPlan.total_cost).toFixed(2)} · ${(allNetPlan.stops||[]).length} stop(s)${teslaCost!=null&&allNetPlan.total_cost+0.005<teslaCost?' · cheaper than Tesla-only':''}</div>
  <button type="button" class="sm" id="useallnet">Plan with cheapest all-network stops</button>`;
 else if(allNetPlan&&allNetPlan.error)cmp+=`<div class="muted">All-network plan: ${esc(allNetPlan.error)}</div>`;
 $('compare').innerHTML=cmp;
 const src=(routePack.sources||[]).join(', ')||'Tesla list';
 $('alongmsg').textContent=`${ranked.length} station(s) · ${src}. ${(routePack.notes||[]).join(' ')}`}
async function searchAlongRoute(r){const gen=++searchGen;const card=$('alongcard');if(!card||!r||!r.route)return;
 card.hidden=false;$('alongmsg').textContent='Searching Tesla and non-Tesla DC fast chargers along this route…';$('along').innerHTML='';$('compare').innerHTML='';
 try{const pack=await ensureRouteChargers(r.route,r.sites||[]);
  if(gen!==searchGen)return;
  teslaOnlyPlan=null;allNetPlan=null;
  if(allNetworks){try{teslaOnlyPlan=await plan(planArgs({allNetworks:false,start:lastPick.s,dest:lastPick.d}))}catch(e){teslaOnlyPlan={error:String(e)}}}
  else{try{allNetPlan=await plan(planArgs({allNetworks:true,start:lastPick.s,dest:lastPick.d}))}catch(e){allNetPlan={error:String(e)}}}
  if(gen!==searchGen)return;renderAlong();
  (pack.stations||[]).forEach(x=>{if(x.tesla)return;L.circleMarker([x.lat,x.lon],{radius:5,color:'#2563eb',fillOpacity:.75}).bindPopup(`<b>${esc(x.name)}</b><br>${esc(x.networkName||x.network||'')} · ${x.kw||'?'} kW`).addTo(layer)})}
 catch(e){if(gen===searchGen){$('alongmsg').textContent='Charger search failed: '+e;}}}
async function go(){showMsg(allNetworks?'Planning with Tesla and non-Tesla chargers…':'Planning…',false);$('save').hidden=true;$('out').innerHTML='';$('sum').innerHTML='';last=null;planKey=null;allNetPlan=null;teslaOnlyPlan=null;try{
 if($('first').value.trim()&&!(firstSel&&$('first').value===firstSel.name)){showMsg('Pick a first stop from the list, or clear the search box.',true);return}
 if($('last').value.trim()&&!(pinSel&&$('last').value===pinSel.name)){showMsg('Pick a last stop from the list, or clear the search box.',true);return}
 if(!SITES.length)await loadSites();const s=await resolve('s'),vias=await resolveVias(),d=await resolve('d');lastPick={s,d,vias};
 const r=await plan(planArgs({start:s,dest:d,vias}));
 if(r.error){renderPlan(r);if(r.route)searchAlongRoute(r);return}last=r;planKey=formKey();showMsg('',false);renderPlan(r);document.title='EV Trip Planner – done';searchAlongRoute(r)}catch(e){showMsg('Error: '+e,true)}}
$('go').onclick=go;
if($('netfilters'))$('netfilters').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.net){netMode=b.dataset.net;[...$('netfilters').querySelectorAll('[data-net]')].forEach(x=>x.classList.toggle('on',x.dataset.net===netMode));renderAlong()}
 if(b.dataset.sort){sortMode=b.dataset.sort;[...$('netfilters').querySelectorAll('[data-sort]')].forEach(x=>x.classList.toggle('on',x.dataset.sort===sortMode));renderAlong()}});
if($('alongcard'))$('alongcard').addEventListener('click',e=>{
 const sav=e.target.closest('[data-savestation]');if(sav){saveStationById(sav.dataset.savestation);return}
 const use=e.target.closest('[data-usestop]');if(use){const st=lookupExtra(use.dataset.usestop);if(!st)return;addPinned({id:sid(st.tesla&&st.teslaId?st.teslaId:st.id),name:st.name,lat:st.lat,lon:st.lon,tesla:!!st.tesla});return}
 const rate=e.target.closest('button[data-id]');if(rate){openPrice(sid(rate.dataset.id),rate.dataset.name);return}
 if(e.target.id==='useallnet'){syncNonTesla(true,true);go()}});
if($('nontesla'))$('nontesla').addEventListener('change',()=>{syncNonTesla($('nontesla').checked,true);scheduleIdeal(400);if(last&&last.stops)go()});
if($('sum'))$('sum').addEventListener('click',e=>{if(e.target.id!=='alongjump')return;const card=$('alongcard');if(card){card.hidden=false;card.scrollIntoView({block:'start'})}});
const finUI=()=>{$('finrow').hidden=!$('fin').checked};$('fin').onchange=finUI;finUI();
function chargeError(raw,arrive){const t=String(raw??'').trim();if(!t)return 'Enter a charge-to percentage.';
 const n=Number(t);if(!isFinite(n))return 'Charge to must be a number.';const pct=Math.round(n);
 if(pct<1||pct>100)return 'Charge to must be between 1 and 100.';
 if(pct<=arrive)return `Charge to must be above the ${Math.round(arrive)}% you arrive with.`;return null}
function attachSuggestion(plan){if(!plan||!plan.ctx||!plan.stops)return plan;
 const locks=locksFromOverrides(),o={...plan.ctx.o};delete o.from;if(locks.length)o.locks=locks;else delete o.locks;
 const S=Planner.bestDeparture(plan.ctx.near,o,plan);
 if(!S){delete plan.suggest;delete plan.other;plan.user_time=$('dep').value.trim()!=='';return plan}
 const R2=Planner.optimize(plan.ctx.near,{...o,dep:S.hour});
 if(R2.error){delete plan.suggest;return plan}
 tagOverrides(R2.stops);plan.suggest=S;plan.user_time=$('dep').value.trim()!=='';
 plan.other={stops:R2.stops,total_cost:R2.total_cost,arrive_pct:R2.arrive_pct,arrive_time:R2.arrive_time,has_est:R2.has_est,penalty:R2.penalty,dep:S.hour,total_miles:plan.total_miles,drive_hours:plan.drive_hours};
 return plan}
function lockFor(id,s){if(!s)return {id:sid(id),target:null};if(s.mode==='leave'&&s.clock!=null)return {id:sid(id),leaveClock:+s.clock};return {id:sid(id),target:s.pct}}
function replanFrom(id,spec){const ctx=last&&last.ctx,stops=last&&last.stops;if(!ctx||!stops)return {error:'Plan the trip again, then edit the stop.'};
 const i=stops.findIndex(s=>String(s.id)===String(id));if(i<0)return {error:'That stop is no longer in the plan.'};
 const stop=stops[i],prefix=stops.slice(0,i).map(s=>({...s}));
 const locks=[spec?lockFor(stop.id,spec):{id:+stop.id,target:null}];
 for(const [oid,s] of Object.entries(stopOverrides)){if(String(oid)===String(id))continue;
  const site=(ctx.near||[]).find(x=>String(x.id)===String(oid))||(ctx.o.pin&&String(ctx.o.pin.site.id)===String(oid)?ctx.o.pin.site:null);
  if(!site||site.mile<=stop.mile+0.3)continue;locks.push(lockFor(oid,s))}
 const from={mile:stop.mile,soc:stop.arrive_soc!=null?stop.arrive_soc:stop.arrive_pct,t:stop.eta_abs,cost:0};
 const o={...ctx.o,from,locks,dep:from.t,batt:from.soc};
 const R=Planner.optimize(ctx.near,o);if(R.error)return R;
 const mark=s=>{const own=String(s.id)===String(id)?spec:stopOverrides[String(s.id)];if(own&&(own.mode||own.pct!=null||own.clock!=null||own.leaveClock!=null)){s.override=true;if((own.mode||'pct')==='pct'&&own.pct!=null)s.override_pct=own.pct;if(own.mode==='leave'||own.leaveClock!=null)s.leave_clock=own.clock!=null?own.clock:own.leaveClock}else if(String(s.id)===String(id)){delete s.override;delete s.override_pct;delete s.leave_clock}};
 R.stops.forEach(mark);prefix.forEach(s=>{const own=stopOverrides[String(s.id)];if(own){s.override=true;if(own.mode==='pct')s.override_pct=own.pct;if(own.mode==='leave')s.leave_clock=own.clock}else{delete s.override;delete s.override_pct;delete s.leave_clock}});
 const all=prefix.concat(R.stops),cost=+(prefix.reduce((a,s)=>a+(+s.cost||0),0)+(+R.total_cost||0)).toFixed(2);
 const plan={...last,stops:all,total_cost:cost,arrive_pct:R.arrive_pct,arrive_time:R.arrive_time,arrive_soc:R.arrive_soc,has_est:all.some(s=>s.rate_est),has_outside:all.some(s=>s.rate_outside),penalty:R.penalty!=null?R.penalty:last.penalty};
 plan.alts=Planner.alternatives(ctx.near,plan,ctx.o);return attachSuggestion(plan)}
function applyStop(id,spec,same){if(!last||!last.stops)return;const stop=last.stops.find(s=>String(s.id)===String(id));if(!stop)return;
 if(same)return;const prev=stopOverrides[String(id)]?{...stopOverrides[String(id)]}:null,before=last.stops.length;
 if(spec.mode==='pct')stopOverrides[String(id)]={mode:'pct',pct:spec.pct};else stopOverrides[String(id)]={mode:'leave',clock:spec.clock};
 const res=replanFrom(id,spec);
 if(res.error){if(prev)stopOverrides[String(id)]=prev;else delete stopOverrides[String(id)];showMsg(res.error,true);renderPlan(last);return}
 last=res;planKey=formKey();
 const edited=res.stops.find(s=>String(s.id)===String(id));
 let msg=spec.mode==='leave'?'Updated the leave time. Charge to % and the rest of the trip were replanned.':'Updated the charge. Leave time and the rest of the trip were replanned.';
 if(res.stops.length>before)msg+=' An extra stop was added.';
 else if(res.stops.length<before)msg+=' A later stop was dropped.';
 if(edited&&edited.full_note)msg+=' '+edited.full_note;
 if(edited&&edited.leg_warn)msg=edited.leg_warn;
 showMsg(msg,!!(edited&&edited.leg_warn));renderPlan(last)}
function applyCharge(id,raw){if(!last||!last.stops)return;const stop=last.stops.find(s=>String(s.id)===String(id));if(!stop)return;
 const arrive=stop.arrive_soc!=null?stop.arrive_soc:stop.arrive_pct,err=chargeError(raw,arrive);
 if(err){showMsg(err,true);renderPlan(last);return}
 const pct=Math.round(Number(raw)),cur=stopOverrides[String(id)];
 applyStop(id,{mode:'pct',pct},!!(cur&&cur.mode==='pct'&&cur.pct===pct)||(!stop.override&&stop.target_pct===pct&&!cur))}
function applyLeave(id,raw){if(!last||!last.stops)return;const stop=last.stops.find(s=>String(s.id)===String(id));if(!stop)return;
 const clock=Planner.parseTime(raw);if(clock==null||isNaN(clock)){showMsg('Leave time not understood. Try 3:45 AM or 15:45.',true);renderPlan(last);return}
 const cur=stopOverrides[String(id)];
 applyStop(id,{mode:'leave',clock},!!(cur&&cur.mode==='leave'&&Math.abs(cur.clock-clock)<1/120))}
function resetCharge(id){if(!last||!last.ctx)return;const prev=stopOverrides[String(id)]?{...stopOverrides[String(id)]}:null;delete stopOverrides[String(id)];
 const res=replanFrom(id,null);
 if(res.error){if(prev)stopOverrides[String(id)]=prev;showMsg(res.error,true);renderPlan(last);return}
 last=res;planKey=formKey();showMsg('Reset that stop to automatic and replanned the rest.',false);renderPlan(last)}
function useDeparture(hour){setDepartHour(hour);go()}
// Ideal leave time, computed as soon as both ends are known. Does not change a departure the user typed.
let idealTimer=null,idealGen=0,idealInfo=null,idealChain=Promise.resolve();
function showIdealBox(html){const el=$('startsug')||$('ideal');if(!el)return;if(!html){el.hidden=true;el.innerHTML='';return}el.hidden=false;el.innerHTML=html}
function hoursClose(a,b){const d=Math.abs(((a-b)%24+24)%24);return d<0.2||Math.abs(d-24)<0.2}
function paintIdeal(info){if(!info){showIdealBox('');return}
 const typed=$('dep').value.trim();let same=false;if(!info.any&&typed){const p=parseDepart(typed);if(p)same=hoursClose(p.hour,info.hour)}
 const btn=info.any||same?'':`<button type="button" class="use-time" data-ideal-hour="${info.hour}">Use this time</button>`;
 const note=!info.any&&typed&&!same?`<div class="muted">Your chosen start time stays as entered.</div>`:'';
 showIdealBox(`<div class="tip big bestleave"><b>Suggested: leave at ${esc(info.leave)}</b> to reach the first charger at off-peak — est. $${(+info.cost).toFixed(2)}${btn}${note}</div>`)}
let boot=true;
function scheduleIdeal(delay){if(boot)return;clearTimeout(idealTimer);const sv=$('s').value.trim(),dv=$('d').value.trim();
 if(sv.length<2||dv.length<2){idealGen++;idealInfo=null;showIdealBox('');return}
 idealTimer=setTimeout(()=>enqueueIdeal(runIdeal),delay==null?700:delay)}
function enqueueIdeal(fn){idealChain=idealChain.then(fn).catch(()=>{})}
function idealFromPlan(r){if(!r||r.error||!r.stops)return null;
 if(!r.stops.length)return {hour:null,cost:r.total_cost||0,leave:'any time',any:true};
 const hour=r.suggest&&r.suggest.hour!=null?r.suggest.hour:r.dep;
 const cost=r.suggest&&r.suggest.cost!=null?r.suggest.cost:r.total_cost;
 if(hour==null||cost==null)return null;return {hour,cost,leave:fh(hour)}}
async function coordsFor(k,typed){if(pick[k]&&pick[k].q===$(k).value&&isFinite(+pick[k].lat))return pick[k];
 const g=await geocode(typed);if(!g.length)return null;if($(k).value.trim()!==typed)return null;
 pick[k]={...canonGeoHit(g[0]),q:$(k).value};return pick[k]}
let savedIdealsQueued=false;
async function runIdeal(){const gen=++idealGen;const sv=$('s').value.trim(),dv=$('d').value.trim();
 try{if(sv.length<2||dv.length<2){showIdealBox('');return}
  showIdealBox('<div class="tip big bestleave">Finding best time…</div>');
  if(!SITES.length)await loadSites();if(gen!==idealGen)return;
  const start=await coordsFor('s',sv);if(gen!==idealGen)return;if(!start){idealInfo=null;showIdealBox('<div class="muted">No address match for the start.</div>');return}
  const dest=await coordsFor('d',dv);if(gen!==idealGen)return;if(!dest){idealInfo=null;showIdealBox('<div class="muted">No address match for the destination.</div>');return}
  let vias=[];try{if(viaStops.length)vias=await resolveVias()}catch{vias=[]}
  if(gen!==idealGen)return;
  const r=await plan({start,dest,vias,range:$('rng').value,battery:$('bat').value,kwh_per_mile:$('kpm').value,buffer:$('buf').value,charge_to:$('to').value,max_charge:$('mx').value,finish:$('fin').checked,finish_to:$('finto').value,depart_hour:'',pin:pinSel,first:firstSel,mids:midPins,avoid:avoidIds});
  if(gen!==idealGen)return;const info=idealFromPlan(r);
  if(!info){idealInfo=null;showIdealBox(`<div class="muted">${esc(r&&r.error||'Could not find a best time to leave.')}</div>`);return}
  idealInfo=info;paintIdeal(info)}catch(e){if(gen===idealGen){idealInfo=null;showIdealBox(`<div class="muted">${esc(e)}</div>`)}}
 finally{if(!savedIdealsQueued){savedIdealsQueued=true;enqueueIdeal(fillMissingIdeals)}}}
async function idealForSaved(rec){const v=rec.inputs||{};let start=rec.geo&&rec.geo.s,dest=rec.geo&&rec.geo.d;
 if(!start&&v.s){const g=await geocode(v.s);start=g[0]}if(!dest&&v.d){const g=await geocode(v.d);dest=g[0]}
 if(!start||!dest)return null;
 const vias=await viasFromSaved(v);
 const r=await plan({start,dest,vias,range:v.rng,battery:v.bat,kwh_per_mile:v.kpm,buffer:v.buf,charge_to:v.to,max_charge:v.mx,finish:!!v.fin,finish_to:v.finto,depart_hour:'',pin:v.last_stop,first:v.first_stop,mids:v.mid_stops||[],avoid:v.avoid_stops||[],locks:locksFromSaved(v)});
 return idealFromPlan(r)}
async function fillMissingIdeals(){const pending=loadTrips().filter(x=>x&&x.summary&&!x.summary.ideal_checked&&((x.geo&&x.geo.s&&x.geo.d)||(x.inputs&&x.inputs.s&&x.inputs.d)));
 for(const x of pending){const got=await idealForSaved(x);const cur=loadTrips(),i=cur.findIndex(y=>y.id===x.id);if(i<0)continue;
  const summary={...(cur[i].summary||{}),ideal_checked:true};if(got){summary.ideal_leave=got.leave;summary.ideal_cost=+got.cost.toFixed(2)}
  cur[i]={...cur[i],summary};LS.set('ttp_trips',cur);renderTrips()}}
if($('startsug'))$('startsug').addEventListener('click',e=>{const b=e.target.closest('[data-ideal-hour]');if(!b)return;setDepartHour(+b.dataset.idealHour);if(idealInfo)paintIdeal(idealInfo)});
$('dep').addEventListener('change',()=>scheduleIdeal(400));
function siteRec(p){return {id:sid(p.id),name:p.name,lat:+p.lat,lon:+p.lon,tesla:p.tesla}}
function swapStop(oldId,site){const rec=siteRec(site);oldId=sid(oldId);if(sameId(rec.id,oldId))return;
 avoidIds=avoidIds.filter(id=>!sameId(id,rec.id));
 if(firstSel&&sameId(firstSel.id,oldId)){firstSel=rec;selectFirst({...rec,rate:cheapRate(rec.id)})}
 else if(pinSel&&sameId(pinSel.id,oldId)){pinSel=rec;selectPin({...rec,rate:cheapRate(rec.id)})}
 else{midPins=midPins.filter(p=>!sameId(p.id,oldId)&&!sameId(p.id,rec.id));midPins.push(rec)}
 if(!avoidIds.some(id=>sameId(id,oldId)))avoidIds.push(oldId);scheduleIdeal();go()}
function removeStop(id){id=sid(id);if(firstSel&&sameId(firstSel.id,id))clearFirst();if(pinSel&&sameId(pinSel.id,id))clearPin();midPins=midPins.filter(p=>!sameId(p.id,id));if(!avoidIds.some(x=>sameId(x,id)))avoidIds.push(id);scheduleIdeal();go()}
function addPinned(site){const rec=siteRec(site);avoidIds=avoidIds.filter(id=>!sameId(id,rec.id));
 if((firstSel&&sameId(firstSel.id,rec.id))||(pinSel&&sameId(pinSel.id,rec.id))||midPins.some(p=>sameId(p.id,rec.id))){showMsg(rec.name+' is already pinned.',false);return}
 midPins.push(rec);scheduleIdeal();go()}
$('out').addEventListener('click',e=>{const sav=e.target.closest('[data-savestation]');if(sav){saveStationById(sav.dataset.savestation);return}const b=e.target.closest('button[data-id]');if(b&&!b.dataset.change&&!b.dataset.remove&&!b.dataset.use)openPrice(sid(b.dataset.id),b.dataset.name);
 const r=e.target.closest('button[data-reset]');if(r){resetCharge(r.dataset.reset);return}
 const ch=e.target.closest('button[data-change]');if(ch){const box=$('box'+ch.dataset.change);if(box)box.hidden=!box.hidden;return}
 const rm=e.target.closest('button[data-remove]');if(rm){removeStop(rm.dataset.remove);return}
 const use=e.target.closest('button[data-use]');if(use){swapStop(use.dataset.for,{id:use.dataset.use,name:use.dataset.name,lat:use.dataset.lat,lon:use.dataset.lon});return}
 if(e.target.id==='addstop'){const box=$('addbox');box.hidden=!box.hidden;if(!box.hidden)$('addfind').focus();return}
 const hit=e.target.closest('.chgbox .hit, #adds .hit');if(!hit)return;
 const box=hit.closest('.sug'),h=(box&&box._hits||[]).find(x=>x.id==hit.dataset.sid);if(!h)return;
 if(hit.closest('#adds'))addPinned(h);else swapStop(hit.dataset.for,h)});
$('out').addEventListener('input',e=>{const f=e.target.closest('input[data-find], #addfind');if(!f)return;
 const box=f.id==='addfind'?$('adds'):$('find'+f.dataset.find);if(!box)return;
 lookupStations(f.id||('find'+f.dataset.find),f.value,(hits,meta)=>{box._hits=hits;
  if(String(f.value||'').trim().length<2){box.innerHTML='';return}
  paintHits(box,hits,meta,` data-for="${f.dataset.find||''}"`)})});
$('out').addEventListener('change',e=>{const inp=e.target.closest('input[data-chg]');if(inp)applyCharge(inp.dataset.chg,inp.value);
 const lv=e.target.closest('input[data-leave]');if(lv)applyLeave(lv.dataset.leave,lv.value)});
$('sum').addEventListener('click',e=>{const b=e.target.closest('[data-use-hour]');if(b)useDeparture(+b.dataset.useHour)});
if($('rates'))$('rates').addEventListener('click',e=>{const b=e.target.closest('[data-rateedit]');if(b)openPrice(sid(b.dataset.rateedit),b.dataset.name)});
// ---- price form
let cur=null;
const hourSel=(v,end)=>{const s=document.createElement('select');for(let h=end?1:0;h<=(end?24:23);h++)s.add(new Option(hl(h),h,false,h==v));return s};
function addBand(a=0,b=24,p=''){const row=document.createElement('div');row.className='band';const pi=document.createElement('input');
 Object.assign(pi,{type:'number',step:'0.01',min:'0',inputMode:'decimal',placeholder:'$/kWh',value:p});
 const x=document.createElement('button');x.type='button';x.className='x';x.textContent='✕';x.onclick=()=>row.remove();
 row.append(hourSel(a),'→',hourSel(b,true),pi,x);$('bands').append(row)}
function toBands(h){const o=[];let s=0;for(let i=1;i<=24;i++)if(i==24||h[i]!=h[s]){o.push([s,i,h[s]]);s=i}return o}
function openPrice(id,name){cur={id,name};$('pname').textContent=name;$('perr').textContent='';$('bands').innerHTML='';
 const e=loadPrices()[id]||builtinPrice(id);if(e)toBands(e.hourly).forEach(b=>addBand(...b));else{addBand(0,9,'');addBand(9,16,'');addBand(16,21,'');addBand(21,24,'')}
 $('pdel').hidden=!e;$('dlg').showModal()}
$('addb').onclick=()=>addBand();$('pcancel').onclick=()=>$('dlg').close();
$('psave').onclick=()=>{const h=Array(24).fill(null);let err='';
 for(const r of $('bands').children){const [a,b]=[...r.querySelectorAll('select')].map(s=>+s.value),v=r.querySelector('input').value;
  if(v===''||isNaN(+v)||+v<0||+v>3){err='Enter a price ($/kWh) on every row.';break}
  if(b<=a){err=`End must be after start (${hl(a)} → ${hl(b)}).`;break}
  for(let i=a;i<b;i++){if(h[i]!=null){err=`Bands overlap at ${hl(i)}.`;break}h[i]=+v}if(err)break}
 if(!err&&h.includes(null))err=`Missing hours starting at ${hl(h.indexOf(null))}. Cover 12 AM → 12 AM.`;
 if(err){$('perr').textContent=err;return}
 const p=loadPrices();p[cur.id]={name:cur.name,hourly:h,entered:new Date().toISOString().slice(0,10),source:'manual (Tesla app/car)'};savePrices(p);$('dlg').close();if(last)go()};
$('pdel').onclick=()=>{const p=loadPrices();delete p[cur.id];savePrices(p);$('dlg').close();if(last)go()};
// ---- backup
$('exp').onclick=()=>{const b=new Blob([JSON.stringify({app:'EV Trip Planner',exported:new Date().toISOString(),prices:loadPrices(),trips:loadTrips()},null,1)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=`tesla-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
$('impb').onclick=()=>$('imp').click();
$('imp').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const j=JSON.parse(await f.text()),inc=j.prices||(j.app?{}:j);let n=0;const p=loadPrices();
 for(const[k,v]of Object.entries(inc))if(Array.isArray(v?.hourly)&&v.hourly.length==24&&v.hourly.every(x=>typeof x=='number')){p[k]=v;n++}
 savePrices(p);let nt=0;if(Array.isArray(j.trips)){const t=loadTrips();for(const x of j.trips)if(x&&x.name&&x.inputs){const i=t.findIndex(y=>y.id==x.id);if(i>=0)t[i]=x;else t.push(x);nt++}saveTrips(t)}alert(`Imported ${n} station price schedule(s) and ${nt} saved trip(s).`);if(last)go()}catch(x){alert('Could not read that file: '+x)}e.target.value=''};

// ---- saved trips (ttp_trips). last_stop is optional so older trips still open.
let lastPick=null,editingId=null,planKey=null;
const FIELDS=['s','d','rng','bat','kpm','buf','to','mx','dep','finto'],CHK=['fin'];
const loadTrips=()=>{const t=LS.get('ttp_trips',[]);return Array.isArray(t)?t:[]},saveTrips=t=>{LS.set('ttp_trips',t);renderTrips()};
function readInputs(){syncViaFromDom();const o={};FIELDS.forEach(k=>o[k]=$(k).value);CHK.forEach(k=>o[k]=!!$(k).checked);
 o.first_stop=firstSel?{id:firstSel.id,name:firstSel.name,lat:firstSel.lat,lon:firstSel.lon}:null;
 o.mid_stops=midPins.map(p=>({id:p.id,name:p.name,lat:p.lat,lon:p.lon}));
 o.avoid_stops=avoidIds.slice();
 o.last_stop=pinSel?{id:pinSel.id,name:pinSel.name,lat:pinSel.lat,lon:pinSel.lon}:null;
 o.all_networks=!!allNetworks;
 o.round_trip=!!($('round')&&$('round').checked);
 o.via_stops=viaStops.map(v=>({text:v.text,label:v.label||'',dwell:v.dwellText||'',chargeHere:!!v.chargeHere,chargeTo:+v.chargeTo||80,name:pick[viaKey(v.id)]&&pick[viaKey(v.id)].name,lat:pick[viaKey(v.id)]&&pick[viaKey(v.id)].lat,lon:pick[viaKey(v.id)]&&pick[viaKey(v.id)].lon}));
 o.charge_overrides=Object.entries(stopOverrides).filter(([,s])=>s&&s.mode==='pct'&&s.pct!=null).map(([id,s])=>({id:sid(id),pct:+s.pct}));
 o.leave_overrides=Object.entries(stopOverrides).filter(([,s])=>s&&s.mode==='leave'&&s.clock!=null).map(([id,s])=>({id:+id,leave:fh(s.clock)}));
 o.dep=depForSave(o.dep);return o}
function formKey(){return JSON.stringify(readInputs())}
const freshPlan=()=>!!(planKey&&planKey===formKey()&&last&&last.stops);
const geoOf=k=>{const p=pick[k];return p&&p.q==$(k).value?{lat:p.lat,lon:p.lon,name:p.name}:null};
function withIdeal(base){if(idealInfo&&idealInfo.leave){base.ideal_leave=idealInfo.leave;base.ideal_cost=idealInfo.cost;base.ideal_checked=true}return base}
function tripSummary(old){let base;if(freshPlan())base={saved:new Date().toISOString(),stops:last.stops.map(x=>x.name),total:last.total_cost??null,leave:last.dep!=null?ft(last.dep):null};
 else if(old&&old.summary)base={...old.summary,saved:new Date().toISOString()};
 else if(last&&last.stops)base={saved:new Date().toISOString(),stops:last.stops.map(x=>x.name),total:last.total_cost??null,leave:last.dep!=null?ft(last.dep):null};
 else base={saved:new Date().toISOString(),stops:[],total:null,leave:null};return withIdeal(base)}
function tripRecord(name,old){return {id:old?.id||Date.now().toString(36)+Math.random().toString(36).slice(2,6),name,inputs:readInputs(),
 geo:{s:geoOf('s'),d:geoOf('d'),vias:viaStops.map(v=>geoOf(viaKey(v.id))).filter(Boolean)},summary:tripSummary(old),created:old?.created||new Date().toISOString()}}
const defName=()=>{const mid=viaStops.map(v=>(v.text||'').split(',')[0].trim()).filter(Boolean);return [`${($('s').value||'Start').split(',')[0].trim()}`,...mid,`${($('d').value||'Destination').split(',')[0].trim()}`].join(' → ')}
function saveTrip(name){name=(name||'').trim()||defName();const t=loadTrips();const rec=tripRecord(name);t.unshift(rec);saveTrips(t);return rec}
function deleteTrip(id){const t=loadTrips().filter(x=>x.id!=id);saveTrips(t)}
function fillTrip(id){const x=loadTrips().find(y=>y.id==id);if(!x)return null;const v=x.inputs||{};
 carLock=true;FIELDS.forEach(k=>{if(v[k]!=null)$(k).value=k==='dep'?depForSave(v[k]):(k==='s'||k==='d'?homeLabel({name:v[k],lat:x.geo&&x.geo[k]&&x.geo[k].lat,lon:x.geo&&x.geo[k]&&x.geo[k].lon})||v[k]:v[k])});CHK.forEach(k=>{$(k).checked=!!v[k]});finUI();carLock=false;
 setTripsFolded(true);
 ['s','d'].forEach(k=>{$(k+'s').innerHTML='';const g=x.geo&&x.geo[k];if(g)pick[k]={...g,name:homeLabel(g)||g.name,q:$(k).value};else delete pick[k]});
 syncNonTesla(!!v.all_networks,true);
 if($('round'))$('round').checked=!!v.round_trip;
 viaStops=Array.isArray(v.via_stops)?v.via_stops.map((s,i)=>({id:'s'+i+Date.now().toString(36),text:homeLabel(s)||s.text||s.name||'',label:s.label||'',dwellText:s.dwell||'',dwell:parseDwell(s.dwell),chargeHere:s.chargeHere!=null?!!s.chargeHere:isHomePlace(s)||isHomePlace(s.text||s.name),chargeTo:s.chargeTo!=null?+s.chargeTo:80,chargeAuto:s.chargeHere==null})):[];
 renderViaStops();
 viaStops.forEach((stop,i)=>{const g=v.via_stops&&v.via_stops[i];if(g&&g.lat!=null)pick[viaKey(stop.id)]={lat:+g.lat,lon:+g.lon,name:homeLabel(g)||g.name||g.text,q:stop.text,query:stop.text}});
 if(v.first_stop&&v.first_stop.id!=null&&v.first_stop.name)selectFirst({...v.first_stop,id:sid(v.first_stop.id)});else clearFirst();
 if(v.last_stop&&v.last_stop.id!=null&&v.last_stop.name)selectPin({...v.last_stop,id:sid(v.last_stop.id)});else clearPin();
 midPins=Array.isArray(v.mid_stops)?v.mid_stops.filter(p=>p&&p.id!=null&&p.name).map(p=>({id:sid(p.id),name:p.name,lat:+p.lat,lon:+p.lon})):[];
 avoidIds=Array.isArray(v.avoid_stops)?v.avoid_stops.map(sid).filter(n=>n!=null&&n!==''):[];
 stopOverrides={};if(Array.isArray(v.charge_overrides))v.charge_overrides.forEach(c=>{if(c&&c.id!=null&&isFinite(+c.pct)&&+c.pct>=1&&+c.pct<=100)stopOverrides[String(c.id)]={mode:'pct',pct:Math.round(+c.pct)}});
 if(Array.isArray(v.leave_overrides))v.leave_overrides.forEach(c=>{const clock=c&&c.leave!=null?Planner.parseTime(c.leave):null;if(c&&c.id!=null&&clock!=null&&!isNaN(clock))stopOverrides[String(c.id)]={mode:'leave',clock}});
 scheduleIdeal(400);return x}
function startEdit(id){const x=fillTrip(id);if(!x)return;editingId=id;$('tname').value=x.name||'';$('editbar').hidden=false;
 last=null;planKey=null;$('save').hidden=true;$('out').innerHTML='';$('sum').innerHTML='';
 showMsg('Opened in the form. Change anything, tap Plan trip, then Save changes.',false);renderTrips();
 if($('editbar').scrollIntoView)$('editbar').scrollIntoView({block:'start'})}
function stopEdit(){editingId=null;$('editbar').hidden=true;writeCar(savedCar());viaStops=[];renderViaStops();if($('round'))$('round').checked=false;$('s').value='';try{sessionStorage.removeItem('ttp_start')}catch(e){}freshStart();rememberStart();showMsg('Stopped editing. Save trip will create a new one.',false);$('save').hidden=!(last&&last.stops);renderTrips()}
let flashId=null,flashWord='',flashSet=new Set();
function formatWhen(iso){if(!iso)return '';const d=new Date(iso);if(isNaN(+d))return String(iso).slice(0,16).replace('T',' ');
 return d.toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
function collapseAfterSave(id,word){editingId=null;$('editbar').hidden=true;$('out').innerHTML='';$('sum').innerHTML='';$('save').hidden=true;ensureMap();layer.clearLayers();last=null;flashSet=new Set();flashId=id;flashWord=word;writeCar(savedCar());viaStops=[];renderViaStops();if($('round'))$('round').checked=false;if($('dep'))$('dep').value='';$('s').value='';try{sessionStorage.removeItem('ttp_start')}catch(e){}freshStart();rememberStart();scheduleIdeal(400);renderTrips();setTripsFolded(true);
 const sc=$('tripsc');if(sc&&sc.scrollIntoView)sc.scrollIntoView({block:'start'})}
async function persistStops(){syncViaFromDom();if(!viaStops.length)return;await resolveVias();
 const places=loadPlaces();let ch=false;viaStops.forEach(v=>{if(!v.label)return;const loc=pick[viaKey(v.id)];if(!loc)return;
  const row=places.saved.find(x=>x.label===v.label);if(row&&(row.name!==loc.name||+row.lat!==+loc.lat||+row.lon!==+loc.lon)){row.name=loc.name;row.lat=+loc.lat;row.lon=+loc.lon;ch=true}});
 if(ch)savePlaces(places)}
async function saveChanges(){if(!editingId)return;const t=loadTrips(),i=t.findIndex(x=>x.id==editingId);
 if(i<0){showMsg('That saved trip is no longer on this phone. Use Save as new trip.',true);return}
 try{await persistStops()}catch(e){showMsg(String(e),true);return}
 const name=($('tname').value||'').trim()||t[i].name||defName();
 const rec=tripRecord(name,t[i]);t[i]=rec;saveTrips(t);collapseAfterSave(rec.id,'Updated')}
async function saveAsNew(){const base=($('tname').value||'').trim()||defName(),orig=editingId&&loadTrips().find(x=>x.id==editingId);
 try{await persistStops()}catch(e){showMsg(String(e),true);return}
 const n=prompt('Name the new trip',orig&&orig.name===base?base+' copy':base);if(n===null)return;const rec=saveTrip(n);collapseAfterSave(rec.id,'Saved')}
const FOLDKEY='ttp_trips_folded';
function tripsAreFolded(){return LS.get(FOLDKEY,true)!==false}
function setTripsFolded(folded,persist){folded=!!folded;
 if($('trips'))$('trips').hidden=folded;
 if($('tripsfold'))$('tripsfold').hidden=folded;
 if($('tripsbtn')){$('tripsbtn').setAttribute('aria-expanded',folded?'false':'true');
  const chev=$('tripsbtn').querySelector('.chev');if(chev)chev.textContent=folded?'▸':'▾';
  if($('tripsword'))$('tripsword').textContent=folded?'Show':'Hide'}
 if(persist!==false)LS.set(FOLDKEY,folded)}
if($('tripsbtn'))$('tripsbtn').onclick=()=>setTripsFolded(!tripsAreFolded());
if($('tripsfold'))$('tripsfold').onclick=()=>setTripsFolded(true);
function renderTrips(){const t=loadTrips(),el=$('trips');$('tcount').textContent=t.length?`(${t.length})`:'';
 if(!t.length){el.innerHTML='<div class="muted">No saved trips yet. Plan a trip, then tap Save trip.</div>';return}
 el.innerHTML=t.map(x=>{const s=x.summary||{};const pin=x.inputs&&x.inputs.last_stop&&x.inputs.last_stop.name;const first=x.inputs&&x.inputs.first_stop&&x.inputs.first_stop.name;
  const badge=(x.id===flashId||flashSet.has(x.id))?`<span class="flash">${esc(flashWord)}</span> `:'';
  const from=homeLabel(x.geo&&x.geo.s)||homeLabel(x.inputs&&x.inputs.s)||(x.geo&&x.geo.s&&x.geo.s.name)||(x.inputs&&x.inputs.s)||'',to=homeLabel(x.geo&&x.geo.d)||homeLabel(x.inputs&&x.inputs.d)||(x.geo&&x.geo.d&&x.geo.d.name)||(x.inputs&&x.inputs.d)||'';
  const vias=(x.inputs&&x.inputs.via_stops||[]).map(s=>(s.text||s.name||'').split(',')[0].trim()).filter(Boolean);
  const ideal=s.ideal_leave?`<br>Ideal start: ${esc(s.ideal_leave)}${s.ideal_cost!=null?' · est. $'+(+s.ideal_cost).toFixed(2):''}`:'';
  return `<div class="trip${x.id===editingId?' on':''}${(x.id===flashId||flashSet.has(x.id))?' flashrow':''}" data-trip="${x.id}"><b>${esc(x.name)}</b><div class="muted">${badge}${from||to?esc([from||'Start',...vias,to||'Destination'].join(' → '))+'<br>':''}${s.leave?'Leave '+esc(s.leave)+' · ':''}${s.total!=null?'est. $'+(+s.total).toFixed(2)+' · ':''}${(s.stops||[]).length} stop(s)${(s.stops||[]).length?': '+esc(s.stops.map(n=>n.split(',')[0]).join(' → ')):''}${first?`<br>First stop: ${esc(first)}`:''}${pin?`<br>Last stop: ${esc(pin)}`:''}${ideal}<br>${esc(formatWhen(s.saved))}</div>
  <div class="tacts"><button type="button" class="usenew" data-t="use" data-tid="${x.id}">Use for new trip</button><button type="button" class="sm" data-t="edit" data-tid="${x.id}">Edit</button><button type="button" class="sm del" data-t="del" data-tid="${x.id}">Delete</button></div></div>`}).join('')}
function useTripForNew(id){const x=fillTrip(id);if(!x)return;
 editingId=null;$('editbar').hidden=true;if($('dep'))$('dep').value='';
 last=null;planKey=null;$('save').hidden=true;$('out').innerHTML='';$('sum').innerHTML='';
 setTripsFolded(true);renderTrips();
 showMsg('Copied into a new trip. Pick a start date and time, then Plan trip. Saving creates a new trip and leaves the original unchanged.',false);
 const form=$('s');if(form&&form.scrollIntoView)form.scrollIntoView({block:'start'})}
$('trips').addEventListener('click',e=>{const b=e.target.closest('button[data-tid]');if(!b)return;const id=b.dataset.tid,x=loadTrips().find(y=>y.id==id);if(!x)return;
 if(b.dataset.t=='use')useTripForNew(id);
 else if(b.dataset.t=='edit')startEdit(id);
 else if(b.dataset.t=='del'){if(confirm(`Delete saved trip "${x.name}"?`)){deleteTrip(id);if(editingId==id)stopEdit()}}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;
 if(b.dataset.act==='save')saveChanges();else if(b.dataset.act==='saveas')saveAsNew();else if(b.dataset.act==='cancel')stopEdit()});
$('save').onclick=async()=>{if(editingId){saveChanges();return}try{await persistStops()}catch(e){showMsg(String(e),true);return}const n=prompt('Name this trip',defName());if(n===null)return;const rec=saveTrip(n);collapseAfterSave(rec.id,'Saved')};
$('rev').onclick=()=>{syncViaFromDom();const a=$('s').value;$('s').value=$('d').value;$('d').value=a;const ps=pick.s;pick.s=pick.d;pick.d=ps;['s','d'].forEach(k=>{if(!pick[k])delete pick[k];$(k+'s').innerHTML=''});
 const old=viaStops.map(v=>({...v,pick:pick[viaKey(v.id)]}));viaStops=old.slice().reverse();
 const next={};viaStops.forEach((v,i)=>{if(old[old.length-1-i].pick)next[viaKey(v.id)]={...old[old.length-1-i].pick,q:v.text}});
 old.forEach(v=>delete pick[viaKey(v.id)]);Object.assign(pick,next);renderViaStops();if($('round'))$('round').checked=false;scheduleIdeal(400)};
const FACTORY={rng:'300',bat:'90',kpm:'0.30',buf:'10',to:'80',mx:'90',finto:'80',fin:false};
const CAR_NUM=['rng','bat','kpm','buf','to','mx','finto'];
let carLock=false;
function readCar(){const o={};CAR_NUM.forEach(k=>o[k]=$(k).value);o.fin=!!$('fin').checked;return o}
function writeCar(d){carLock=true;CAR_NUM.forEach(k=>{if(d&&d[k]!=null)$(k).value=d[k]});if(d&&d.fin!=null)$('fin').checked=!!d.fin;finUI();carLock=false}
function savedCar(){const d=LS.get('ttp_defaults',null);return d&&typeof d==='object'?d:FACTORY}
function showDef(text){$('defmsg').textContent=text;$('defnote').hidden=false}
function persistCar(){if(carLock)return;LS.set('ttp_defaults',readCar());showDef('Saved as default');scheduleIdeal()}
async function viasFromSaved(v){const out=[];for(const s of (v&&v.via_stops)||[]){const chargeHere=s&&s.chargeHere!=null?!!s.chargeHere:isHomePlace(s)||isHomePlace(s&&(s.text||s.name)),chargeTo=s&&s.chargeTo!=null?+s.chargeTo:80;if(s&&s.lat!=null&&s.lon!=null){out.push({name:s.name||s.text,lat:+s.lat,lon:+s.lon,dwell:parseDwell(s.dwell),chargeHere,chargeTo});continue}
  const q=s&&(s.text||s.name);if(!q)continue;const g=await geocode(q);if(g[0])out.push({name:homeLabel(g[0])||g[0].name,lat:g[0].lat,lon:g[0].lon,dwell:parseDwell(s.dwell),chargeHere:s.chargeHere!=null?!!s.chargeHere:isHomePlace(g[0]),chargeTo})}return out}
function locksFromSaved(v){const map={};v=v||{};
 if(Array.isArray(v.charge_overrides))v.charge_overrides.forEach(c=>{if(c&&c.id!=null&&isFinite(+c.pct)&&+c.pct>=1&&+c.pct<=100)map[c.id]={id:sid(c.id),target:Math.round(+c.pct)}});
 if(Array.isArray(v.leave_overrides))v.leave_overrides.forEach(c=>{const clock=c&&c.leave!=null?Planner.parseTime(c.leave):NaN;if(c&&c.id!=null&&clock!=null&&!isNaN(clock))map[c.id]={id:sid(c.id),leaveClock:clock}});
 return Object.values(map)}
function openApply(){const trips=loadTrips();$('applymsg').textContent='';$('applyall').checked=false;
 if(!trips.length){$('applylist').innerHTML='<div class="muted">No saved trips yet. New trips already use these settings.</div>';$('applyallrow').hidden=true;$('applygo').hidden=true}
 else{$('applyallrow').hidden=false;$('applygo').hidden=false;$('applylist').innerHTML=trips.map(t=>`<label class="chk"><input type="checkbox" class="applyone" value="${esc(t.id)}"> ${esc(t.name)}</label>`).join('')}
 $('applydlg').showModal()}
async function applyToTrips(ids){const settings=readCar(),t=loadTrips(),fail=[];let n=0;
 $('applymsg').textContent='Updating…';$('applygo').disabled=true;
 for(const id of ids){const i=t.findIndex(x=>x.id===id);if(i<0)continue;const rec=t[i],v={...(rec.inputs||{})};
  CAR_NUM.forEach(k=>{if(settings[k]!=null)v[k]=settings[k]});v.fin=!!settings.fin;
  let start=rec.geo&&rec.geo.s,dest=rec.geo&&rec.geo.d;
  try{if(!start&&v.s){const g=await geocode(v.s);start=g[0]}if(!dest&&v.d){const g=await geocode(v.d);dest=g[0]}
   if(!start||!dest)throw 'Missing start or destination';
   const vias=await viasFromSaved(v);
   const r=await plan({start,dest,vias,range:v.rng,battery:v.bat,kwh_per_mile:v.kpm,buffer:v.buf,charge_to:v.to,max_charge:v.mx,finish:!!v.fin,finish_to:v.finto,depart_hour:(v.dep||'').trim(),pin:v.last_stop,first:v.first_stop,mids:v.mid_stops||[],avoid:v.avoid_stops||[],locks:locksFromSaved(v)});
   const summary={...(rec.summary||{}),saved:new Date().toISOString()};
   if(r&&r.stops){summary.stops=r.stops.map(s=>s.name);summary.total=r.total_cost??null;summary.leave=r.dep!=null?fh(r.dep):null}
   else{fail.push(rec.name+': '+(r&&r.error||'could not replan'))}
   t[i]={...rec,inputs:v,geo:{s:start,d:dest},summary}}
  catch(e){fail.push(rec.name+': '+e);v.fin=!!settings.fin;t[i]={...rec,inputs:v,summary:{...(rec.summary||{}),saved:new Date().toISOString()}}}
  n++}
 saveTrips(t);$('applygo').disabled=false;$('applydlg').close();
 flashId=null;flashWord='Updated';flashSet=new Set(ids);renderTrips();
 const sc=$('tripsc');if(sc&&sc.scrollIntoView)sc.scrollIntoView({block:'start'});
 showMsg(fail.length?`Updated ${n} saved trip${n===1?'':'s'}. ${fail.length} could not be replanned.`:`Updated ${n} saved trip${n===1?'':'s'}.`,!!fail.length)}
CAR_NUM.forEach(id=>$(id).addEventListener('change',persistCar));
$('fin').addEventListener('change',()=>{finUI();persistCar()});
$('resetdefs').onclick=()=>{writeCar(FACTORY);LS.set('ttp_defaults',{...FACTORY});showDef('Factory defaults restored')};
$('applyform').onsubmit=e=>e.preventDefault();
$('applyopen').onclick=openApply;
$('applycancel').onclick=()=>$('applydlg').close();
$('applyall').onchange=()=>{document.querySelectorAll('.applyone').forEach(c=>{c.checked=$('applyall').checked})};
$('applylist').addEventListener('change',e=>{if(!e.target.classList.contains('applyone'))return;const all=[...document.querySelectorAll('.applyone')];$('applyall').checked=all.length>0&&all.every(c=>c.checked)});
$('applygo').onclick=()=>{const ids=[...document.querySelectorAll('.applyone')].filter(c=>c.checked).map(c=>c.value);
 if(!ids.length){$('applymsg').textContent='Choose at least one saved trip.';return}applyToTrips(ids)};
function migrateHomeLabels(){loadPlaces();rewriteGeoCache();
 const trips=LS.get('ttp_trips',[]);if(!Array.isArray(trips))return;let ch=false;
 trips.forEach(t=>{if(!t)return;const v=t.inputs||(t.inputs={}),g=t.geo||(t.geo={});
  ['s','d'].forEach(k=>{const geo=g[k],label=homeLabel(geo&&geo.name?geo:{name:v[k],lat:geo&&geo.lat,lon:geo&&geo.lon});
   if(label===HOME_LABEL){if(v[k]!==HOME_LABEL){v[k]=HOME_LABEL;ch=true}if(geo&&geo.name!==HOME_LABEL){geo.name=HOME_LABEL;ch=true}}});
  (v.via_stops||[]).forEach(stop=>{if(stop&&homeLabel(stop)===HOME_LABEL){if(stop.name!==HOME_LABEL){stop.name=HOME_LABEL;ch=true}if(stop.text&&stop.text!==HOME_LABEL){stop.text=HOME_LABEL;ch=true}}});
  (g.vias||[]).forEach(stop=>{if(stop&&homeLabel(stop)===HOME_LABEL&&stop.name!==HOME_LABEL){stop.name=HOME_LABEL;ch=true}});
  if(t.name&&/garzota|rancho santa clarita|22966/i.test(t.name)){const next=t.name.replace(/22966,? Garzota Drive, Rancho Santa Clarita.*?(?=\s*→|$)/ig,HOME_LABEL).replace(/Rancho Santa Clarita/ig,'Valencia');if(next!==t.name){t.name=next;ch=true}}});
 if(ch)LS.set('ttp_trips',trips);
 rewriteGeoCache()}
writeCar(savedCar());
syncNonTesla(!!LS.get(NETKEY,false),false);
migrateHomeLabels();
renderPlaces();if(!P.get('s'))restoreStart();if(!P.get('s'))freshStart();
if($('s')&&isHomePlace($('s').value))$('s').value=HOME_LABEL;
if($('d')&&isHomePlace($('d').value))$('d').value=HOME_LABEL;
renderTrips();setTripsFolded(tripsAreFolded(),false);renderSavedStations();setSavedFolded(true);
let clickAudio=null;
function pressTarget(el){return el&&el.closest&&el.closest('button, summary, label.chk')}
function playClick(){try{
 if(navigator.audioSession)navigator.audioSession.type='ambient';
 const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
 clickAudio=clickAudio||new AC();if(clickAudio.state==='suspended')clickAudio.resume();
 const t=clickAudio.currentTime,osc=clickAudio.createOscillator(),gain=clickAudio.createGain();
 osc.type='triangle';osc.frequency.setValueAtTime(1180,t);gain.gain.setValueAtTime(0.07,t);gain.gain.exponentialRampToValueAtTime(0.0001,t+0.05);
 osc.connect(gain);gain.connect(clickAudio.destination);osc.start(t);osc.stop(t+0.055)}catch{}}
document.addEventListener('pointerdown',e=>{const t=pressTarget(e.target);if(!t||t.disabled)return;t.classList.add('pressed');playClick()});
['pointerup','pointercancel','pointerleave'].forEach(ev=>document.addEventListener(ev,()=>document.querySelectorAll('.pressed').forEach(el=>el.classList.remove('pressed'))));
applyPricePush();showCount();
boot=false;
function afterFirstPaint(fn){requestAnimationFrame(()=>requestAnimationFrame(fn))}
afterFirstPaint(()=>{ensureMap();loadHist();loadSites().then(()=>{refreshSitesDaily();if(P.get('auto'))go()})});
