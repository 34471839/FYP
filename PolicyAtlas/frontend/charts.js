// All SVG coordinates are derived from simulated observations. Missing values are omitted.
export const fmt = (v, d = 1) =>
  Number.isFinite(v)
    ? v.toLocaleString("en-MY", {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      })
    : "N/A";
export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
export function spark(values, color) {
  const a = values.filter(Number.isFinite);
  if (a.length < 2) return "";
  const low = Math.min(...a),
    range = Math.max(...a) - low || 1;
  const pts = a
    .map(
      (v, i) =>
        (2 + (76 * i) / (a.length - 1)).toFixed(1) +
        "," +
        (26 - (18 * (v - low)) / range).toFixed(1),
    )
    .join(" ");
  return (
    '<svg class="spark" viewBox="0 0 80 34" aria-hidden="true"><polygon fill="' +
    color +
    '" opacity=".09" points="2,33 ' +
    pts +
    ' 78,33"/><polyline points="' +
    pts +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="2" stroke-linejoin="round"/></svg>'
  );
}
export function trajectory(samples, key, days) {
  const data = samples.filter((s) => Number.isFinite(s[key]));
  if (!data.length)
    return '<p class="load">No observations for this outcome.</p>';
  const w = 660,
    h = 180,
    L = 45,
    R = 14,
    T = 14,
    B = 28,
    iw = w - L - R,
    ih = h - T - B;
  const vals = data.map((d) => d[key]),
    isRate = ["access", "util"].includes(key),
    max = Math.max(...vals),
    min = Math.min(...vals);
  let step = isRate ? 5 : key === "gini" ? 0.02 : 0.5;
  while ((max - min) / step > 5) step *= 2;
  const lo = Math.max(0, Math.floor(min / step) * step - step),
    hi = Math.max(lo + step * 2, Math.ceil(max / step) * step + step);
  const x = (d) => L + (iw * d) / days,
    y = (v) => T + (ih * (hi - v)) / (hi - lo);
  const coord = data.map(
      (d) => x(d.day).toFixed(1) + "," + y(d[key]).toFixed(1),
    ),
    bottom = T + ih;
  let grid = "";
  for (let i = 0; i < 5; i++) {
    const v = lo + ((hi - lo) * i) / 4,
      yy = y(v);
    grid +=
      '<path d="M' +
      L +
      " " +
      yy +
      "H" +
      (w - R) +
      '" stroke="#dce5e4" stroke-dasharray="3 4"/><text x="' +
      (L - 7) +
      '" y="' +
      (yy + 4) +
      '" text-anchor="end">' +
      fmt(v, key === "gini" ? 2 : isRate ? 0 : 1) +
      (isRate ? "%" : "") +
      "</text>";
  }
  for (let i = 0; i < 5; i++) {
    const d = (days * i) / 4;
    grid +=
      '<text text-anchor="' +
      (i === 4 ? "end" : i === 0 ? "start" : "middle") +
      '" x="' +
      x(d) +
      '" y="' +
      (h - 5) +
      '">Day ' +
      Math.round(d) +
      "</text>";
  }
  return (
    '<svg viewBox="0 0 ' +
    w +
    " " +
    h +
    '" role="img" aria-label="Cumulative ' +
    esc(key) +
    " over " +
    days +
    ' simulated days"><defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#36b496" stop-opacity=".23"/><stop offset="1" stop-color="#36b496" stop-opacity=".015"/></linearGradient></defs>' +
    grid +
    '<polygon points="' +
    x(data[0].day) +
    "," +
    bottom +
    " " +
    coord.join(" ") +
    " " +
    x(data.at(-1).day) +
    "," +
    bottom +
    '" fill="url(#area)"/><polyline points="' +
    coord.join(" ") +
    '" fill="none" stroke="#148975" stroke-width="2.8" stroke-linejoin="round"/><circle cx="' +
    x(data.at(-1).day) +
    '" cy="' +
    y(data.at(-1)[key]) +
    '" r="3.7" fill="#168a76" stroke="white" stroke-width="1.5"/></svg>'
  );
}
export function plane(points) {
  const width = 420,
    height = 185,
    l = 63,
    r = 16,
    t = 12,
    b = 36,
    qs = points.map((p) => p.q),
    cs = points.map((p) => p.c / 1000);
  const bounds = (a) => {
    const lo = Math.min(0, ...a),
      hi = Math.max(0, ...a),
      pad = Math.max(0.01, (hi - lo) * 0.08);
    return [lo - pad, hi + pad];
  };
  const [ql, qh] = bounds(qs),
    [cl, ch] = bounds(cs),
    x = (q) => l + ((width - l - r) * (q - ql)) / (qh - ql),
    y = (c) => t + ((height - b - t) * (ch - c)) / (ch - cl);
  let dots = "";
  points.forEach((p) => {
    dots +=
      '<circle cx="' +
      x(p.q) +
      '" cy="' +
      y(p.c / 1000) +
      '" r="3.6" fill="#168b79" opacity=".62"><title>ΔQALYs ' +
      fmt(p.q, 2) +
      " · ΔRM " +
      fmt(p.c, 0) +
      "</title></circle>";
  });
  return (
    '<svg viewBox="0 0 420 185" role="img" aria-label="Incremental cost against QALYs for thirty pairs"><g stroke="#a8bcba"><path d="M' +
    x(0) +
    " " +
    t +
    "V149M" +
    l +
    " " +
    y(0) +
    'H404"/></g>' +
    dots +
    '<g font-size="11" fill="#526d70"><text x="6" y="14">RM ’000</text><text x="50" y="25" text-anchor="end">' +
    fmt(ch, 1) +
    '</text><text x="50" y="147" text-anchor="end">' +
    fmt(cl, 1) +
    '</text><text x="60" y="167">' +
    fmt(ql, 1) +
    '</text><text x="404" y="167" text-anchor="end">' +
    fmt(qh, 1) +
    '</text><text x="220" y="180" text-anchor="middle">Incremental QALYs</text></g></svg>'
  );
}
