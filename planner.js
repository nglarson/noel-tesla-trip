// Pure trip optimizer (no DOM). Used by app.js; testable in node.
(function(G){
const STOP_PENALTY=5,STOP_HR=15,OVERCAP=0.3,STOP_OVH=0.15,EST_W=0.1,TIME_W=0.25,OUT_W=0.06; // $ per extra stop; $ per hour of trip time; $/kWh ranking nudge for arriving outside a known station's priced hours
const hl=h=>{h=((h%24)+24)%24;return h==0?'12 AM':h==12?'12 PM':h<12?h+' AM':(h-12)+' PM'};
// contiguous runs of hours (wrapping past midnight) -> [[start,end)...]
function runs(hrs){const S=new Set(hrs);if(!S.size)return [];if(S.size==24)return [[0,24]];const out=[];
 for(let i=0;i<24;i++)if(S.has(i)&&!S.has((i+23)%24)){let e=i;while(S.has(e%24))e++;out.push([i,e%24])}return out}
function windows(h){const m=Math.min(...h),hrs=[...Array(24).keys()].filter(i=>h[i]<=m+1e-9);
 return [m,runs(hrs).map(([s,e])=>s==0&&e==24?'All day':`${hl(s)}–${hl(e)}`)]}
// cheapest known window as hour list
function cheapHours(hourly){const k=hourly.filter(v=>v!=null);if(!k.length)return [];const m=Math.min(...k);return [...Array(24).keys()].filter(i=>hourly[i]!=null&&hourly[i]<=m+1e-9)}
function offHours(hourly){const k=hourly.filter(v=>v!=null);if(!k.length)return [];const m=Math.min(...k);return [...Array(24).keys()].filter(i=>hourly[i]!=null&&hourly[i]<=m*1.25+1e-9)}
function knownSpan(hourly){const hrs=[...Array(24).keys()].filter(i=>hourly[i]!=null);if(!hrs.length)return null;
 let s=hrs.find(i=>hourly[(i+23)%24]==null);if(s==null)return [0,24];let e=s;while(hourly[e%24]!=null&&e<s+24)e++;return [s,e%24]}
function penaltyRate(near){const v=[];near.forEach(s=>{if(s.price){const k=s.price.hourly.filter(x=>x!=null);if(k.length)v.push(k.reduce((a,b)=>a+b,0)/k.length)}});
 return v.length?+(v.reduce((a,b)=>a+b,0)/v.length*1.2).toFixed(3):0.45}
// Calibrated to Noel's real sessions (1.5-3.4 kWh/min). Tesla curve: full power to ~50%, tapering to ~45% at 80%, ~15% at 100%.
// kw: site max (V2 150 / V3 250). +3 min per stop for parking/plug-in.
const SPEED_F=1.3; // OSRM demo durations average ~56 mph on I-15; real Tesla trips run ~73 mph
function dwellBetween(o,a,b){let d=0;for(const v of (o&&o.vias)||[]){const m=+v.mile;if(m>a+0.2&&m<b-0.2)d+=Math.max(0,+v.dwell||0)}return d}
function hopH(o,from,to){return dwellBetween(o,from,to)+Math.max(0,to-from)/(o.speed||60)}
function kwAt(soc,P){return soc<50?P:soc<80?P*(1-.55*(soc-50)/30):P*(.45-.3*(soc-80)/20)}
const CUM=[0];for(let i=0;i<1000;i++)CUM.push(CUM[i]+0.1/kwAt(i/10+.05,1)); // time per (kWh/%) at P=1, 0.1% steps
const cumAt=x=>{x=Math.max(0,Math.min(100,x))*10;const i=Math.min(999,Math.floor(x));return CUM[i]+(CUM[i+1]-CUM[i])*(x-i)};
function chargeHours(kwh,fromPct,toPct,kw){if(kwh<=0||toPct<=fromPct)return 0;const P=sitePower(kw);
 return kwh/(toPct-fromPct)*(cumAt(toPct)-cumAt(fromPct))/P+0.05}
// Known station outside its recorded hours: use its known (cheapest) rate as best estimate, flagged 'outside',
// instead of the generic unknown estimate, so stations from history still beat unknown ones.
function rateAt(s,h,pen){const H=Math.floor(((h%24)+24)%24),v=s.price?s.price.hourly[H]:null;if(v!=null)return {rate:v,est:false};if(s.guess&&s.guess[H]!=null)return {rate:s.guess[H],est:true};
 const k=s.price?s.price.hourly.filter(x=>x!=null):[];return k.length?{rate:Math.min(...k),est:false,outside:true}:{rate:pen,est:true}}
const sitePower=kw=>{const p=+kw;if(p>0&&p<150)return Math.max(p,20)*.85;return Math.min(Math.max(p||250,150),250)*.85};
// Charging time with no plug-in overhead. cap is battery kWh. Matches chargeHours minus 0.05h.
function pureHours(from,to,kw,cap){if(!(to>from)||!(cap>0))return 0;return (cap/100)*(cumAt(to)-cumAt(from))/sitePower(kw)}
function socAfter(from,hours,kw,cap){if(!(hours>1e-8))return from;const full=pureHours(from,100,kw,cap);if(hours>=full-1e-8)return 100;
 let lo=from,hi=100;for(let i=0;i<28;i++){const mid=(lo+hi)/2;if(pureHours(from,mid,kw,cap)<hours)lo=mid;else hi=mid}return (lo+hi)/2}
// kWh cost walked across the clock so a charge that crosses 8 AM splits off-peak and peak.
function sessionCost(site,eta,from,to,kw,pen,cap){const plug=0.05;if(!(to>from+1e-6)){const rt=rateAt(site,eta,pen);return {cost:0,kwh:0,hours:plug,rate:rt.rate,est:rt.est,outside:!!rt.outside,bands:[]}}
 let cost=0,kwh=0,est=false,outside=false,s=from;const bands=[];
 while(s<to-1e-6){const s2=Math.min(to,s+.5),dt=pureHours(s,s2,kw,cap),mid=eta+plug+pureHours(from,(s+s2)/2,kw,cap),rt=rateAt(site,mid,pen),dk=(s2-s)/100*cap;
  cost+=dk*rt.rate;kwh+=dk;est=est||rt.est;outside=outside||!!rt.outside;
  const last=bands[bands.length-1];if(last&&Math.abs(last.rate-rt.rate)<1e-9&&last.est===!!rt.est){last.kwh+=dk;last.hours+=dt}else bands.push({rate:rt.rate,kwh:dk,hours:dt,est:!!rt.est});
  s=s2}
 return {cost,kwh,hours:plug+pureHours(from,to,kw,cap),rate:kwh?cost/kwh:rateAt(site,eta,pen).rate,est,outside:outside&&bands.length<2,bands}}
// Soonest clock time (0–24) that is not before arrival. A time only a little earlier is "before", not "tomorrow".
function alignLeave(eta,clock){const c=((+clock%24)+24)%24;let t=Math.floor(eta/24)*24+c;if(t<eta-1/60)t+=24;return t}
// Opening hours: s.open=[start,end) 24h clock, fractional ok (4.5=4:30), may wrap. Stop allowed only if arrival..departure fits inside.
function isOpen(s,eta,dep){if(!s.open)return true;const a=s.open[0],b=s.open[1],len=a==b?24:((b-a)%24+24)%24,off=((eta-a)%24+24)%24;return off+(dep-eta)<=len+1e-9}
const openTxt=s=>s.open?`${fh(s.open[0])}–${fh(s.open[1])}`:''
// Required last stop: at least enough to arrive with the buffer, and up to Charge to, but not past Max
// charge unless the buffer needs more (then up to 100).
function pinTarget(need,o,MX){if(!(need<=100))return null;const chg=Math.min(100,+o.chg||MX);let L=Math.max(need,Math.min(chg,MX));L=Math.min(100,Math.ceil(L-1e-9));return L>100?null:L}
// near: [{id,name,mile,kw,price,...}] sorted by mile. o: {total,speed,rng,batt,kpm,buf,chg,dep,pin?}
// Noel prefers 1091 N Bluff St (site 192). Other St. George, UT sites within 25 miles are
// skipped when Bluff is already in reach, and remain available as alternates.
const BLUFF=192;
function otherStGeorge(s){return s&&+s.id!==BLUFF&&/^St\. George, UT\b/.test(s.name||'')}
function homeChargeStops(o){return ((o&&o.vias)||[]).filter(v=>v&&v.chargeHere&&+v.mile>0.5&&+v.mile<(+o.total)-0.5).map(v=>({mile:+v.mile,to:Math.max(0,Math.min(100,+v.chargeTo||0)),dwell:Math.max(0,+v.dwell||0)})).sort((a,b)=>a.mile-b.mile)}
function optimizeHomeSegments(near,o,homes){let mile=0,soc=+o.batt,t=+o.dep,stops=[],cost=0,pen=penaltyRate(near);
 const ends=homes.map(h=>({mile:h.mile,to:h.to,dwell:h.dwell,home:true})).concat([{mile:+o.total,home:false}]);
 for(const end of ends){const span=end.mile-mile;
  const subNear=near.filter(s=>s.mile>mile+1&&s.mile<end.mile-1).map(s=>({...s,mile:+(s.mile-mile).toFixed(3)}));
  const subVias=(o.vias||[]).filter(v=>+v.mile>mile+0.2&&+v.mile<end.mile-0.2).map(v=>({...v,mile:+(+v.mile-mile).toFixed(3)}));
  let r;
  if(span<=0.3)r={stops:[],total_cost:0,arrive_soc:soc,arrive_pct:Math.round(soc),arrive_time:t,penalty:pen};
  else r=optimizeCore(subNear,{...o,total:span,batt:soc,dep:t,vias:subVias,pin:null,finish:null,locks:undefined});
  if(r.error)return r;r.stops.forEach(s=>{s.mile=+(+s.mile+mile).toFixed(1)});
  stops=stops.concat(r.stops);cost+=r.total_cost||0;if(r.penalty!=null)pen=r.penalty;
  soc=r.arrive_soc!=null?r.arrive_soc:r.arrive_pct;t=r.arrive_time;mile=end.mile;
  if(end.home){soc=Math.max(soc,end.to);t+=end.dwell}}
 return packPlan(stops,cost,Math.max(0,Math.min(100,soc)),t,pen)}
function optimize(near,o){if(o&&o.locks&&o.locks.length)return optimizeLocked(near,o);
 const homes=homeChargeStops(o);if(homes.length&&!(o&&(o.pin||o.finish)))return optimizeHomeSegments(near,o,homes);
 return optimizeCore(near,o)}
function optimizeCore(near,o){const {total,speed,rng,batt,buf,dep}=o,cap=rng*(o.kpm||.3),fin=o.finish||null,pin=o.pin||null,pool=fin?near.concat([fin.site]):near,pen=penaltyRate(pin?pool.concat([pin.site]):pool);
 const goal=pin?pin.site.mile:(fin?fin.site.mile:total);const st=near.filter(s=>s.mile>1&&s.mile<goal-1&&(!fin||s.id!==fin.site.id)&&(!pin||s.id!==pin.site.id));const N=st.length,LV=[];const MX=Math.min(100,o.max||90);for(let l=20;l<=MX;l+=10)LV.push(l);if(!LV.includes(MX))LV.push(MX);for(let l=MX+5;l<100;l+=5)LV.push(l);if(MX<100)LV.push(100);
 // state key: node index (-1 start) + depart level. Dijkstra on cost.
 const best=new Map(),H=[];let seq=0;
 const hp=x=>{H.push(x);let i=H.length-1;while(i){const p=(i-1)>>1;if(H[p].score<=H[i].score)break;[H[p],H[i]]=[H[i],H[p]];i=p}};
 const hpop=()=>{const t=H[0],e=H.pop();if(H.length){H[0]=e;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<H.length&&H[l].score<H[m].score)m=l;if(r<H.length&&H[r].score<H[m].score)m=r;if(m==i)break;[H[m],H[i]]=[H[i],H[m]];i=m}}return t};
 const push=x=>{const k=x.node+':'+x.lvl;const b=best.get(k);if(b&&b.score<=x.score)return;best.set(k,x);hp(x)};
 push({node:-1,lvl:batt,mile:0,t:dep,cost:0,score:0,n:0,stop:null,par:null,soc:batt});let done=null,pinBlock='';
 while(H.length){const x=hpop();
  if(best.get(x.node+':'+x.lvl)!==x)continue;
  if(x.node==='D'){done=x;break}
  const reach=x.mile+(x.soc-buf)/100*rng;
  if(reach>=goal){if(pin){const s=pin.site;if(s.mile>x.mile+0.2){const arr=x.soc-(s.mile-x.mile)/rng*100,eta=x.t+hopH(o,x.mile,s.mile),same=fin&&fin.site.id===s.id;
    let dist=pin.toDest;if(fin&&!same){const gap=fin.site.mile-s.mile;dist=gap>0.5?gap:(pin.toFinish!=null?pin.toFinish:Math.max(fin.toDest,0))}
    const need=buf+Math.max(0,dist)/rng*100;
    if(!(need<=100))pinBlock='far';else{let L=pinTarget(need,o,MX);if(L==null)pinBlock='far';else{if(arr>=L)L=arr;
     const kwh=Math.max(0,L-arr)/100*cap,r=rateAt(s,eta,pen),c=kwh*r.rate,ch=chargeHours(kwh,arr,L,s.kw),t2=eta+ch;
     if(!isOpen(s,eta,t2)){if(!pinBlock)pinBlock='hours'}
     else if(!fin||same){const tt=t2+hopH(o,s.mile,s.mile+dist),soc=L-dist/rng*100,over=OVERCAP*Math.max(0,kwh>0?L-MX:0),score=x.score-TIME_W*(x.t-dep)+c+(r.outside?OUT_W*kwh:0)+(r.est?EST_W*kwh:0)+STOP_PENALTY+STOP_HR*STOP_OVH+over+TIME_W*(tt-dep);
      push({node:'D',lvl:0,mile:total,t:tt,cost:x.cost+c,n:x.n+1,score,stop:null,par:{par:x,stop:{s,arr,L,kwh,eta,ch,r,c,pinned:true}},soc})}
     else{const fs=fin.site,arr2=L-dist/rng*100,eta2=t2+hopH(o,s.mile,s.mile+dist);
      if(arr2<buf-0.2)pinBlock='far';else{const L2=Math.max(fin.to,arr2),kwh2=Math.max(0,L2-arr2)/100*cap,r2=rateAt(fs,eta2,pen),c2=kwh2*r2.rate,ch2=chargeHours(kwh2,arr2,L2,fs.kw),t3=eta2+ch2;
       if(!isOpen(fs,eta2,t3)){if(!pinBlock)pinBlock='hours'}else{const tt=t3+hopH(o,fs.mile,total),soc=L2-fin.toDest/rng*100,over=OVERCAP*Math.max(0,kwh>0?L-MX:0);
        const scorePin=x.score-TIME_W*(x.t-dep)+c+(r.outside?OUT_W*kwh:0)+(r.est?EST_W*kwh:0)+STOP_PENALTY+STOP_HR*STOP_OVH+over+TIME_W*(t2-dep),score=scorePin-TIME_W*(t2-dep)+c2+(r2.outside?OUT_W*kwh2:0)+TIME_W*(tt-dep);
        push({node:'D',lvl:0,mile:total,t:tt,cost:x.cost+c+c2,n:x.n+2,score,stop:null,par:{par:{par:x,stop:{s,arr,L,kwh,eta,ch,r,c,pinned:true}},stop:{s:fs,arr:arr2,L:L2,kwh:kwh2,eta:eta2,ch:ch2,r:r2,c:c2,final:true}},soc})}}}}}}}
  else if(!fin){const tt=x.t+hopH(o,x.mile,total);push({node:'D',lvl:0,mile:total,t:tt,cost:x.cost,n:x.n,score:x.score-TIME_W*(x.t-dep)+TIME_W*(tt-dep),stop:null,par:x,soc:x.soc-(total-x.mile)/rng*100});}
   else{const s=fin.site,arr=x.soc-(s.mile-x.mile)/rng*100,eta=x.t+hopH(o,x.mile,s.mile),r=rateAt(s,eta,pen),L=Math.max(fin.to,arr),kwh=(L-arr)/100*cap,c=kwh*r.rate,ch=chargeHours(kwh,arr,L,s.kw),t2=eta+ch,tt=t2+hopH(o,s.mile,total);
    if(isOpen(s,eta,t2))push({node:'D',lvl:0,mile:total,t:tt,cost:x.cost+c,n:x.n+1,score:x.score-TIME_W*(x.t-dep)+c+(r.outside?OUT_W*kwh:0)+TIME_W*(tt-dep),par:{par:x,stop:{s,arr,L,kwh,eta,ch,r,c,final:true}},stop:null,soc:L-fin.toDest/rng*100})}}
  for(let j=(x.node===-1?0:x.node+1);j<N;j++){const s=st[j];if(s.mile>reach)break;if(s.mile<=x.mile+1)continue;
   if(otherStGeorge(s)){const b=st.find(t=>+t.id===BLUFF);if(b&&Math.abs(b.mile-s.mile)<25&&b.mile<=reach)continue;}
   const arr=x.soc-(s.mile-x.mile)/rng*100,eta=x.t+hopH(o,x.mile,s.mile),endMile=pin?pin.site.mile:total,need=buf+(endMile-s.mile)/rng*100,r=rateAt(s,eta,pen);
   const tg=new Set(LV.filter(l=>l>arr+2));if(need>arr+2&&need<=100)tg.add(Math.ceil(need));
   for(const L of tg){const kwh=(L-arr)/100*cap,c=kwh*r.rate,ch=chargeHours(kwh,arr,L,s.kw),t2=eta+ch;if(!isOpen(s,eta,t2))continue;const cost=x.cost+c,n=x.n+1,score=x.score-TIME_W*(x.t-dep)+c+(r.outside?OUT_W*kwh:0)+(r.est?EST_W*kwh:0)+STOP_PENALTY+STOP_HR*STOP_OVH+OVERCAP*Math.max(0,L-MX)+TIME_W*(t2-dep);
    const k=j+':'+Math.round(L),b=best.get(k);if(b&&b.score<=score)continue;
    push({node:j,lvl:Math.round(L),mile:s.mile,t:t2,cost,n,score,par:x,soc:L,stop:{s,arr,L,kwh,eta,ch,r,c}})}}}
 if(done){const out=[];for(let p=done;p;p=p.par)if(p.stop){const {s,arr,L,kwh,eta,ch,r,c,final,pinned}=p.stop;
  const row={...s,final:!!final,arrive_pct:Math.round(arr),arrive_soc:arr,target_pct:Math.round(L),kwh:+kwh.toFixed(1),eta:+(eta%24).toFixed(2),eta_abs:eta,charge_h:+ch.toFixed(2),rate:r.rate,rate_est:r.est,rate_outside:!!r.outside,cost:+c.toFixed(2)};if(pinned)row.pinned=true;out.unshift(row)}done.stops=out}
 if(!done){const hi=buf>=(o.chg||80)||buf>=batt;const tooHi=hi?`Min. battery at each stop (${buf}%) is too high${buf>=batt?` (your battery is only ${batt}%)`:''}. Try 10–20%. To charge at your destination, use the Finish at a Supercharger option.`:null;
  if(tooHi)return {error:tooHi,penalty:pen};
  if(pin){const nm=pin.site.name,dist=pin.toDest,need=buf+dist/rng*100;
   const error=need>100+1e-6||pinBlock==='far'?`${nm} is about ${Math.round(dist)} miles from the destination. Even a 100% charge there is not enough to arrive with ${buf}% battery. Pick a closer last stop, or clear Last stop.`
    :pinBlock==='hours'?`${nm} is closed when you would arrive${pin.site.open?` (open ${openTxt(pin.site)})`:''}. Try another departure time, or clear Last stop.`
    :`No charging plan can reach ${nm} with ${buf}% battery at each stop and still make the destination. The gap before that Supercharger may be too large. Try a lower minimum, a higher range, or clear Last stop.`;
   return {error,penalty:pen}}
  return {error:`No charging plan found with a ${buf}% minimum at each stop (gap between Superchargers too large). Try a lower minimum or a higher Range/Battery.`,penalty:pen}}
 done.stops.forEach(s=>{s.warn=offPeakWarn(s);if(s.pinned&&!(s.kwh>0))s.warn=null;if(s.open)s.open_note=`Open ${openTxt(s)} (arrival to departure fits within these hours).`;
  if(s.pinned&&s.target_pct>MX)s.cap_note=`Charging to ${s.target_pct}% (above your ${MX}% max) to reach the destination with ${buf}% left.`;
  else if(!s.final&&s.target_pct>MX)s.cap_note=`Charging to ${s.target_pct}% (above your ${MX}% max) to skip an extra stop.`});
 return {stops:done.stops,total_cost:+done.cost.toFixed(2),arrive_pct:Math.round(done.soc),arrive_soc:done.soc,arrive_time:done.t,penalty:pen,has_est:done.stops.some(s=>s.rate_est),has_outside:done.stops.some(s=>s.rate_outside)}}
function fh(h){h=((h%24)+24)%24;let t=Math.round(h*60)%1440;const H=Math.floor(t/60),m=t%60;return (H%12||12)+':'+String(m).padStart(2,'0')+(H<12?' AM':' PM')}
const DEF_OP=[23,8]; // default off-peak 11 PM-8 AM (wraps midnight)
function cheapRun(s,H){const ch=s.price?cheapHours(s.price.hourly):[];const rs=runs(ch);if(!rs.length)return knownSpan(s.price.hourly)||DEF_OP;
 return rs.find(r=>r[0]<=r[1]?false:true)||rs.sort((a,b)=>((b[1]-b[0]+24)%24)-((a[1]-a[0]+24)%24))[0]}
function offPeakWarn(s){if(!s.price)return null;const H=Math.floor(((s.eta%24)+24)%24),ch=offHours(s.price.hourly);
 if(ch.includes(H))return null;const cw=cheapRun(s);
 const known=s.price.hourly[H]!=null;
 return `Arrives ${fh(s.eta)}, outside ${known?'the cheapest window':'off-peak'} (${hl(cw[0])}–${hl(cw[1])}). ${known?'Price may be higher.':`Using your off-peak rate $${Math.min(...s.price.hourly.filter(x=>x!=null)).toFixed(2)}/kWh as a best guess; it is likely higher at this hour.`}`}
// alternatives for each leg: stations between previous stop and next stop/dest, ranked by est cost of the same charge
function alternatives(near,res,o){const pen=res.penalty,cap=o.rng*(o.kpm||.3);let prev={mile:0,t:o.dep,soc:o.batt};
 return res.stops.map((p,i)=>{if(p.final||p.pinned)return [];const nxt=i+1<res.stops.length?res.stops[i+1].mile:o.total,reach=prev.mile+(prev.soc-o.buf)/100*o.rng;
  const alts=near.filter(s=>s.mile>prev.mile+1&&s.mile<=reach&&s.mile<nxt).map(s=>{const arr=prev.soc-(s.mile-prev.mile)/o.rng*100,
   need=o.buf+(nxt-s.mile)/o.rng*100,L=Math.min(Math.min(100,o.max||90),Math.max(need,p.target_pct,arr)),kwh=Math.max(L-arr,0)/100*cap,eta=prev.t+hopH(o,prev.mile,s.mile),r=rateAt(s,eta,pen);
   const ch=chargeHours(kwh,arr,L,s.kw),a={...s,closed:!isOpen(s,eta,eta+ch),arrive_pct:Math.round(arr),target_pct:Math.round(L),kwh:+kwh.toFixed(1),eta:+(eta%24).toFixed(2),eta_abs:eta,rate:r.rate,rate_est:r.est,rate_outside:!!r.outside,cost:+(kwh*r.rate).toFixed(2)};a.warn=offPeakWarn(a);if(a.closed)a.closed_note=`Closed during this visit (open ${openTxt(s)}); not used in the plan.`;return a}).sort((a,b)=>(a.closed?1:0)-(b.closed?1:0)||(a.cost+(a.rate_outside?OUT_W*a.kwh:0))-(b.cost+(b.rate_outside?OUT_W*b.kwh:0)));
  prev={mile:p.mile,t:p.eta_abs+p.charge_h,soc:p.target_pct};return alts})}
// Hours past the start of a stop's cheap window (0 = arrived right as it opened).
function windowLag(s){const ws=s.price?cheapRun(s)[0]:DEF_OP[0];return ((s.eta_abs-ws)%24+24)%24}
// No pin and no charge overrides: same tie-break as before (first stop only).
// With a pin or overrides: average across every stop that actually charges, so Victorville and the others all count.
function departureLag(r,o){const constrained=!!(o.pin||(o.locks&&o.locks.length));
 if(!constrained)return windowLag(r.stops[0]);
 const lags=r.stops.filter(s=>s.kwh>0).map(windowLag);
 return lags.length?lags.reduce((a,b)=>a+b,0)/lags.length:windowLag(r.stops.find(s=>s.pinned)||r.stops[0])}
// Search departures in 15-min steps over 24h. Each try replans with the same pin and charge overrides.
// Rank: fewest off-peak misses across all stops, then cost score (within $0.50),
// then closest to off-peak openings, then latest departure.
function bestDeparture(near,o,cur){const sc=r=>r.total_cost+r.stops.filter(s=>s.rate_outside||s.rate_est).reduce((a,s)=>a+s.kwh*0.1,0)+r.stops.filter(s=>s.warn).length*2;
 const base=Math.floor(o.dep*4)/4,C=[];
 for(let q=0;q<96;q++){const d=(q/4)%24;const r=optimize(near,{...o,dep:d});if(r.error||!r.stops.length)continue;
  const f=r.stops.find(s=>s.pinned)||r.stops[0],ws=f.price?cheapRun(f)[0]:DEF_OP[0],lag=departureLag(r,o);
  C.push({hour:d,cost:r.total_cost,offpeak:r.stops.filter(s=>!s.warn).length,warns:r.stops.filter(s=>s.warn).length,v:sc(r),lag,first:f.name,first_eta:f.eta,win_start:ws})}
 if(!C.length||cur.error)return null;const G=C,mv=Math.min(...G.map(c=>c.v));
 const ok=G.filter(c=>c.v<=mv+0.5);ok.sort((a,b)=>a.warns-b.warns||a.lag-b.lag||a.v-b.v||b.hour-a.hour);const b=ok[0];
 const same=Math.abs((((o.dep-b.hour)%24)+24)%24)<0.125||Math.abs((((o.dep-b.hour)%24)+24)%24-24)<0.125;if(same)return null;
 const cw=cur.stops.filter(s=>s.warn).length,save=+(cur.total_cost-b.cost).toFixed(2);const {v,...rest}=b;
 return {...rest,save:Math.max(save,0),cur_warns:cw,at_start:b.lag<0.25}}
// Charge overrides (o.locks: [{id, target}]). target null = this stop is required but the level is chosen automatically.
// Optional stops before each locked stop are still optimized. The fast path above is unchanged when locks is empty.
function lockLevels(MX){const LV=[];for(let l=20;l<=MX;l+=10)LV.push(l);if(!LV.includes(MX))LV.push(MX);for(let l=MX+5;l<100;l+=5)LV.push(l);if(MX<100)LV.push(100);return LV}
function findSite(near,o,id){const s=near.find(x=>String(x.id)===String(id));if(s)return s;if(o.pin&&String(o.pin.site.id)===String(id))return o.pin.site;if(o.finish&&String(o.finish.site.id)===String(id))return o.finish.site;return null}
function buildLocks(near,o,fromMile){const raw=[];
 for(const lock of o.locks){const site=findSite(near,o,lock.id);if(!site||site.mile<fromMile-0.25)continue;
  const leave=lock.leaveClock!=null&&lock.leaveClock!==''?+lock.leaveClock:null;
  raw.push({site,target:leave!=null?null:(lock.target==null||lock.target===''?null:+lock.target),leaveClock:leave,pin:!!(o.pin&&o.pin.site.id==site.id),first:!!lock.first,forced:!!(lock.forced||lock.first)})}
 raw.sort((a,b)=>(b.first-a.first)||a.site.mile-b.site.mile);
 const out=[],seen=new Set();
 for(const l of raw){const k=String(l.site.id);if(seen.has(k))continue;seen.add(k);l.forced=!!(l.forced||l.pin||l.first);out.push(l)}
 if(o.pin&&seen.has(String(o.pin.site.id))){const l=out.find(x=>x.site.id==o.pin.site.id);if(l){l.pin=true;l.forced=true}}
 else if(o.pin&&o.pin.site.mile>=fromMile-0.25)out.push({site:o.pin.site,target:null,pin:true,forced:true,first:false,leaveClock:null});
 if(o.pin){const cut=o.pin.site.mile+0.2;return out.filter(l=>l.pin||l.site.mile<=cut).sort((a,b)=>(b.first-a.first)||a.site.mile-b.site.mile)}
 return out.sort((a,b)=>(b.first-a.first)||a.site.mile-b.site.mile)}
function shiftRun(near,o,fromMile,toMile,soc,t){const span=toMile-fromMile;
 const vias=(o.vias||[]).filter(v=>v.mile>fromMile+0.2&&v.mile<toMile-0.2).map(v=>({...v,mile:+(v.mile-fromMile).toFixed(3)}));
 if(span<=0.3)return {stops:[],total_cost:0,arrive_soc:soc-(span>0?span/o.rng*100:0),arrive_pct:Math.round(soc),arrive_time:t+dwellBetween(o,fromMile,toMile)+(span>0?span/o.speed:0)};
 const sub=near.filter(s=>s.mile>fromMile+1&&s.mile<toMile-1).map(s=>({...s,mile:+(s.mile-fromMile).toFixed(3)}));
 const r=optimize(sub,{total:span,speed:o.speed,rng:o.rng,batt:soc,kpm:o.kpm,buf:o.buf,chg:o.chg,max:o.max,dep:t,vias});
 if(r.error)return r;r.stops.forEach(s=>{s.mile=+(s.mile+fromMile).toFixed(1)});return r}
function packStop(site,arr,L,eta,rt,kwh,ch,cost,extra){const stop={...site,arrive_pct:Math.round(arr),arrive_soc:arr,target_pct:Math.round(Math.max(L,arr)),kwh:+Math.max(0,kwh).toFixed(1),eta:+(eta%24).toFixed(2),eta_abs:eta,charge_h:+ch.toFixed(2),rate:rt?rt.rate:0,rate_est:!!(rt&&rt.est),rate_outside:!!(rt&&rt.outside),cost:+Math.max(0,cost).toFixed(2)};
 if(extra.pinned)stop.pinned=true;if(extra.final)stop.final=true;if(extra.override){stop.override=true;stop.override_pct=extra.override_pct}
 if(extra.leg_warn)stop.leg_warn=extra.leg_warn;if(extra.cap_note)stop.cap_note=extra.cap_note;if(extra.full_note)stop.full_note=extra.full_note;
 stop.warn=stop.kwh>0?offPeakWarn(stop):null;if(stop.open)stop.open_note=`Open ${openTxt(stop)} (arrival to departure fits within these hours).`;return stop}
function chargeAt(site,arr,eta,L,o,pen,extra){const cap=o.rng*(o.kpm||.3),MX=Math.min(100,o.max||90);
 if(!(L>arr+1e-6)){const rt=rateAt(site,eta,pen),stop=packStop(site,arr,arr,eta,rt,0,0,0,extra);
  if(extra.override)stop.leg_warn=`You arrive with ${Math.round(arr)}%, already above ${Math.round(L)}%, so this charge target adds no energy.`;
  stop.warn=null;return {stop,soc:arr,t:eta,cost:0}}
 const kwh=(L-arr)/100*cap,ch=chargeHours(kwh,arr,L,site.kw),t2=eta+ch;
 if(!isOpen(site,eta,t2))return {error:`${site.name} is closed from ${fh(eta)} to ${fh(t2)}${site.open?` (open ${openTxt(site)})`:''}. Pick a leave time inside those hours.`};
 const sess=extra.override?sessionCost(site,eta,arr,L,site.kw,pen,cap):null,rt=sess?{rate:sess.rate,est:sess.est,outside:sess.outside}:rateAt(site,eta,pen),c=sess?sess.cost:kwh*rt.rate;
 const ex={...extra};if(!extra.pinned&&L>MX)ex.cap_note=`Charging to ${Math.round(L)}% (above your ${MX}% max) because you set this charge target.`;
 if(extra.pinned&&L>MX)ex.cap_note=`Charging to ${Math.round(L)}% (above your ${MX}% max) to reach the destination with ${o.buf}% left.`;
 const stop=packStop(site,arr,L,eta,rt,sess?sess.kwh:kwh,ch,c,ex);if(sess&&sess.bands.length>1)stop.bands=sess.bands.map(b=>({rate:+b.rate.toFixed(3),kwh:+b.kwh.toFixed(1)}));
 return {stop,soc:L,t:t2,cost:c}}
// Leave clock (0–24) → battery at that time. Same curve as charge-to %. Caps at 100%.
function chargeUntil(site,arr,eta,clock,o,pen,extra){const cap=o.rng*(o.kpm||.3),leave=alignLeave(eta,clock),dwell=leave-eta;
 if(dwell<0||dwell>18)return {error:`Leave time can't be before you arrive at ${site.name} (${fh(eta)}).`};
 if(!isOpen(site,eta,leave))return {error:`${site.name} is closed then${site.open?` (open ${openTxt(site)})`:''}. Pick a leave time inside those hours.`};
 const pure=Math.max(0,dwell-.05),toFull=pureHours(arr,100,site.kw,cap),L=socAfter(arr,pure,site.kw,cap),fullWait=L>=100-1e-6&&pure>toFull+1/60;
 const sess=sessionCost(site,eta,arr,L,site.kw,pen,cap),ch=dwell,t2=leave;
 const ex={...extra,override:true,override_pct:Math.round(L)};if(fullWait)ex.full_note='Battery is full at 100%. Extra waiting adds no charge.';
 const stop=packStop(site,arr,L,eta,{rate:sess.rate,est:sess.est,outside:sess.outside},sess.kwh,ch,sess.cost,ex);
 stop.leave_abs=t2;stop.leave_clock=((+clock%24)+24)%24;if(sess.bands.length>1)stop.bands=sess.bands.map(b=>({rate:+b.rate.toFixed(3),kwh:+b.kwh.toFixed(1)}));
 return {stop,soc:L,t:t2,cost:sess.cost}}
function packPlan(stops,cost,soc,t,pen){return {stops,total_cost:+cost.toFixed(2),arrive_pct:Math.round(soc),arrive_soc:soc,arrive_time:t,penalty:pen,has_est:stops.some(s=>s.rate_est),has_outside:stops.some(s=>s.rate_outside)}}
function destShort(cursor,o){const dist=Math.max(0,o.total-cursor.mile),soc=cursor.soc-dist/o.rng*100,tt=cursor.t+hopH(o,cursor.mile,o.total),need=Math.ceil(o.buf+dist/o.rng*100);
 if(soc<=0.5)return {error:`Charging to ${Math.round(cursor.soc)}% can't reach the destination with ${o.buf}% left (about ${need}% needed). Raise the charge-to percentage.`};
 return {soc,tt,warn:soc+1e-6<o.buf?`Charging to ${Math.round(cursor.soc)}% can't reach the destination with ${o.buf}% left (you'd arrive around ${Math.round(soc)}%, and about ${need}% is needed).`:null}}
function legFail(name,cursor,dist,o){const need=Math.ceil(o.buf+Math.max(0,dist)/o.rng*100),miles=Math.max(0,(cursor.soc-o.buf)/100*o.rng);
 return {error:`Charging to ${Math.round(cursor.soc)}% can't reach ${name} with ${o.buf}% left (about ${need}% needed; this charge covers about ${Math.round(miles)} miles). Raise the charge-to percentage.`}}
function runLocks(near,o,from,locks,pen){let cursor={mile:from.mile,soc:from.soc,t:from.t},cost=from.cost||0,stops=[],i=0;
 for(;i<locks.length;i++){const lock=locks[i];
  if(lock.first&&lock.site.mile>cursor.mile+0.3){const dist=lock.site.mile-cursor.mile,arr=cursor.soc-dist/o.rng*100,eta=cursor.t+hopH(o,cursor.mile,lock.site.mile);
   if(arr+0.2<o.buf)return {error:`${lock.site.name} can't be your first charging stop. You'd arrive around ${Math.max(0,Math.round(arr))}%, under your ${o.buf}% minimum. Clear First stop, or start with more battery.`};
   cursor={mile:lock.site.mile,soc:arr,t:eta}}
  if(lock.site.mile>cursor.mile+0.3){const seg=shiftRun(near,o,cursor.mile,lock.site.mile,cursor.soc,cursor.t);
   if(seg.error)return legFail(lock.site.name,cursor,lock.site.mile-cursor.mile,o);
   stops=stops.concat(seg.stops);cost+=seg.total_cost;cursor={mile:lock.site.mile,soc:seg.arrive_soc,t:seg.arrive_time}}
  if(lock.leaveClock==null&&lock.target==null&&!lock.pin){const picked=chooseAuto(near,o,lock,cursor,locks.slice(i+1),pen);if(picked.error)return picked;
   if(picked.stops[0]){if(lock.forced)picked.stops[0].forced=true;if(lock.first)picked.stops[0].firstStop=true}
   return packPlan(stops.concat(picked.stops),cost+picked.cost,picked.soc,picked.t,pen)}
  let applied;
  if(lock.leaveClock!=null)applied=chargeUntil(lock.site,cursor.soc,cursor.t,lock.leaveClock,o,pen,{pinned:!!lock.pin});
  else if(lock.pin&&lock.target==null){const dist=pinDrive(o),need=o.buf+dist/o.rng*100,MX=Math.min(100,o.max||90),L0=pinTarget(need,o,MX);
   if(L0==null)return {error:`${lock.site.name} is about ${Math.round(dist)} miles from the destination. Even a 100% charge there is not enough to arrive with ${o.buf}% battery. Pick a closer last stop, or clear Last stop.`};
   applied=chargeAt(lock.site,cursor.soc,cursor.t,Math.max(L0,cursor.soc),o,pen,{pinned:true})}
  else applied=chargeAt(lock.site,cursor.soc,cursor.t,lock.target,o,pen,{override:lock.target!=null,override_pct:lock.target,pinned:!!lock.pin});
  if(applied.error)return applied;if(lock.forced)applied.stop.forced=true;if(lock.first)applied.stop.firstStop=true;stops.push(applied.stop);cost+=applied.cost;cursor={mile:lock.site.mile,soc:applied.soc,t:applied.t};
  if(lock.pin)return finishPin(stops,cost,cursor,o,pen,applied.stop)}
 return finishOpen(near,o,cursor,stops,cost,pen)}
function pinDrive(o){if(o.finish&&o.pin&&o.finish.site.id!=o.pin.site.id){const gap=o.finish.site.mile-o.pin.site.mile;return gap>0.5?gap:(o.pin.toFinish!=null?o.pin.toFinish:Math.max(o.finish.toDest,0))}return o.pin.toDest}
function finishPin(stops,cost,cursor,o,pen,stop){const dist=pinDrive(o),soc=cursor.soc-dist/o.rng*100,tt=cursor.t+hopH(o,cursor.mile,o.finish&&o.pin&&o.finish.site.id!=o.pin.site.id?o.finish.site.mile:o.total);
 if(!(soc>0.5))return {error:`Charging to ${stop.target_pct}% at ${stop.name} can't reach the next leg. Raise the charge-to percentage.`};
 if(o.finish&&o.finish.site.id!=o.pin.site.id){if(soc+1e-6<o.buf)return legFail(o.finish.site.name,cursor,dist,o);
  const L2=Math.max(o.finish.to,soc),ch=chargeAt(o.finish.site,soc,tt,L2,o,pen,{final:true});if(ch.error)return ch;
  const soc2=ch.soc-o.finish.toDest/o.rng*100,tt2=ch.t+hopH(o,o.finish.site.mile,o.total);
  if(!(soc2>0.5))return {error:`Charging to ${Math.round(L2)}% at ${o.finish.site.name} can't reach the destination.`};
  if(soc2+1e-6<o.buf)ch.stop.leg_warn=`Charging to ${Math.round(L2)}% can't reach the destination with ${o.buf}% left (you'd arrive around ${Math.round(soc2)}%).`;
  return packPlan(stops.concat([ch.stop]),cost+ch.cost,soc2,tt2,pen)}
 if(soc+1e-6<o.buf)stop.leg_warn=`Charging to ${stop.target_pct}% can't reach the destination with ${o.buf}% left (you'd arrive around ${Math.round(soc)}%).`;
 return packPlan(stops,cost,soc,tt,pen)}
function finishOpen(near,o,cursor,stops,cost,pen){if(o.finish){const fin=o.finish;
  if(fin.site.mile>cursor.mile+0.3){const seg=shiftRun(near,o,cursor.mile,fin.site.mile,cursor.soc,cursor.t);if(seg.error)return legFail(fin.site.name,cursor,fin.site.mile-cursor.mile,o);
   stops=stops.concat(seg.stops);cost+=seg.total_cost;cursor={mile:fin.site.mile,soc:seg.arrive_soc,t:seg.arrive_time}}
  const applied=chargeAt(fin.site,cursor.soc,cursor.t,Math.max(fin.to,cursor.soc),o,pen,{final:true});if(applied.error)return applied;
  const soc=applied.soc-fin.toDest/o.rng*100,tt=applied.t+hopH(o,fin.site.mile,o.total);if(!(soc>0.5))return {error:`Can't reach the destination from ${fin.site.name}.`};
  if(soc+1e-6<o.buf)applied.stop.leg_warn=`You'd arrive around ${Math.round(soc)}%, under your ${o.buf}% minimum.`;
  return packPlan(stops.concat([applied.stop]),cost+applied.cost,soc,tt,pen)}
 const seg=shiftRun(near,o,cursor.mile,o.total,cursor.soc,cursor.t);
 if(!seg.error)return packPlan(stops.concat(seg.stops),cost+seg.total_cost,seg.arrive_soc,seg.arrive_time,pen);
 const direct=destShort(cursor,o);if(direct.error)return direct;
 if(direct.warn&&stops.length)stops[stops.length-1].leg_warn=direct.warn;
 return packPlan(stops,cost,direct.soc,direct.tt,pen)}
function chooseAuto(near,o,lock,cursor,rest,pen){const MX=Math.min(100,o.max||90),arr=cursor.soc,eta=cursor.t,cands=new Set(lockLevels(MX).filter(l=>l>arr+2));
 const next=rest.length?rest[0].site.mile:o.total,need=o.buf+Math.max(0,next-lock.site.mile)/o.rng*100;
 if(need>arr+2&&need<=100)cands.add(Math.min(100,Math.ceil(need-1e-9)));
 let best=null,lastErr=null;
 for(const L of cands){const applied=chargeAt(lock.site,arr,eta,L,o,pen,{});if(applied.error){lastErr=applied;continue}
  const tail=rest.length?runLocks(near,o,{mile:lock.site.mile,soc:applied.soc,t:applied.t,cost:0},rest,pen):finishOpen(near,o,{mile:lock.site.mile,soc:applied.soc,t:applied.t},[],0,pen);
  if(tail.error){lastErr=tail;continue}
  const score=applied.cost+tail.total_cost+STOP_PENALTY*(tail.stops.length+1)+OVERCAP*Math.max(0,L-MX)+TIME_W*(tail.arrive_time-eta);
  if(!best||score<best.score)best={score,stops:[applied.stop].concat(tail.stops),cost:applied.cost+tail.total_cost,soc:tail.arrive_soc,t:tail.arrive_time}}
 return best||lastErr||{error:`No automatic charge at ${lock.site.name} reaches the next leg with ${o.buf}% left.`}}
function optimizeLocked(near,o){const from=o.from||{mile:0,soc:+o.batt,t:+o.dep,cost:0};
 const pool=(o.finish?near.concat([o.finish.site]):near).concat(o.pin?[o.pin.site]:[]),pen=penaltyRate(pool);
 const locks=buildLocks(near,o,from.mile);
 if(!locks.length){const tail=finishOpen(near,o,{mile:from.mile,soc:from.soc,t:from.t},[],from.cost||0,pen);return tail}
 return runLocks(near,o,from,locks,pen)}
G.parseTime=function(t){t=String(t||'').trim().toLowerCase().replace(/\./g,'');if(!t)return null;
 const m=t.match(/^(\d{1,2})(?::?(\d{2}))?\s*(am|pm|a|p)?$/);if(!m)return NaN;let h=+m[1],mi=+(m[2]||0);const ap=m[3];
 if(mi>59)return NaN;if(ap){if(h<1||h>12)return NaN;h=h%12+(ap[0]=='p'?12:0)}else if(h>23)return NaN;return h+mi/60};
G.Planner={isOpen,SPEED_F,chargeHours,parseTime:G.parseTime,socAfter,sessionCost,alignLeave,pureHours,runs,cheapRun,optimize,alternatives,bestDeparture,windows,penaltyRate,offPeakWarn,fh,hl,dwellBetween,hopH};
if(typeof module!=='undefined')module.exports=G.Planner})(typeof window!=='undefined'?window:globalThis);
