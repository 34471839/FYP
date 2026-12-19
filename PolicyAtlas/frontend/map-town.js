const $ = (id) => document.getElementById(id),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rand(i, d, s) {
  let h =
    Math.imul(i + 17, 0x85ebca6b) ^
    Math.imul(d + 31, 0xc2b2ae35) ^
    Math.imul(s + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const cols = 8,
  rows = 6,
  blocks = [],
  homes = [],
  jobs = [],
  schools = [],
  parks = [];
for (let j = 0; j < rows; j++)
  for (let i = 0; i < cols; i++) {
    let k = j * cols + i,
      kind =
        {
          5: "clinic",
          19: "public",
          28: "market",
          41: "memorial",
          10: "school",
          39: "school",
          17: "park",
          30: "park",
          7: "park",
          35: "office",
          11: "office",
          25: "office",
          45: "market",
        }[k] || "homes";
    blocks.push({ i, j, k, kind });
    if (kind === "homes") homes.push(k);
    if (["office", "market", "school", "public", "clinic"].includes(kind))
      jobs.push(k);
    if (kind === "school") schools.push(k);
    if (kind === "park" || kind === "market") parks.push(k);
  }
const pick = (a, v) => a[Math.floor(v * a.length)],
  first = [
    "Aina",
    "Daniel",
    "Mei",
    "Amir",
    "Ravi",
    "Chloe",
    "Irfan",
    "Sara",
    "Jia",
    "Arun",
    "Nur",
    "Adam",
    "Hana",
    "Ray",
    "Devi",
    "Kai",
  ],
  last = [
    "Lim",
    "Tan",
    "Rahman",
    "Lee",
    "Kumar",
    "Wong",
    "Ismail",
    "Chan",
    "Aziz",
    "Ng",
    "Liew",
    "Raj",
  ];
let census = [];
function prepareMap(ages) {
  census = ages.map((age, i) => {
    const work =
      age < 18
        ? pick(schools, rand(i, 0, 2))
        : age < 65
          ? pick(jobs, rand(i, 0, 2))
          : pick(parks, rand(i, 0, 2));
    return {
      age,
      home: pick(homes, rand(i, 0, 1)),
      work,
      leisure: pick(parks, rand(i, 0, 3)),
      shift: rand(i, 0, 4) * 2.8 - 1.4,
      color: pick(
        [
          "#355366",
          "#bc5a4f",
          "#426d55",
          "#8c596d",
          "#525687",
          "#bf792f",
          "#33798a",
        ],
        rand(i, 0, 7),
      ),
    };
  });
}
let live,
  base,
  selected = 52,
  follow = false,
  paused = true,
  speed = 1,
  hour = 8.5,
  zoom = 1,
  panX = 0,
  panY = 0,
  displayed = [],
  lastPaint = 0;
const cn = $("map"),
  ctx = cn.getContext("2d"),
  tile = document.createElement("canvas");
tile.width = 1520;
tile.height = 900;
const bg = tile.getContext("2d");
function iso(x, y, z = 0) {
  return [660 + (x - y) * 88, 53 + (x + y) * 47 - z];
}
function poly(c, points, fill, stroke) {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = 0.7;
    c.stroke();
  }
}
function flat(x, y, w, h, col, z = 0) {
  poly(
    bg,
    [iso(x, y, z), iso(x + w, y, z), iso(x + w, y + h, z), iso(x, y + h, z)],
    col,
  );
}
function ellipse(c, x, y, rx, ry, col) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = col;
  c.fill();
}
function cube(x, y, w, h, z, top, left, right, base = 0) {
  let corners = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    a = corners.map((p) => iso(...p, base)),
    b = corners.map((p) => iso(...p, z + base));
  poly(bg, [a[3], a[2], b[2], b[3]], left);
  poly(bg, [a[2], a[1], b[1], b[2]], right);
  poly(bg, b, top);
}
function tree(x, y, s = 1) {
  let [a, b] = iso(x, y);
  ellipse(bg, a + 5, b, 11 * s, 5 * s, "#4b755e55");
  bg.fillStyle = "#76654b";
  bg.fillRect(a - 1.7 * s, b - 18 * s, 3.4 * s, 18 * s);
  ellipse(bg, a, b - 18 * s, 9 * s, 13 * s, "#38705c");
  ellipse(bg, a - 3 * s, b - 22 * s, 7 * s, 10 * s, "#60965e");
  ellipse(bg, a - 5 * s, b - 25 * s, 3.5 * s, 5 * s, "#82aa6d");
}
function house(x, y, w, h, z, roof) {
  cube(x + 0.04, y + 0.03, w, h, 3, "#a2aa91", "#a2aa91", "#8d9a86");
  cube(x, y, w, h, z, "#f5dfb0", "#ecd3a5", "#c3b79d");
  for (let u = 0.18; u < 0.95; u += 0.31)
    cube(
      x + w * u,
      y + h,
      0.05,
      0.008,
      5,
      "#7fa9aa",
      "#61878b",
      "#61878b",
      z * 0.38,
    );
  for (let u = 0.18; u < 0.91; u += 0.32)
    cube(
      x + w,
      y + h * u,
      0.008,
      0.05,
      5,
      "#73979c",
      "#597981",
      "#597981",
      z * 0.4,
    );
  let A = iso(x - 0.02, y - 0.02, z),
    B = iso(x + w + 0.02, y - 0.02, z),
    C = iso(x + w + 0.02, y + h + 0.02, z),
    D = iso(x - 0.02, y + h + 0.02, z),
    E = iso(x + w / 2, y - 0.02, z + 10),
    F = iso(x + w / 2, y + h + 0.02, z + 10);
  poly(bg, [A, D, F, E], roof[0]);
  poly(bg, [B, C, F, E], roof[1]);
  poly(bg, [C, D, F], roof[2]);
}
const roofs = [
  ["#d18563", "#ae624d", "#f0c19c"],
  ["#809d9b", "#527a79", "#c5c5ac"],
  ["#d5b47c", "#aa8a61", "#e7cf9e"],
];
function building(b) {
  let { i: x, j: y, k, kind } = b;
  flat(x + 0.065, y + 0.065, 0.87, 0.87, "#e4d8b8");
  flat(
    x + 0.11,
    y + 0.11,
    0.78,
    0.78,
    ["park", "memorial", "homes"].includes(kind) ? "#a6bd83" : "#c3c7b0",
  );
  if (kind === "homes") {
    for (const [n, [u, v]] of [
      [0.15, 0.15],
      [0.52, 0.17],
      [0.16, 0.57],
      [0.55, 0.57],
    ].entries())
      house(
        x + u,
        y + v,
        0.26,
        0.23,
        13 + rand(k, n, 8) * 8,
        roofs[(k + n) % 3],
      );
    tree(x + 0.84, y + 0.81, 0.65);
  } else if (kind === "park" || kind === "memorial") {
    flat(x + 0.46, y + 0.12, 0.075, 0.75, "#e2d3ac");
    flat(x + 0.15, y + 0.46, 0.69, 0.07, "#e2d3ac");
    for (let n = 0; n < 10; n++) {
      let u = 0.18 + (n % 3) * 0.27,
        v = 0.17 + Math.floor(n / 3) * 0.19;
      if (kind === "park" || n < 3)
        tree(x + u, y + v, 0.65 + rand(k, n, 9) * 0.65);
      else cube(x + u, y + v, 0.065, 0.04, 6, "#e9e2cd", "#c8c6b6", "#a6a99e");
    }
  } else if (kind === "market") {
    for (let n = 0; n < 6; n++) {
      let u = 0.16 + (n % 2) * 0.36,
        v = 0.17 + Math.floor(n / 2) * 0.23;
      cube(x + u, y + v, 0.29, 0.15, 10, "#e8d8a2", "#c49c67", "#ad845e");
      for (let t = 0; t < 5; t++)
        flat(
          x + u + t * 0.058,
          y + v,
          0.058,
          0.15,
          t % 2 ? "#f4dfb0" : "#bc6d53",
          11,
        );
    }
  } else {
    let z = kind === "office" ? 52 : kind === "public" ? 43 : 27;
    cube(x + 0.17, y + 0.18, 0.6, 0.49, z, "#ede9d6", "#d5ccb4", "#acb3a1");
    for (let l = 8; l < z; l += 10)
      for (let n = 0; n < 5; n++) {
        cube(
          x + 0.19 + n * 0.11,
          y + 0.67,
          0.075,
          0.008,
          4,
          "#688988",
          "#74999b",
          "#698688",
          l,
        );
        cube(
          x + 0.77,
          y + 0.2 + n * 0.091,
          0.008,
          0.06,
          4,
          "#668b90",
          "#698688",
          "#608284",
          l,
        );
      }
    cube(
      x + 0.22,
      y + 0.23,
      0.49,
      0.38,
      4,
      kind === "school" ? "#ae7155" : "#acc3b5",
      "#829a8b",
      "#80978a",
      z,
    );
    if (kind === "public" || kind === "clinic") {
      flat(x + 0.4, y + 0.28, 0.09, 0.28, "#fffcdf", z + 5);
      flat(x + 0.31, y + 0.38, 0.27, 0.08, "#fffcdf", z + 5);
    }
    tree(x + 0.82, y + 0.8, 0.8);
    tree(x + 0.2, y + 0.84, 0.7);
  }
}
function terrain() {
  bg.clearRect(0, 0, 1520, 900);
  let g = bg.createLinearGradient(0, 0, 500, 900);
  g.addColorStop(0, "#d5e6c9");
  g.addColorStop(0.55, "#b8d5b7");
  g.addColorStop(1, "#99cec6");
  bg.fillStyle = g;
  bg.fillRect(0, 0, 1520, 900);
  for (let n = 0; n < 900; n++) {
    let x = rand(n, 1, 44) * 1520,
      y = rand(n, 2, 44) * 900;
    ellipse(bg, x, y, 1.8, 1, "#8ea68e38");
  }
  flat(-1.8, 6.02, 12, 4, "#83c3bb");
  for (let n = 0; n < 750; n++)
    flat(
      -1.8 + rand(n, 0, 50) * 12,
      6.04 + rand(n, 1, 50) * 4,
      0.04 + rand(n, 2, 50) * 0.15,
      0.016,
      "#b4dbca",
    );
  for (let j = -2; j < 8; j++)
    for (let i = -2; i < 10; i++)
      if ((i < 0 || j < 0 || i >= 8) && j < 6)
        for (let n = 0; n < 7; n++)
          tree(
            i + rand(i + 40, j + 10, n),
            j + rand(j + 10, i + 40, n),
            0.85 + rand(n, i + 40, j + 10) * 0.7,
          );
  flat(-0.09, -0.09, 8.18, 6.17, "#bcbaaa");
  for (let n = 0; n <= 8; n++)
    for (let s = 0; s < 60; s += 2)
      flat(n - 0.006, s / 10, 0.012, 0.082, "#f1e8cf");
  for (let n = 0; n <= 6; n++)
    for (let s = 0; s < 80; s += 2)
      flat(s / 10, n - 0.006, 0.082, 0.012, "#f1e8cf");
  for (let k = 0; k < 3; k++) {
    let x = 2 + k * 1.8;
    flat(x, 6.03, 0.15, 0.55, "#a68560");
    for (let n = 0; n < 8; n++)
      flat(x, 6.06 + n * 0.061, 0.15, 0.01, "#d0b895");
    let [a, b] = iso(x + 0.28, 6.39);
    poly(
      bg,
      [
        [a - 12, b],
        [a - 5, b - 5],
        [a + 13, b - 2],
        [a + 6, b + 4],
      ],
      "#ede3bb",
    );
    poly(
      bg,
      [
        [a - 7, b],
        [a - 3, b - 2],
        [a + 8, b - 1],
        [a + 4, b + 2],
      ],
      "#936e52",
    );
  }
  for (const b of [...blocks].sort(
    (a, b) => a.i + a.j - b.i - b.j || a.i - b.i,
  ))
    building(b);
}
terrain();
function anchor(k, i) {
  let b = blocks[k];
  return [
    b.i + 0.12 + rand(i, 0, 16) * 0.75,
    b.j + 0.025 + rand(i, 0, 17) * 0.035,
  ];
}
function route(a, b, t, i) {
  const road = Math.round(a[0]),
    pts = [a, [road, a[1]], [road, b[1]], b];
  let seg = [],
    sum = 0;
  for (let j = 0; j < 3; j++) {
    let len =
      Math.abs(pts[j + 1][0] - pts[j][0]) + Math.abs(pts[j + 1][1] - pts[j][1]);
    seg.push(len);
    sum += len;
  }
  let d = t * sum;
  for (let j = 0; j < 3; j++) {
    if (d <= seg[j] && seg[j] > 0) {
      let f = d / seg[j];
      return [
        pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f,
        pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f,
      ];
    }
    d -= seg[j];
  }
  return b;
}
function motion(i) {
  const c = census[i],
    p = live.people[i],
    home = anchor(c.home, i),
    t = hour - c.shift,
    weekend = live.day % 7 === 0 || live.day % 7 === 6,
    dest =
      p.state === "ill" ||
      (p.state === "recovering" && live.day === p.recovered)
        ? p.site
        : weekend
          ? c.leisure
          : c.work;
  if (p.state === "deceased" || p.state === "buried") {
    if (
      p.state === "deceased" &&
      live.day === p.death + 1 &&
      hour >= 9 &&
      hour < 13
    )
      return {
        xy: route(home, anchor(41, i), (hour - 9) / 4, i),
        out: true,
        act: "Funeral procession",
        funeral: true,
      };
    return {
      xy: p.state === "buried" ? anchor(41, i) : home,
      out: false,
      act:
        p.state === "buried"
          ? "Memorial Gardens"
          : "At home · awaiting funeral",
    };
  }
  let way = [c.home, dest, c.leisure, c.home],
    times = [7, 15, 18],
    xy = home,
    out = false,
    act = "At home";
  if (p.state === "recovering" && live.day > p.recovered)
    return { xy, out, act: "Resting at home" };
  if (p.state === "ill") {
    way = [c.home, dest, c.home];
    times = [7, 18];
  }
  for (let n = 0; n < times.length; n++) {
    if (t < times[n]) break;
    let a = anchor(way[n], i),
      b = anchor(way[n + 1], i),
      dur = 1.8 + rand(i, 0, 21) * 0.9;
    const working =
      n === 0 && p.state === "well" && !weekend && c.age >= 18 && c.age < 65;
    const destination = working ? "work" : placeName(way[n + 1]);
    if (t < times[n] + dur) {
      return {
        xy: route(a, b, (t - times[n]) / dur, i),
        out: true,
        act:
          destination === "home" ? "Walking home" : "Walking to " + destination,
      };
    }
    xy = b;
    act = working ? "At work" : destination;
    out =
      p.state === "ill" || ["park", "market"].includes(blocks[way[n + 1]].kind);
  }
  if (out) {
    xy = [xy[0], xy[1] + 0.015 * Math.sin(hour + i)];
  }
  return { xy, out, act };
}
function placeName(k) {
  return {
    homes: "home",
    market: "the market",
    office: "work",
    school: "school",
    public: "the public hospital",
    clinic: "the private clinic",
    park: "the park",
    memorial: "Memorial Gardens",
  }[blocks[k].kind];
}
const labels = [
  [19, "Public hospital"],
  [5, "Private clinic"],
  [41, "Memorial Gardens"],
  [28, "Central market"],
  [10, "School"],
];
function geometry() {
  const r = cn.getBoundingClientRect(),
    dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (
    cn.width !== Math.round(r.width * dpr) ||
    cn.height !== Math.round(r.height * dpr)
  ) {
    cn.width = Math.round(r.width * dpr);
    cn.height = Math.round(r.height * dpr);
  }
  const scale = Math.min(r.width / 1260, r.height / 740) * zoom;
  return { w: r.width, h: r.height, dpr, scale };
}
function draw() {
  if (!live) return;
  const { w, h, dpr, scale } = geometry(),
    sp = motion(selected),
    focus = iso(...sp.xy);
  if (follow) {
    panX = (740 - focus[0]) * scale;
    panY = (375 - focus[1]) * scale;
  }
  const ox = w / 2 - 740 * scale + panX,
    oy = h / 2 - 375 * scale + panY;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#bdd8c4";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(tile, ox, oy, 1520 * scale, 900 * scale);
  const now = [];
  for (let i = 0; i < 10000; i++) {
    let m = i === selected ? sp : motion(i);
    if (!m.out && i !== selected) continue;
    let [x, y] = iso(...m.xy);
    x = ox + x * scale;
    y = oy + y * scale;
    if (x < 0 || y < 0 || x > w || y > h) continue;
    now.push({ i, x, y, m });
  }
  now.sort((a, b) => a.y - b.y);
  displayed = now;
  const s = Math.max(0.44, scale),
    step = hour * 19;
  if (live.burials) {
    let grave = 0;
    for (let i = 0; i < 10000; i++) {
      if (live.people[i].state !== "buried") continue;
      let b = blocks[41],
        gx = b.i + 0.15 + (grave % 8) * 0.09,
        gy = b.j + 0.5 + (Math.floor(grave / 8) % 4) * 0.1;
      grave++;
      let [a, y] = iso(gx, gy);
      ctx.fillStyle = "#5e695e";
      ctx.fillRect(
        ox + a * scale - 1.5 * s,
        oy + y * scale - 4 * s,
        3 * s,
        4 * s,
      );
      ctx.fillStyle = "#faf2cf";
      ctx.fillRect(
        ox + a * scale - 1.5 * s,
        oy + y * scale - 5 * s,
        3 * s,
        2 * s,
      );
      if (grave >= 32) break;
    }
  }
  for (const { i, x, y, m } of now) {
    let p = live.people[i];
    if (!m.out) continue;
    if (m.funeral) {
      ctx.fillStyle = "#5b5254";
      ctx.fillRect(x - 5 * s, y - 4 * s, 10 * s, 4 * s);
      ctx.fillStyle = "#efdfcd";
      ctx.fillRect(x - s, y - 5 * s, 2 * s, 4 * s);
      for (let k = 0; k < 3; k++) {
        let fx = x - (8 + k * 4) * s,
          fy = y + (3 + k) * s;
        ctx.fillStyle = "#576161";
        ctx.fillRect(fx, fy - 4 * s, 2.5 * s, 4 * s);
        ctx.fillStyle = "#bc9877";
        ctx.fillRect(fx, fy - 6 * s, 2 * s, 2 * s);
      }
      continue;
    }
    let swing = m.act.startsWith("Walking") ? Math.sin(step + i) * 1.1 : 0;
    ctx.fillStyle = "#394e50";
    ctx.fillRect(x - 1.15 * s, y - 2 * s, 1 * s, (2.3 + swing) * s);
    ctx.fillRect(x + 0.15 * s, y - 2 * s, 1 * s, (2.3 - swing) * s);
    ctx.fillStyle =
      p.state === "ill"
        ? "#b45129"
        : p.state === "recovering"
          ? "#007c72"
          : census[i].color;
    ctx.fillRect(x - 1.65 * s, y - 5.1 * s, 3.3 * s, 3.8 * s);
    ctx.fillStyle = ["#be8762", "#dfae83", "#93694e"][i % 3];
    ctx.fillRect(x - 1.15 * s, y - 7.1 * s, 2.3 * s, 2.1 * s);
  }
  for (const [k, label] of labels) {
    let b = blocks[k],
      [x, y] = iso(b.i + 0.45, b.j + 0.45, k === 19 ? 61 : 45);
    x = ox + x * scale;
    y = oy + y * scale;
    if (x < 15 || x > w - 15 || y < 30 || y > h - 18) continue;
    ctx.font = "600 " + clamp(scale * 14, 10, 15) + "px Inter, sans-serif";
    let tw = ctx.measureText(label).width;
    ctx.fillStyle = "#183f39e6";
    ctx.beginPath();
    ctx.roundRect(x - tw / 2 - 6, y - 13, tw + 12, 18, 5);
    ctx.fill();
    ctx.fillStyle = "#fff9e1";
    ctx.textAlign = "center";
    ctx.fillText(label, x, y);
    ctx.textAlign = "left";
  }
  let sx = ox + focus[0] * scale,
    sy = oy + focus[1] * scale;
  ctx.strokeStyle = "#fff2a9";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(sx, sy, 9, 4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#1d554c";
  ctx.beginPath();
  ctx.moveTo(sx, sy - 10);
  ctx.lineTo(sx - 4, sy - 18);
  ctx.lineTo(sx + 4, sy - 18);
  ctx.fill();
}
function nameOf(i) {
  return (
    first[Math.floor(rand(i, 0, 30) * first.length)] +
    " " +
    last[Math.floor(rand(i, 0, 31) * last.length)]
  );
}
function magnify(f) {
  zoom = clamp(zoom * f, 0.8, 5);
  draw();
}
$("plus").onclick = () => magnify(1.35);
$("minus").onclick = () => magnify(1 / 1.35);
$("home").onclick = () => {
  zoom = 1;
  panX = panY = 0;
  follow = false;
  draw();
  ui();
};
cn.onwheel = (e) => {
  e.preventDefault();
  magnify(e.deltaY < 0 ? 1.12 : 1 / 1.12);
};
let down = null;
cn.onpointerdown = (e) => {
  if (!live) return;
  cn.setPointerCapture(e.pointerId);
  down = { x: e.clientX, y: e.clientY, px: panX, py: panY, moved: false };
};
cn.onpointermove = (e) => {
  if (!down) return;
  const dx = e.clientX - down.x,
    dy = e.clientY - down.y;
  if (Math.hypot(dx, dy) > 4) down.moved = true;
  if (down.moved) {
    follow = false;
    panX = down.px + dx;
    panY = down.py + dy;
    draw();
  }
};
cn.onpointerup = (e) => {
  if (down && !down.moved) {
    let r = cn.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top,
      best = 16;
    for (let person of displayed) {
      let d = Math.hypot(person.x - x, person.y - y - 2);
      if (d < best) {
        best = d;
        selected = person.i;
      }
    }
    ui();
    draw();
  }
  down = null;
};
cn.onpointercancel = () => (down = null);
