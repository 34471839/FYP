import { boundaries, neighbors } from './map-geometry.js';

const NS = 'http://www.w3.org/2000/svg';
const WIDTH = 820;
const HEIGHT = 310;
const WEST = 98.65;
const NORTH = 8.12;
const project = (lon, lat) => [(lon - WEST) * 38, (NORTH - lat) * 38.093];
const instances = new WeakMap();
let nextId = 0;
const palette = [
  [0, [217, 240, 234]], [60, [174, 219, 202]], [80, [111, 194, 166]],
  [93, [54, 162, 137]], [100, [21, 128, 115]]
];

function fill(value) {
  const v = Math.min(100, Math.max(0, value));
  for (let i = 1; i < palette.length; i++) {
    const [hi, b] = palette[i];
    if (v <= hi) {
      const [lo, a] = palette[i - 1];
      const t = (v - lo) / (hi - lo);
      return 'rgb(' + a.map((c, j) => Math.round(c + (b[j] - c) * t)).join(',') + ')';
    }
  }
}
function svgNode(type, attributes = {}, label) {
  const node = document.createElementNS(NS, type);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  if (label !== undefined) node.textContent = label;
  return node;
}
function textAt(lon, lat, content, attrs = {}) {
  const [x, y] = project(lon, lat);
  return svgNode('text', {x, y, 'text-anchor':'middle', ...attrs}, content);
}

const css = `
.my-atlas { position:relative; background:#e6f2f4; border-radius:inherit; isolation:isolate; overflow:hidden; color:#264752; }
.my-atlas svg { width:100%; height:auto; display:block; touch-action:manipulation; }
.my-atlas svg text { font-family:Inter,system-ui,sans-serif; }
.my-atlas .my-grid line { stroke:#a6c6ce; stroke-width:.65; opacity:.62; stroke-dasharray:2.5 3.5; }
.my-atlas .my-grid text { fill:#678c94; font:9px ui-monospace,monospace; }
.my-atlas .my-land { fill:#e0e8df; stroke:#bdcfc9; stroke-width:.7; }
.my-atlas .my-state { cursor:pointer; outline:none; }
.my-atlas .my-shape { stroke:#effcf5; stroke-width:.85; stroke-linejoin:round; paint-order:stroke fill; }
.my-atlas .my-state:is(:hover,:focus-visible) .my-shape { stroke:#104f55; stroke-width:2.8; paint-order:fill stroke; }
.my-atlas .my-state:focus-visible .my-dot { stroke:#143d4b; stroke-width:2.6; }
.my-atlas .my-tag { fill:#183e3d; stroke:#e1f5eb; stroke-width:2.8; stroke-linejoin:round; paint-order:stroke; font-size:12.5px; font-weight:650; letter-spacing:.2px; pointer-events:none; }
.my-atlas .my-dot { fill:#1d5f5c; stroke:#f1faf5; stroke-width:1.5; }
.my-atlas .my-context { font-size:10.8px; font-weight:600; fill:#748980; letter-spacing:2.6px; }
.my-atlas .my-sea { fill:#688e9c; font-family:Georgia,serif; font-style:italic; font-size:18px; letter-spacing:.7px; }
.my-map-key { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:.38rem .8rem; font: .75rem/1.35 Inter,system-ui,sans-serif; color:#42636c; padding:.45rem .9rem; border-top:1px solid #cadae0; background:#f2f8f8; }
.my-map-scale { display:flex; align-items:center; flex-wrap:wrap; gap:.4rem; }
.my-map-scale b { font-weight:600; }
.my-map-gradient { width:3.8rem;height:.45rem;border-radius:1rem; background:linear-gradient(to right,#d9f0ea,#aedbca 60%,#6fc2a6 80%,#36a289 93%,#158073);border:1px solid #b2cbc6; }
.my-map-missing { margin-left:.45rem; width:.6rem; height:.6rem; border:1px solid #a9beb9; background:repeating-linear-gradient(135deg,#d6e6e1 0 2px,#b3cbc3 2px 3px); }
.my-map-attribution { color:#57717a; font-size:.7rem; }
.my-map-attribution a { color:inherit; text-decoration:underline; text-underline-offset:2px; }
.my-map-tip { pointer-events:none; position:absolute; z-index:2; max-width:calc(100% - 10px); box-sizing:border-box; padding:.44rem .68rem; background:#173e43; color:white; font:500 .8rem/1.35 Inter,system-ui,sans-serif; box-shadow:0 4px 15px #14495422; border-radius:.32rem; }
.my-map-tip[hidden]{display:none}
@media(max-width:560px) { .my-atlas .my-context{font-size:14px;} .my-atlas .my-tag{font-size:18px;} .my-atlas .my-small-label { display:none; } .my-map-key { padding:.35rem .55rem; } }
`;

function createMap(host) {
  const serial = ++nextId;
  const hatch = 'myatlas-nodata-' + serial;
  const wrapper = document.createElement('div');
  wrapper.className = 'my-atlas';
  const style = document.createElement('style');
  style.textContent = css;
  const svg = svgNode('svg', {viewBox:`0 0 ${WIDTH} ${HEIGHT}`,role:'group','aria-label':'Healthcare access by Malaysian state and federal territory. Select a region for details.'});
  wrapper.append(style, svg);
  const defs = svgNode('defs');
  const pattern = svgNode('pattern', {id:hatch,width:5,height:5,patternUnits:'userSpaceOnUse'});
  pattern.append(svgNode('rect',{width:5,height:5,fill:'#d6e6e1'}),svgNode('path',{d:'M-1 1L1 -1 M0 5L5 0 M4 6L6 4',stroke:'#b3cbc3','stroke-width':1}));
  defs.append(pattern);
  svg.append(defs);
  const land = svgNode('g', {class:'my-land','aria-hidden':'true'});
  for (const d of neighbors) land.append(svgNode('path', {d,'fill-rule':'evenodd'}));
  svg.append(land);
  const grid = svgNode('g',{class:'my-grid','aria-hidden':'true'});
  for (let lon = 100; lon <= 120; lon += 2) {
    const [x] = project(lon, NORTH);
    grid.append(svgNode('line', {x1:x,x2:x,y1:0,y2:HEIGHT}));
    if (lon % 4 === 0) grid.append(svgNode('text',{x:x+3,y:12},lon + '°E'));
  }
  for (let lat = 2; lat <= 8; lat += 2) {
    const [,y] = project(WEST,lat);
    grid.append(svgNode('line',{x1:0,x2:WIDTH,y1:y,y2:y}));
    if(lat<8)grid.append(svgNode('text',{x:4,y:y-4},lat+'°N'));
  }
  svg.append(grid);

  const stateNodes = new Map();
  const tip = document.createElement('div');
  tip.className = 'my-map-tip';
  tip.hidden = true;
  const state = {wrapper,hatch,stateNodes,rows:new Map(),onSelect:null};
  function hide() { tip.hidden = true; }
  function show(name, evt, group) {
    const row = state.rows.get(name);
    tip.textContent = describe(row, name);
    tip.hidden = false;
    const rect = wrapper.getBoundingClientRect();
    const shapeRect = group.getBoundingClientRect();
    const mouse = evt.type.startsWith('pointer');
    const x = (mouse ? evt.clientX : shapeRect.left + shapeRect.width / 2) - rect.left;
    const y = (mouse ? evt.clientY : shapeRect.top + shapeRect.height / 2) - rect.top;
    tip.style.left = Math.max(4, Math.min(x + 9, rect.width - tip.offsetWidth - 4)) + 'px';
    tip.style.top = Math.max(4, Math.min(y - tip.offsetHeight - 9,rect.height - tip.offsetHeight - 4)) + 'px';
  }
  const anchorPoints = {
    'W.P. Kuala Lumpur':[101.69,3.14],'W.P. Putrajaya':[101.69,2.92],
    'W.P. Labuan':[115.22,5.33], 'Pulau Pinang':[100.31,5.37],Perlis:[100.22,6.45]
  };
  // Render federal territories last so surrounding state polygons cannot cover them.
  const ordered = Object.entries(boundaries).sort(([a],[b]) => Number(a in anchorPoints) - Number(b in anchorPoints));
  for (const [name,d] of ordered) {
    const group = svgNode('g',{class:'my-state',role:'button',tabindex:0,'data-state':name});
    const shape = svgNode('path',{class:'my-shape',d,'fill-rule':'evenodd'});
    group.append(shape);
    if (name in anchorPoints) {
      const [cx,cy] = project(...anchorPoints[name]);
      group.append(svgNode('circle',{cx,cy,r:3.6,fill:'transparent'}));
      if (name.startsWith('W.P.')) group.append(svgNode('circle',{cx,cy,r:1.9,class:'my-dot'}));
    }
    group.addEventListener('pointerenter',e=>show(name,e,group));
    group.addEventListener('pointermove',e=>show(name,e,group));
    group.addEventListener('pointerleave',hide);
    group.addEventListener('focus',e=>show(name,e,group));
    group.addEventListener('blur',hide);
    const select = () => { hide(); state.onSelect?.(state.rows.get(name)?.name || name); };
    group.addEventListener('click', select);
    group.addEventListener('keydown', e=>{
      if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
      if(e.key === 'Escape') hide();
    });
    stateNodes.set(name,{group,shape});
    svg.append(group);
  }
  const labels = svgNode('g',{'aria-hidden':'true','pointer-events':'none'});
  for(const [lon,lat,label] of [[100.2,7.35,'THAILAND'],[114.3,.66,'INDONESIA']]) labels.append(textAt(lon,lat,label,{class:'my-context'}));
  labels.append(textAt(108.5,4.15,'South China Sea',{class:'my-sea'}));
  for(const [lon,lat,label,secondary] of [
    [102.55,3.86,'Pahang',true], [103.46,2.10,'Johor',false],
    [101.08,3.16,'Selangor',true], [112.85,2.55,'Sarawak',false],[117.08,5.5,'Sabah',false],
  ]) labels.append(textAt(lon,lat,label,{class:'my-tag'+(secondary?' my-small-label':'')}));
  const north = svgNode('g',{transform:'translate(792 33)', 'aria-hidden':'true'});
  north.append(svgNode('text',{'text-anchor':'middle',y:-7,fill:'#48646d','font-size':11,'font-weight':650},'N'),
               svgNode('path',{d:'M0 0L-4.6 15L0 10.7L4.6 15Z',fill:'#4d6b74'}));
  labels.append(north);
  svg.append(labels);
  const key = document.createElement('div');
  key.className = 'my-map-key';
  key.innerHTML = '<span class="my-map-scale"><b>Care access</b> 0% <span class="my-map-gradient" aria-hidden="true"></span> 100% <span class="my-map-missing" aria-hidden="true"></span> No estimate</span><span class="my-map-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OSM contributors</a> · <a href="https://www.geoboundaries.org/" target="_blank" rel="noopener">geoBoundaries</a> · <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a></span>';
  wrapper.append(tip,key);
  host.replaceChildren(wrapper);
  return state;
}

function canonical(name) {
  const short = name.replace(/^(?:W\.?P\.?|Wilayah Persekutuan|Federal Territory of)\s+/i, '');
  if (['Kuala Lumpur','Labuan','Putrajaya'].includes(short)) return 'W.P. ' + short;
  return ({Penang:'Pulau Pinang', Malacca:'Melaka'})[short] || short;
}
function describe(row, name) {
  if(!row || !Number.isFinite(row.access)) return name + ' · No access estimate';
  return name + ' · ' + row.access.toFixed(1) + '% care access';
}
/** Redraw state fills in place. Access is a percentage; null indicates no sample. */
export function renderMap(element, regions = [], onSelect) {
  let state = instances.get(element);
  if (!state || state.wrapper.parentElement !== element) {
    state = createMap(element);
    instances.set(element,state);
  }
  state.onSelect = onSelect;
  state.rows = new Map(regions.map(row => [canonical(row.name),row]));
  state.stateNodes.forEach(({group,shape}, name)=>{
    const row = state.rows.get(name);
    shape.setAttribute('fill',Number.isFinite(row?.access) ? fill(row.access) : 'url(#' + state.hatch + ')');
    group.setAttribute('aria-label',describe(row,name));
  });
}
