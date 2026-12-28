// node chargers.test.js
const C = require('./chargers.js');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const kwh = C.parsePricing('$0.43 per kWh');
assert(kwh.parsed && Math.abs(kwh.rate - 0.43) < 1e-9, 'reported $/kWh ' + JSON.stringify(kwh));

const ea = C.parsePricing('0.72/kWh');
assert(ea.parsed && Math.abs(ea.rate - 0.72) < 1e-9, 'bare 0.72/kWh');

const free = C.parsePricing('Free');
assert(free.free && free.rate === 0, 'free');

const tou = C.parsePricing('Off-peak 11 PM-8 AM $0.28/kWh; peak 8 AM-11 PM $0.49/kWh');
assert(tou.parsed && tou.hourly && Math.abs(tou.rate - 0.28) < 1e-9, 'TOU cheapest ' + tou.rate);
assert(tou.hourly[23] === 0.28 && tou.hourly[10] === 0.49, 'TOU hours ' + tou.hourly[23] + '/' + tou.hourly[10]);

const mins = C.parsePricing('$0.24/min >=60kW; $0.12/min <60kW', 250);
assert(mins.parsed && mins.perMin === 0.12 && mins.convertedFromMin && Math.abs(mins.rate - 0.144) < 1e-9, 'per-minute converted ' + JSON.stringify(mins));

const obj = C.parsePricing({kind: 'paid', per_kwh_min: 0.26, per_kwh_max: 0.26, text: '$0.26/kWh; other tariffs for older cars'});
assert(obj.parsed && Math.abs(obj.rate - 0.26) < 1e-9, 'ChargeAlong cost object');

const saved = C.resolvePrice({tesla: true, network: 'Tesla'}, {hourly: Array(24).fill(0.23)}, null);
assert(saved.source === 'saved' && saved.badge === 'Saved' && saved.rate === 0.23, 'saved wins');

const reported = C.resolvePrice({tesla: false, network: 'Electrify America', rawPrice: '$0.56/kWh', parsed: C.parsePricing('$0.56/kWh')}, null, null);
assert(reported.source === 'reported' && reported.badge === 'Reported', 'reported badge');

const est = C.resolvePrice({tesla: false, network: 'Electrify America', rawPrice: ''}, null, null);
assert(est.source === 'estimate' && /Est\. network/.test(est.badge) && /Electrify America typical/.test(est.label), 'network estimate ' + est.label);

const unlisted = C.resolvePrice({tesla: false, network: 'ChargePoint Network', rawPrice: ''}, null, null);
assert(unlisted.source === 'unlisted' && unlisted.badge === 'Unlisted' && unlisted.label === 'Rate not listed', 'unlisted');

const ranked = C.rankStations([
  {id: 1, name: 'Tesla expensive', tesla: true, lat: 36, lon: -115, mile: 10, off: 0.2, kw: 250, network: 'Tesla', priceInfo: {source: 'reported', badge: 'Reported', rate: 0.49, label: '$0.49/kWh'}},
  {id: 'nt:ca:ea', name: 'EA cheap', tesla: false, lat: 36.1, lon: -115.1, mile: 40, off: 0.4, kw: 350, network: 'Electrify America', connectors: ['ccs1'], priceInfo: {source: 'reported', badge: 'Reported', rate: 0.31, label: '$0.31/kWh'}},
  {id: 2, name: 'Unknown', tesla: true, lat: 36.2, lon: -115.2, mile: 20, off: 0.1, kw: 150, network: 'Tesla', priceInfo: {source: 'unlisted', badge: 'Unlisted', rate: null, label: 'Rate not listed'}}
], {range: 300, kpm: 0.3, buffer: 10, chargeTo: 80, sort: 'cheap'});
assert(ranked[0].name === 'EA cheap', 'cheapest first ' + ranked.map(s => s.name).join(','));
assert(ranked[0].ccsAdapter === true, 'CCS adapter badge');
assert(ranked[2].rate == null, 'unlisted last');
assert(C.filterNetwork(ranked, 'nontesla').every(s => !s.tesla), 'non-tesla filter');
assert(C.filterNetwork(ranked, 'tesla').every(s => s.tesla), 'tesla filter');
assert(!C.isDcFast({name: 'Holiday Inn - Tesla Destination', tesla: true, kw: 16, connectors: ['TESLA']}), 'skip destination L2');
assert(C.isDcFast({name: 'Baker Supercharger', tesla: true, kw: 250, connectors: ['NACS'], dcFast: true}), 'keep DC fast');

const merged = C.mergeStations([
  {id: 192, tesla: true, name: 'St. George', lat: 37.12, lon: -113.58, network: 'Tesla', kw: 150},
  {id: 'nt:ca:x', tesla: true, name: 'St. George Supercharger', lat: 37.1201, lon: -113.5801, network: 'Tesla', kw: 250, rawPrice: '$0.23/kWh'}
]);
assert(merged.length === 1 && merged[0].id === 192, 'merge tesla duplicates');

console.log('chargers.test.js ok');
