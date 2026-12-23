// Regenerates public/data/map.json (coastlines: Natural Earth, public domain).
import fs from 'fs';import {feature} from 'topojson-client';import {geoMercator,geoPath} from 'd3-geo';
const root=process.argv[2];
const w=JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json'));
const W=440,H=800,p=geoMercator().center([-2.6,48.3]).scale(1290).translate([W/2,H/2]).clipExtent([[-5,-5],[W+5,H+5]]);
const path=geoPath(p).digits(1);
const land=feature(w,w.objects.countries).features.map(f=>({n:f.properties.name,d:path(f)})).filter(x=>x.d);
// Cyprus is far off the sheet, so it gets its own small box.
const box={x:318,y:704,w:112,h:84};
const p2=geoMercator().center([33.25,35.1]).scale(1900).translate([box.x+box.w/2,box.y+box.h/2+8]);
const cyprus=feature(w,w.objects.countries).features.filter(f=>/Cyprus/.test(f.properties.name)).map(f=>geoPath(p2).digits(1)(f));
const trips=JSON.parse(fs.readFileSync(root+'/public/data/trips.json')).trips;
const spots=Object.fromEntries(trips.filter(t=>t.at).map(t=>[t.year,(t.country==='Cyprus'?p2:p)([t.at[1],t.at[0]]).map(v=>Math.round(v))]));
fs.writeFileSync(root+'/public/data/map.json',JSON.stringify({w:W,h:H,land:land.map(l=>l.d),box,cyprus,spots}));
console.log(land.map(l=>l.n).join(),JSON.stringify(spots),fs.statSync(root+'/public/data/map.json').size)
