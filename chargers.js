// Route charger search + pricing parser. No DOM. Used by app.js; testable in node.
(function(G){
const NET_EST={
 'electrify america':{rate:0.56,label:'Electrify America typical'},
 'electrify canada':{rate:0.50,label:'Electrify Canada typical'},
 'evgo':{rate:0.49,label:'EVgo typical'},
 'evgo network':{rate:0.49,label:'EVgo typical'},
 'ionna':{rate:0.45,label:'IONNA typical'},
 'rivian':{rate:0.45,label:'Rivian Adventure Network typical'},
 'rivian adventure network':{rate:0.45,label:'Rivian Adventure Network typical'},
 'blink':{rate:0.49,label:'Blink typical'},
 'blink charging':{rate:0.49,label:'Blink typical'},
 'blink network':{rate:0.49,label:'Blink typical'},
 'shell recharge':{rate:0.50,label:'Shell Recharge typical'},
 'shell':{rate:0.50,label:'Shell Recharge typical'},
 'pilot':{rate:0.55,label:'Pilot Flying J typical'},
 'pilot flying j':{rate:0.55,label:'Pilot Flying J typical'},
 'flying j':{rate:0.55,label:'Pilot Flying J typical'},
 'tesla':{rate:0.42,label:'Tesla Supercharger typical'}
};
const UA_NOTE='Tesla Trip Planner';
function hav(a,b){const R=Math.PI/180,la1=a[0]*R,la2=b[0]*R,h=Math.sin((la2-la1)/2)**2+Math.cos(la1)*Math.cos(la2)*Math.sin((b[1]-a[1])*R/2)**2;return 2*3958.8*Math.asin(Math.sqrt(h))}
function money(n){return '$'+(+n).toFixed(2)}
function netKey(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function prettyNet(s){const k=String(s||'').replace(/_/g,' ').trim();if(!k)return '';
 const map={'rivian adventure':'Rivian Adventure Network','shell recharge':'Shell Recharge','evgo network':'EVgo','chargepoint network':'ChargePoint','blink network':'Blink','non networked':'Independent','tesla destination':'Tesla Destination'};
 const key=k.toLowerCase();return map[key]||k.replace(/\b\w/g,c=>c.toUpperCase())}
function isTeslaNet(s){const k=netKey(s);return /\btesla\b/.test(k)||k==='supercharger'||k==='nacs'}
function networkEstimate(network){const k=netKey(network);if(!k)return null;if(NET_EST[k])return NET_EST[k];
 for(const [name,est] of Object.entries(NET_EST))if(k.includes(name)||name.includes(k))return est;return null}
function parseClock(tok){tok=String(tok||'').trim().toLowerCase().replace(/\./g,'');
 if(!tok)return null;if(tok==='midnight'||tok==='12am'||tok==='12 am')return 0;if(tok==='noon'||tok==='12pm'||tok==='12 pm')return 12;
 const m=tok.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/);if(!m)return null;let h=+m[1],mi=+(m[2]||0);const ap=m[3];
 if(mi>59)return null;if(ap){if(h<1||h>12)return null;h=h%12+(ap[0]==='p'?12:0)}else if(h>23)return null;return h+mi/60}
function fillHours(hourly,a,b,rate){if(a==null||b==null||rate==null)return;a=((a%24)+24)%24;if(Math.abs(b-24)<1e-9||Math.abs(b)<1e-9&&a>0)b=24;else b=((b%24)+24)%24;
 if(Math.abs(a-b)<1e-9){for(let i=0;i<24;i++)hourly[i]=rate;return}
 if(a<b){for(let i=Math.floor(a);i<b&&i<24;i++)hourly[i]=rate}
 else{for(let i=Math.floor(a);i<24;i++)hourly[i]=rate;for(let i=0;i<b;i++)hourly[i]=rate}}
function parsePricing(input,kw){
 const raw=input==null?'':String(typeof input==='object'?(input.text||input.raw||''):input).trim();
 const obj=input&&typeof input==='object'?input:null;
 const out={raw:raw||(obj&&obj.text)||'',rate:null,rateMin:null,rateMax:null,free:false,perMin:null,sessionFee:null,hourly:null,kind:'unlisted',parsed:false};
 if(obj){
  if(obj.kind==='free'||obj.free){out.free=true;out.rate=0;out.kind='reported';out.parsed=true}
  if(obj.per_kwh_min!=null&&isFinite(+obj.per_kwh_min)){out.rateMin=+obj.per_kwh_min;out.rate=+obj.per_kwh_min;out.parsed=true;out.kind='reported'}
  if(obj.per_kwh_max!=null&&isFinite(+obj.per_kwh_max)){out.rateMax=+obj.per_kwh_max;if(out.rate==null)out.rate=+obj.per_kwh_max;out.parsed=true;out.kind='reported'}
  if(obj.per_kwh!=null&&isFinite(+obj.per_kwh)){out.rate=+obj.per_kwh;out.parsed=true;out.kind='reported'}
  if(obj.per_minute!=null&&isFinite(+obj.per_minute))out.perMin=+obj.per_minute;
  if(obj.session_fee!=null&&isFinite(+obj.session_fee))out.sessionFee=+obj.session_fee;
  if(!out.raw&&obj.text)out.raw=String(obj.text);
 }
 const t=(out.raw||raw||'').replace(/\u00a0/g,' ').trim();
 if(!t&&out.parsed){if(out.perMin!=null&&out.rate==null)convertMin(out,kw);return out}
 if(!t)return out;
 const low=t.toLowerCase();
 if(/^(free|no charge|\$0(?:\.0+)?(?:\s*\/\s*kwh)?)$/i.test(t.trim())||/\bfree\b/.test(low)&&!/\$\s*[1-9]/.test(t)){out.free=true;out.rate=0;out.kind='reported';out.parsed=true;return out}
 const hourly=Array(24).fill(null);let tou=false;
 const win=/(?:off[-\s]?peak|on[-\s]?peak|peak|overnight)?[^$0-9]{0,24}(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|to)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*[:\-]?\s*\$?\s*(\d+(?:\.\d+)?)\s*(?:\/\s*kwh|per\s*kwh|¢|cents?)?/gi;
 let m;while((m=win.exec(t))){const a=parseClock(m[1]),b=parseClock(m[2]);let r=+m[3];if(/¢|cent/i.test(m[0])&&r>3)r=r/100;if(a==null||b==null||!isFinite(r))continue;fillHours(hourly,a,b,r);tou=true}
 if(tou){const known=hourly.filter(x=>x!=null);if(known.length){out.hourly=hourly;out.rate=Math.min(...known);out.rateMin=out.rate;out.rateMax=Math.max(...known);out.kind='reported';out.parsed=true}}
 const kwhs=[...t.matchAll(/\$?\s*(\d+(?:\.\d+)?)\s*(?:\/\s*kwh|per\s*kwh|usd\s*\/\s*kwh)/gi)].map(x=>+x[1]).filter(n=>n>=0&&n<3);
 const bare=[...t.matchAll(/(?:^|[^\d])(0?\.\d{2,3})\s*\/\s*kwh/gi)].map(x=>+x[1]).filter(n=>n>=0&&n<3);
 const allk=kwhs.concat(bare);
 if(allk.length){const mn=Math.min(...allk),mx=Math.max(...allk);if(out.rate==null||mn<out.rate)out.rate=mn;out.rateMin=out.rateMin==null?mn:Math.min(out.rateMin,mn);out.rateMax=out.rateMax==null?mx:Math.max(out.rateMax,mx);out.kind='reported';out.parsed=true}
 const mins=[...t.matchAll(/\$\s*(\d+(?:\.\d+)?)\s*(?:\/\s*min|per\s*min(?:ute)?)/gi)].map(x=>+x[1]).filter(n=>n>=0&&n<5);
 if(mins.length){out.perMin=Math.min(...mins);out.parsed=true;out.kind='reported'}
 const sess=t.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:session|\/\s*session|start(?:ing)? fee)/i);if(sess){out.sessionFee=+sess[1];out.parsed=true}
 if(out.rate==null&&out.perMin!=null)convertMin(out,kw);
 if(out.rate==null&&/^\$?\s*0(?:\.0+)?$/.test(t)){out.free=true;out.rate=0;out.kind='reported';out.parsed=true}
 return out}
function convertMin(out,kw){const p=Math.min(Math.max(+kw||50,20),50);out.rate=+((out.perMin*60)/p).toFixed(3);out.convertedFromMin=true;out.kind='reported';out.parsed=true}
function cheapestHourly(hourly){if(!Array.isArray(hourly))return null;const k=hourly.filter(x=>x!=null&&isFinite(+x));return k.length?Math.min(...k):null}
function resolvePrice(st,saved,builtin){
 const tesla=!!st.tesla;
 if(saved&&Array.isArray(saved.hourly)){const r=cheapestHourly(saved.hourly);if(r!=null)return {source:'saved',badge:'Saved',rate:r,hourly:saved.hourly,raw:st.rawPrice||'',est:false,label:money(r)+'/kWh'}}
 if(tesla&&builtin&&Array.isArray(builtin.hourly)){const r=cheapestHourly(builtin.hourly);if(r!=null)return {source:'saved',badge:'Saved',rate:r,hourly:builtin.hourly,raw:st.rawPrice||'',est:false,label:money(r)+'/kWh',builtin:true}}
 const parsed=st.parsed||parsePricing(st.priceObj||st.rawPrice,st.kw);
 if(parsed.parsed&&parsed.rate!=null){const label=(parsed.free?'Free':((parsed.convertedFromMin?'~':'')+money(parsed.rate)+'/kWh'))+(parsed.rateMax!=null&&parsed.rateMin!=null&&parsed.rateMax-parsed.rateMin>0.009?'–'+money(parsed.rateMax):'');
  return {source:'reported',badge:'Reported',rate:parsed.rate,hourly:parsed.hourly,raw:parsed.raw||st.rawPrice||'',est:!!parsed.convertedFromMin,label,parsed}}
 const est=networkEstimate(st.network||st.networkName);
 if(est)return {source:'estimate',badge:'Est. network',rate:est.rate,hourly:null,raw:st.rawPrice||parsed.raw||'',est:true,label:'Est. ~'+money(est.rate)+'/kWh ('+est.label+')'};
 return {source:'unlisted',badge:'Unlisted',rate:null,hourly:null,raw:st.rawPrice||parsed.raw||'',est:true,label:'Rate not listed'}}
function connectorsOf(st){const c=st.connectors||st.standards||[];return (Array.isArray(c)?c:[c]).map(x=>String(x||'').toUpperCase())}
function hasNacs(st){return connectorsOf(st).some(x=>/NACS|TESLA|J3400/.test(x))||!!st.tesla}
function hasCcs(st){return connectorsOf(st).some(x=>/CCS|J1772COMBO|TYPE2_COMBO|CCS1|CCS2/.test(x))}
function ccsAdapterNeeded(st){return !st.tesla&&hasCcs(st)&&!hasNacs(st)}
function isDcFast(st){if(/destination/i.test(st.name||''))return false;if(st.dcFast)return true;
 const c=connectorsOf(st),ccs=c.some(x=>/CCS|CHADEMO|J1772COMBO|NACS|TESLA/.test(x));
 if(ccs&&(+st.kw||0)>=70)return true;if(c.some(x=>/CCS|CHADEMO|J1772COMBO/.test(x))&&(+st.kw||0)>=40)return true;
 return (+st.kw||0)>=100}
function stationKey(st){return String(st.id)}
function nearSame(a,b){return hav([a.lat,a.lon],[b.lat,b.lon])<0.18}
function mergeStations(list){const out=[];
 for(const s of list){if(!s||!isFinite(+s.lat)||!isFinite(+s.lon))continue;
  const hit=out.find(x=>(x.tesla&&s.tesla&&String(x.id)===String(s.id))||(nearSame(x,s)&&(netKey(x.network)===netKey(s.network)||(x.tesla&&s.tesla)||String(x.name).toLowerCase()===String(s.name).toLowerCase())));
  if(!hit){out.push({...s});continue}
  if(s.tesla&&!hit.tesla){hit.tesla=true;hit.id=s.id}
  if((s.rawPrice||s.priceObj)&&!(hit.rawPrice||hit.priceObj)){hit.rawPrice=s.rawPrice;hit.priceObj=s.priceObj}
  if(s.parsed&&s.parsed.parsed&&!(hit.parsed&&hit.parsed.parsed))hit.parsed=s.parsed;
  if((+s.kw||0)>(+hit.kw||0))hit.kw=s.kw;
  if(s.connectors&&(!hit.connectors||s.connectors.length>hit.connectors.length))hit.connectors=s.connectors;
  if(s.street&&!hit.street){hit.street=s.street;hit.city=s.city;hit.state=s.state;hit.zip=s.zip}
  if(s.source&&hit.source&&hit.source.indexOf(s.source)<0)hit.source+='+'+s.source;
  if(s.teslaId&&!hit.teslaId)hit.teslaId=s.teslaId}
 return out}
function sampleRoute(pts,cum,every){every=every||14;if(!pts||!pts.length)return [];const out=[{lat:pts[0][0],lon:pts[0][1],mile:0}];let next=every;
 for(let i=1;i<pts.length;i++){const m=cum?cum[i]:null;if(m==null)continue;if(m+1e-6>=next){out.push({lat:pts[i][0],lon:pts[i][1],mile:m});next+=every}}
 const last=pts[pts.length-1];if(hav([out[out.length-1].lat,out[out.length-1].lon],last)>2)out.push({lat:last[0],lon:last[1],mile:cum?cum[cum.length-1]:0});
 return out}
function simplifyLine(pts,maxPts){maxPts=maxPts||80;if(!pts||pts.length<=maxPts)return pts||[];const step=Math.ceil(pts.length/maxPts),out=[];
 for(let i=0;i<pts.length;i+=step)out.push(pts[i]);const last=pts[pts.length-1];if(out[out.length-1]!==last)out.push(last);return out}
function wktLine(pts){return 'LINESTRING('+simplifyLine(pts,70).map(p=>p[1]+' '+p[0]).join(', ')+')'}
function snapAlong(pts,cum,lat,lon){const k=Math.cos(lat*Math.PI/180);let bi=0,bd=1e18;pts.forEach((q,i)=>{const v=(q[0]-lat)**2+((q[1]-lon)*k)**2;if(v<bd){bd=v;bi=i}});
 return {off:hav(pts[bi],[lat,lon]),mile:cum[bi]}}
function attachRoute(stations,pts,cum,maxOff){maxOff=maxOff==null?8:maxOff;const out=[];
 for(const s of stations){const sn=snapAlong(pts,cum,s.lat,s.lon);if(sn.off>maxOff)continue;out.push({...s,off:+sn.off.toFixed(1),mile:+(sn.mile+sn.off).toFixed(1)})}
 return out}
function sessionKwh(o){const cap=(+o.range||300)*(+o.kpm||0.3),from=Math.max(+o.buffer||10,10),to=Math.min(100,+o.chargeTo||80);return Math.max(0,(to-from)/100*cap)}
function arrivalAt(st,o){const speed=Math.max(+o.speed||65,30),dep=+o.dep||0,batt=+o.battery||90,rng=+o.range||300;
 const used=Math.max(0,st.mile||0)/rng*100,arr=batt-used;return {eta:dep+(st.mile||0)/speed,arrive:arr}}
function rankStations(stations,o){o=o||{};const kwh=sessionKwh(o);
 const rows=(stations||[]).map(st=>{const price=st.priceInfo||resolvePrice(st,st.saved,st.builtin);const arr=arrivalAt(st,o);
  const rate=price.rate,cost=rate==null?null:+(kwh*rate+(st.parsed&&st.parsed.sessionFee||0)).toFixed(2);
  let warn=null;if(price.hourly){const H=Math.floor(((arr.eta%24)+24)%24),cheap=cheapestHourly(price.hourly);if(cheap!=null&&price.hourly[H]!=null&&price.hourly[H]>cheap+0.02)warn='Arrives outside the cheapest window. Price may be higher.'}
  return {...st,priceInfo:price,rate,stopCost:cost,kwhNeeded:+kwh.toFixed(1),eta:arr.eta,arriveEst:arr.arrive,warn,ccsAdapter:ccsAdapterNeeded(st),tesla:!!st.tesla}});
 const mode=o.sort||'cheap';
 rows.sort((a,b)=>{if(mode==='route')return (a.mile||0)-(b.mile||0)||((a.rate==null)-(b.rate==null))||((a.rate??9)-(b.rate??9));
  return ((a.rate==null)-(b.rate==null))||((a.rate??9)-(b.rate??9))||((a.stopCost??9e9)-(b.stopCost??9e9))||(a.off||0)-(b.off||0)||(a.mile||0)-(b.mile||0)});
 return rows}
function filterNetwork(stations,mode){if(mode==='tesla')return stations.filter(s=>s.tesla);if(mode==='nontesla')return stations.filter(s=>!s.tesla);return stations.slice()}
function fromNlr(s){const tesla=isTeslaNet(s.ev_network)||/tesla|supercharger/i.test(s.station_name||'');
 const connectors=s.ev_connector_types||[];const dc=+(s.ev_dc_fast_num||0);
 const kwGuess=dc?(tesla?250:150):null;
 return {id:'nlr:'+s.id,nlrId:s.id,name:s.station_name,lat:+s.latitude,lon:+s.longitude,street:s.street_address||'',city:s.city||'',state:s.state||'',zip:s.zip||'',
  kw:kwGuess,stalls:dc||s.ev_level2_evse_num||null,network:s.ev_network||'',networkName:s.ev_network||'',connectors,rawPrice:s.ev_pricing||'',
  tesla,dcFast:dc>0,source:'nlr',parsed:parsePricing(s.ev_pricing,kwGuess)}}
function fromChargeAlong(s,detail){const site=detail&&detail.site?detail.site:s;const tesla=isTeslaNet(site.network_name||site.network)||/tesla|supercharger/i.test(site.name||'');
 const cost=site.cost||null;const raw=cost&&cost.text?cost.text:(site.cost_kind==='free'?'Free':'');
 return {id:'nt:ca:'+site.public_id,caId:site.public_id,name:site.name,lat:+site.lat,lon:+site.lng,street:site.address||'',city:'',state:'',zip:'',
  kw:site.max_kw||null,stalls:site.plugs||null,network:site.network_name||site.network||'',networkName:site.network_name||site.network||'',
  connectors:site.standards||[],rawPrice:raw,priceObj:cost,tesla,dcFast:(site.max_kw||0)>=50||site.speed==='fast'||site.speed==='ultra-fast',
  source:'chargealong',parsed:parsePricing(cost||raw,site.max_kw)}}
function fromOsm(el){const t=el.tags||{};const lat=el.lat||(el.center&&el.center.lat),lon=el.lon||(el.center&&el.center.lon);
 const network=t.network||t.operator||t.brand||'';const tesla=isTeslaNet(network)||/tesla|supercharger/i.test(t.name||t.brand||'');
 const connectors=[];if(t['socket:nacs']||t['socket:tesla_supercharger']||t['socket:tesla_standard'])connectors.push('NACS');
 if(t['socket:type2_combo']||t['socket:type1_combo'])connectors.push('CCS');if(t['socket:chademo'])connectors.push('CHADEMO');
 const kw=parseFloat(t['socket:nacs:output']||t['socket:type2_combo:output']||t['socket:type1_combo:output']||t.maxpower||t.capacity)||null;
 const raw=t.charge||t['fee:conditional']||t.fee||'';
 return {id:'nt:osm:'+(el.type||'n')+el.id,name:t.name||t.brand||network||'Charging station',lat:+lat,lon:+lon,street:[t['addr:housenumber'],t['addr:street']].filter(Boolean).join(' '),
  city:t['addr:city']||'',state:t['addr:state']||'',zip:t['addr:postcode']||'',kw,stalls:t.capacity?+t.capacity:null,network,networkName:network,connectors,
  rawPrice:raw==='yes'?'':raw==='no'?'Free':raw,tesla,dcFast:connectors.includes('CCS')||connectors.includes('NACS')||connectors.includes('CHADEMO')||(kw||0)>=50,
  source:'osm',parsed:parsePricing(raw==='no'?'Free':raw,kw),teslaId:t['ref:supercharge_info']?+t['ref:supercharge_info']:null}}
function fromTeslaSite(s,price,builtin){const [id,name,lat,lng,stalls,kw,street='',city='',state='',zip='']=s;
 return {id,teslaId:id,name,lat:+lat,lon:+lng,street:street||'',city:city||'',state:state||'',zip:zip==null?'':String(zip),kw,stalls,network:'Tesla',networkName:'Tesla Supercharger',
  connectors:['NACS'],tesla:true,dcFast:true,source:'supercharge.info',saved:price||null,builtin:builtin||null,rawPrice:''}}
async function fetchJson(url,opt){opt=opt||{};const ctrl=typeof AbortController!=='undefined'?new AbortController():null;const t=setTimeout(()=>ctrl&&ctrl.abort(),opt.timeout||14000);
 try{const r=await fetch(url,{method:opt.method||'GET',headers:opt.headers,body:opt.body,signal:ctrl&&ctrl.signal});
  if(!r.ok){const err=new Error('HTTP '+r.status);err.status=r.status;throw err}return await r.json()}
 finally{clearTimeout(t)}}
async function mapPool(items,n,fn){const out=new Array(items.length);let i=0;async function worker(){while(i<items.length){const k=i++;try{out[k]=await fn(items[k],k)}catch(e){out[k]=null}}}
 await Promise.all(Array.from({length:Math.min(n,items.length||1)},worker));return out}
async function searchNlr(pts){const body=new URLSearchParams({api_key:'DEMO_KEY',fuel_type:'ELEC',distance:'5',status:'E',access:'public',limit:'200',route:wktLine(pts)});
 const j=await fetchJson('https://developer.nlr.gov/api/alt-fuel-stations/v1/nearby-route.json?api_key=DEMO_KEY',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,timeout:20000});
 if(j.error)throw new Error(j.error.message||j.error.code||'NLR error');
 return (j.fuel_stations||[]).map(fromNlr).filter(s=>s.dcFast&&isDcFast(s))}
async function searchChargeAlong(samples){const seen=new Map();
 await mapPool(samples,5,async p=>{const u='https://api.chargealong.io/v1/nearby?lat='+p.lat.toFixed(4)+'&lng='+p.lon.toFixed(4)+'&min_kw=50&radius_km=16&limit=20';
  const j=await fetchJson(u,{timeout:12000});const sites=(j.data&&j.data.sites)||[];
  for(const s of sites){if(!seen.has(s.public_id))seen.set(s.public_id,fromChargeAlong(s))}});
 const list=[...seen.values()];
 const need=list.filter(s=>!s.parsed||!s.parsed.parsed||s.parsed.rate==null||!s.rawPrice).slice(0,48);
 await mapPool(need,5,async st=>{try{const j=await fetchJson('https://api.chargealong.io/v1/sites/'+st.caId,{timeout:10000});
   const d=fromChargeAlong(j.data.site,j.data);st.rawPrice=d.rawPrice;st.priceObj=d.priceObj;st.parsed=d.parsed;st.connectors=d.connectors;st.kw=d.kw||st.kw}catch{}});
 return list}
async function searchOverpass(pts){const line=simplifyLine(pts,40).map(p=>p[0].toFixed(4)+','+p[1].toFixed(4)).join(',');
 const q='[out:json][timeout:25];(node["amenity"="charging_station"](around:8000,'+line+');way["amenity"="charging_station"](around:8000,'+line+'););out center tags;';
 const endpoints=['https://ovp.dresel.systems/api-na/interpreter','https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
 let lastErr=null;
 for(const url of endpoints){try{const body=new URLSearchParams({data:q});
   const j=await fetchJson(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,timeout:28000});
   return (j.elements||[]).map(fromOsm).filter(s=>isFinite(s.lat)&&isDcFast(s))}catch(e){lastErr=e}}
 throw lastErr||new Error('Overpass unavailable')}
async function searchRoute(opts){opts=opts||{};const pts=opts.pts||[],cum=opts.cum||[],notes=[],sources=[];
 const tesla=(opts.teslaSites||[]).map(s=>fromTeslaSite(s.raw||s,s.price,s.builtin));
 let found=tesla.slice();
 try{const nlr=await searchNlr(pts);found=found.concat(nlr);sources.push('NLR AFDC');notes.push('NLR AFDC returned '+nlr.length+' DC fast stations.')}
 catch(e){notes.push('NLR AFDC unavailable ('+(e.status||e.message||e)+').')}
 if(!sources.length||found.filter(s=>!s.tesla).length<3){
  try{const samples=sampleRoute(pts,cum,opts.every||14);const ca=await searchChargeAlong(samples);found=found.concat(ca);sources.push('Open Charge Map via ChargeAlong');notes.push('ChargeAlong returned '+ca.length+' DC fast stations.')}
  catch(e){notes.push('ChargeAlong unavailable ('+(e.message||e)+').')}}
 if(found.filter(s=>!s.tesla).length<3){
  try{const osm=await searchOverpass(pts);found=found.concat(osm);sources.push('OpenStreetMap');notes.push('OpenStreetMap returned '+osm.length+' DC fast stations.')}
  catch(e){notes.push('OpenStreetMap unavailable ('+(e.message||e)+').')}}
 let merged=mergeStations(found);
 if(opts.teslaSites){for(const st of merged){if(!st.tesla)continue;const hit=opts.teslaSites.find(t=>hav([st.lat,st.lon],[t.lat||t.raw&&t.raw[2],t.lon||t.raw&&t.raw[3]])<0.25);
   if(hit){st.id=hit.id||hit.raw[0];st.teslaId=st.id;st.name=hit.name||hit.raw[1]||st.name;st.saved=hit.price;st.builtin=hit.builtin;st.street=hit.street||st.street;st.city=hit.city||st.city;st.state=hit.state||st.state}}}
 merged=attachRoute(merged.filter(isDcFast),pts,cum,opts.maxOff||8);
 return {stations:merged,sources,notes,ua:UA_NOTE}}
G.Chargers={parsePricing,resolvePrice,networkEstimate,rankStations,filterNetwork,mergeStations,sampleRoute,attachRoute,ccsAdapterNeeded,isTeslaNet,isDcFast,searchRoute,fromNlr,fromChargeAlong,fromOsm,fromTeslaSite,sessionKwh,wktLine,hav,prettyNet};
if(typeof module!=='undefined')module.exports=G.Chargers})(typeof window!=='undefined'?window:globalThis);
