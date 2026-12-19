import { BASE, DEFAULT, LIMITS, METRICS, VERSION, validate } from "./config.js";
import { REGIONS, DATA_VERSION } from "./data.js";
import { summary } from "./statistics.js";
import { renderMap } from "./map.js";
import { icon } from "./icons.js";
import { fmt, esc, spark, trajectory, plane } from "./charts.js";
import { listRuns, saveRun, deleteRun } from "./store.js";
import { guide } from "./guide.js";
import { serverRun } from "./service.js";
import { PROFILE } from "./profile.js";

const $ = (s) => document.querySelector(s),
  main = $("#main"),
  modal = $("#modal");
const views = {
  simulation: "Simulation",
  library: "Scenario library",
  compare: "Compare scenarios",
  guide: "Model guide",
};
const accents = [
  ["access", "heart", "#0a8a70", "#e0f4eb"],
  ["wait", "clock", "#3178b4", "#e4effa"],
  ["util", "bed", "#9064ae", "#f0e8f7"],
  ["gini", "equity", "#b17a2a", "#fcf1da"],
];
let page = "simulation",
  examples = [],
  saved = [],
  current = null,
  draft = { ...DEFAULT },
  busy = null,
  mapMode = "map",
  chartKey = "access",
  compareId = "",
  compareB = "",
  evaluation = null,
  toastTimer = null,
  storageOK = true;
let loadingError = "",
  runtime = "browser";
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
const btn = (action, label, symbol = "", cls = "") =>
  '<button type="button" class="btn ' +
  cls +
  '" data-act="' +
  action +
  '">' +
  (symbol ? icon(symbol) : "") +
  esc(label) +
  "</button>";
const header = (title, desc, actions = "") =>
  '<div class="head"><div><h1>' +
  title +
  "</h1><p>" +
  desc +
  '</p></div><div class="actions">' +
  actions +
  "</div></div>";
const cardHead = (title, sub = "", end = "", symbol = "") =>
  '<div class="card-head"><div><h2>' +
  (symbol ? icon(symbol) : "") +
  title +
  "</h2>" +
  (sub ? '<p class="sub">' + sub + "</p>" : "") +
  "</div>" +
  end +
  "</div>";
const table = (heads, rows) =>
  '<div class="tablewrap"><table><thead><tr>' +
  heads.map((s) => '<th scope="col">' + s + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (row) => "<tr>" + row.map((c) => "<td>" + c + "</td>").join("") + "</tr>",
    )
    .join("") +
  "</tbody></table></div>";
const metricList = (rows) =>
  '<dl class="metric-list">' +
  rows
    .map(([k, v]) => "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>")
    .join("") +
  "</dl>";
const allRuns = () => [
  ...examples,
  ...saved,
  ...(current && !examples.concat(saved).some((r) => r.id === current.id)
    ? [current]
    : []),
];
const find = (id) => allRuns().find((r) => r.id === id);
const options = (items, selected) =>
  items
    .map(
      ([v, l]) =>
        '<option value="' +
        esc(v) +
        '"' +
        (v === selected ? " selected" : "") +
        ">" +
        esc(l) +
        "</option>",
    )
    .join("");
const summaryOf = (r) => r.summary;
const numeric = (key, x) =>
  fmt(
    x,
    METRICS[key][1] === "RM" ||
      ["episodes", "citizens"].includes(METRICS[key][1])
      ? 0
      : key === "gini"
        ? 3
        : key === "qaly"
          ? 2
          : 1,
  );
const signed = (key, x) =>
  Number.isFinite(x) ? (x > 0 ? "+" : "") + numeric(key, x) : "N/A";
const bounds = (key, s) =>
  Number.isFinite(s.lo)
    ? numeric(key, s.lo) + " to " + numeric(key, s.hi)
    : "N/A";
function toast(s) {
  const t = $("#toast");
  t.textContent = s;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3600);
}
function dialog(title, content) {
  $(".modal-body").innerHTML =
    '<div class="between"><h2>' +
    esc(title) +
    '</h2><button type="button" data-act="close" class="icon-btn" aria-label="Close dialog">' +
    icon("close") +
    "</button></div>" +
    content;
  modal.setAttribute("aria-label", title);
  if (!modal.open) modal.showModal();
}
modal.addEventListener("click", (e) => {
  if (e.target === modal) modal.close();
});
function route() {
  page = views[location.hash.slice(1)] ? location.hash.slice(1) : "simulation";
  $("#sidebar").classList.remove("open");
  $("#menu").setAttribute("aria-expanded", "false");
  renderPage();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
function nav(p) {
  if (page === p) renderPage();
  else location.hash = p;
}
$("#menu").onclick = () =>
  $("#menu").setAttribute(
    "aria-expanded",
    String($("#sidebar").classList.toggle("open")),
  );
document
  .querySelectorAll("[data-nav]")
  .forEach((b) => (b.onclick = () => nav(b.dataset.nav)));
const currentConfig = () => busy?.config || current.config;
const statusName = () => (busy ? "Running policy" : current.name);
function context() {
  const c = currentConfig();
  return (
    '<div class="context"><span class="pill dot">' +
    esc(statusName()) +
    '</span><span class="sep"></span><span class="item">' +
    icon("users") +
    fmt(c.population, 0) +
    ' agents</span><span class="item">' +
    icon("calendar") +
    c.days +
    ' days</span><span class="item">' +
    icon("layers") +
    "30 paired runs</span></div>"
  );
}
function indicators() {
  const s = current.summary,
    h = busy?.frames?.length ? busy.frames : current.trace;
  return accents
    .map(([key, symbol, color, tint]) => {
      const isLive = !!busy?.frame,
        value = isLive ? busy.frame[key] : s.metrics[key].policy.mean,
        unit =
          key === "util" || key === "access"
            ? "%"
            : key === "wait"
              ? "days"
              : "",
        notes = {
          access: "Episodes reaching care",
          wait: "Among treated episodes",
          util: "Occupied inpatient bed-time",
          gini: "Lower is more equal",
        };
      return (
        '<article class="kpi" style="--accent:' +
        color +
        ";--tint:" +
        tint +
        '"><div class="kpi-label"><span class="icon-box">' +
        icon(symbol) +
        "</span>" +
        METRICS[key][0] +
        '</div><div class="between"><span class="kpi-value">' +
        fmt(value, key === "gini" ? 3 : 1) +
        '<small class="unit">' +
        unit +
        "</small></span>" +
        spark(
          h.map((x) => x[key]),
          color,
        ) +
        '</div><div class="kpi-note">' +
        notes[key] +
        "</div></article>"
      );
    })
    .join("");
}
function range(id, label, unit, left, right) {
  const [lo, hi] = LIMITS[id],
    v = draft[id];
  return (
    '<div class="control"><div class="between"><label for="c-' +
    id +
    '">' +
    label +
    '</label><output id="o-' +
    id +
    '" for="c-' +
    id +
    '">' +
    esc(unit(v)) +
    '</output></div><input type="range" data-key="' +
    id +
    '" id="c-' +
    id +
    '" min="' +
    lo +
    '" max="' +
    hi +
    '" value="' +
    v +
    '" style="--fill:' +
    (100 * (v - lo)) / (hi - lo) +
    '%"><div class="range-ends"><span>' +
    left +
    "</span><span>" +
    right +
    "</span></div></div>"
  );
}
const units = {
  subsidy: (v) => "RM " + v,
  insurance: (v) => v + "%",
  capacity: (v) => (v > 0 ? "+" : "") + v + "%",
  purchase: (v) => v + "%",
};
function controls() {
  return (
    '<section class="card policy-card">' +
    cardHead(
      "Policy controls",
      "Configure your intervention before running.",
      '<button data-act="reset" class="icon-btn" aria-label="Reset policy controls" title="Reset policy controls">' +
        icon("refresh") +
        "</button>",
      "sliders",
    ) +
    '<fieldset class="policy-body" style="margin:0;border:0;border-top:1px solid #e3ebeb;min-width:0" ' +
    (busy ? "disabled" : "") +
    ">" +
    range("subsidy", "Subsidy per visit", units.subsidy, "RM 0", "RM 500") +
    '<div class="control between"><label for="eligibility">Subsidy eligibility</label><select class="ctrl-select" id="eligibility" data-key="eligibility">' +
    options(
      ["B40", "B40 + M40", "Universal"].map((x) => [x, x]),
      draft.eligibility,
    ) +
    "</select></div>" +
    range(
      "insurance",
      "Insurance reimbursement",
      units.insurance,
      "0%",
      "100%",
    ) +
    '<div class="control"><label for="state">Public capacity region</label><select class="state-select" id="state" data-key="state">' +
    options(
      ["All states", ...REGIONS.map((r) => r.name)].map((x) => [x, x]),
      draft.state,
    ) +
    "</select></div>" +
    range(
      "capacity",
      "Public capacity change",
      units.capacity,
      "−100%",
      "+200%",
    ) +
    range("purchase", "Private beds purchased", units.purchase, "0%", "100%") +
    '</fieldset><div class="policy-footer">' +
    (busy
      ? btn("cancel", "Cancel simulation", "stop", "primary")
      : btn("run", "Run simulation", "play", "primary")) +
    '<p id="policy-note" class="sub">' +
    draftNote() +
    "</p></div></section>"
  );
}
function draftNote() {
  return busy
    ? "Policy settings are fixed during this run."
    : Object.keys(DEFAULT).some((k) => current.config[k] !== draft[k])
      ? "Unrun settings · Displayed results are from the last run."
      : "Each run includes a matched baseline.";
}
function mapPanel() {
  const rows = busy?.frame?.regions || current.summary.regions;
  if (mapMode === "map") {
    renderMap($("#geography"), rows, regionDetail);
    return;
  }
  $("#geography").innerHTML = table(
    ["State or territory", "Access", "Episodes"],
    rows.map((r) => [
      '<button class="textbtn" data-region="' +
        esc(r.name) +
        '">' +
        esc(r.name) +
        "</button>",
      fmt(r.access) + "%",
      fmt(r.needs, 0),
    ]),
  );
}
function regionDetail(name) {
  const row = (busy?.frame?.regions || current.summary.regions).find(
    (r) => r.name === name,
  );
  if (!row) return;
  dialog(
    name,
    '<p class="sub">' +
      (busy?.frame
        ? "First policy replication at simulated day " +
          Math.round(busy.frame.day)
        : esc(current.name) + " · Mean across 30 replications") +
      "</p>" +
      metricList([
        ["Healthcare access", fmt(row.access) + "%"],
        ["Episodes arising", fmt(row.needs, 0)],
        ["Episodes starting care", fmt(row.started, 0)],
        ...(Number.isFinite(row.baseline)
          ? [["Matched baseline access", fmt(row.baseline) + "%"]]
          : []),
      ]) +
      '<p class="sub">At this population size, small resource pools can round to zero. Regional results describe simulated access.</p><div class="actions">' +
      btn("close", "Close") +
      "</div>",
  );
}
function income() {
  return current.summary.groups
    .map(
      (r, i) =>
        '<div class="bar-row"><span>' +
        ["B40", "M40", "T20"][i] +
        '</span><div class="bar-track"><span style="width:' +
        (r.access || 0) +
        '%"></span></div><strong>' +
        fmt(r.access) +
        "%</strong></div>",
    )
    .join("");
}
function renderSim() {
  main.innerHTML =
    header(
      "Simulation workspace",
      "Explore how healthcare policies change access across Malaysia.",
      btn("settings", "Run settings", "sliders") +
        btn("save", "Save scenario", "save"),
    ) +
    context() +
    '<div id="run-progress"></div><div class="kpis" id="kpis">' +
    indicators() +
    '</div><div class="dash"><div class="col"><section class="card map-card">' +
    cardHead(
      "Healthcare access by state",
      "Share of episodes that reached care.",
      '<div class="seg" aria-label="Region view"><button data-mode="map" aria-pressed="' +
        (mapMode === "map") +
        '">' +
        icon("map") +
        ' Map</button><button data-mode="table" aria-pressed="' +
        (mapMode === "table") +
        '">' +
        icon("list") +
        " Table</button></div>",
      "map",
    ) +
    '<div id="geography"></div><div class="map-foot"><span>' +
    icon("pin") +
    ' 16 states and federal territories</span><span>Select a region for details</span></div></section><section class="card trajectory">' +
    cardHead(
      "Outcome trajectory",
      "First policy replication over simulated time.",
      '<select id="chart-key" aria-label="Trajectory outcome">' +
        options(
          accents.map(([k]) => [k, METRICS[k][0]]),
          chartKey,
        ) +
        "</select>",
      "line",
    ) +
    '<div id="trajectory" class="chart"></div></section></div><div class="col">' +
    controls() +
    '<section class="card income-card">' +
    cardHead(
      "Access by income group",
      "Mean percentage of episodes reaching care.",
    ) +
    '<div class="panel-body bars">' +
    income() +
    '</div></section></div></div><div class="summary-panels"><section class="card">' +
    cardHead(
      "Service outcomes",
      "Mean outcomes across completed policy replications.",
    ) +
    '<div class="panel-body">' +
    metricList(
      ["needs", "completed", "unmet", "outstandingWait"].map((k) => [
        METRICS[k][0],
        numeric(k, current.summary.metrics[k].policy.mean) +
          " " +
          METRICS[k][1],
      ]),
    ) +
    '</div></section><section class="card">' +
    cardHead(
      "Cost and health outcomes",
      "Healthcare-system perspective.",
      btn("results", "Full results", "compare"),
    ) +
    '<div class="panel-body">' +
    metricList([
      [
        "Resource cost",
        "RM " + fmt(current.summary.metrics.cost.policy.mean, 0),
      ],
      ["QALYs gained", signed("qaly", current.summary.metrics.qaly.diff.mean)],
      [
        "Government expenditure",
        "RM " + fmt(current.summary.metrics.gov.policy.mean, 0),
      ],
      [
        "ICER",
        Number.isFinite(current.summary.icer.value)
          ? "RM " + fmt(current.summary.icer.value, 0) + " / QALY"
          : "N/A",
      ],
    ]) +
    "</div></section></div>";
  if (busy)
    main
      .querySelectorAll(
        "[data-act=settings],[data-act=save],[data-act=reset],[data-act=results]",
      )
      .forEach((b) => (b.disabled = true));
  mapPanel();
  updateChart();
  progress();
}
function updateChart() {
  const samples = busy?.frames?.length ? busy.frames : current.trace;
  $("#trajectory").innerHTML = trajectory(
    samples,
    chartKey,
    currentConfig().days,
  );
}
function progress() {
  if (page !== "simulation" || !$("#run-progress")) return;
  $("#run-progress").innerHTML = busy
    ? '<div class="notice" role="status"><b>Simulation in progress</b><div class="progress"><span style="width:' +
      (100 * busy.done) / 30 +
      '%"></span></div><span class="progress-text">' +
      busy.done +
      " of 30 matched pairs complete" +
      (busy.frame
        ? " · First replication, day " + Math.round(busy.frame.day)
        : "") +
      ". Live indicators show the first policy replication. Group summaries below show the previous completed experiment.</span></div>"
    : "";
}
function openSettings() {
  if (busy) return;
  dialog(
    "Run settings",
    '<p class="sub">These settings apply to both arms of all 30 replications.</p><form id="settings-form">' +
      [
        ["population", "Synthetic population", "citizens"],
        ["days", "Simulation horizon", "days"],
        ["seed", "Starting random seed", "integer"],
      ]
        .map(
          ([k, l, u]) =>
            '<div class="field"><label for="set-' +
            k +
            '">' +
            l +
            '</label><input required type="number" id="set-' +
            k +
            '" name="' +
            k +
            '" min="' +
            LIMITS[k][0] +
            '" max="' +
            LIMITS[k][1] +
            '" step="1" value="' +
            draft[k] +
            '"><small>' +
            fmt(LIMITS[k][0], 0) +
            "–" +
            fmt(LIMITS[k][1], 0) +
            " " +
            u +
            "</small></div>",
        )
        .join("") +
      '<div class="actions">' +
      btn("close", "Cancel") +
      '<button class="btn primary">Apply settings</button></div></form>',
  );
}
function begin() {
  if (busy) return;
  const config = { ...draft };
  try {
    validate(config);
  } catch (e) {
    toast(e.message);
    return;
  }
  busy = {
    config,
    workers: [],
    pairs: Array(30),
    done: 0,
    next: 0,
    frames: [],
    frame: null,
  };
  const job = busy;
  renderPage();
  const abort = (e) => {
    if (busy !== job) return;
    job.workers.forEach((w) => w.terminate());
    busy = null;
    renderPage();
    toast("Simulation stopped. " + e);
  };
  const dispatch = (w) => {
    const index = job.next++;
    if (index < 30) w.postMessage({ config, index, trace: index === 0 });
  };
  const showFrame = (frame) => {
    job.frame = frame;
    job.frames.push(frame);
    if (page === "simulation") {
      $("#kpis").innerHTML = indicators();
      mapPanel();
      updateChart();
      progress();
    }
  };
  const finished = (pairs) => {
    if (busy !== job) return;
    job.workers.forEach((w) => w.terminate());
    current = {
      id: crypto.randomUUID(),
      name: "Unsaved scenario",
      description: "Custom policy experiment.",
      config,
      summary: summary(pairs),
      trace: pairs[0].policy.history,
      pairs,
      created: new Date().toISOString(),
      version: VERSION,
      dataVersion: DATA_VERSION,
      profile: PROFILE,
      engine: runtime,
    };
    busy = null;
    compareId = current.id;
    renderPage();
    toast("Simulation complete. All 30 paired runs are ready.");
  };
  if (runtime === "java") {
    serverRun(config, job, showFrame, (n) => {
      job.done = n;
      progress();
    })
      .then((pairs) => {
        if (pairs) finished(pairs);
      })
      .catch((e) => abort(e.message));
    return;
  }
  const count = Math.min(
    4,
    Math.max(1, (navigator.hardwareConcurrency || 2) - 1),
  );
  try {
    for (let n = 0; n < count; n++) {
      const w = new Worker(new URL("./worker.js", import.meta.url), {
        type: "module",
      });
      job.workers.push(w);
      w.onerror = (e) => abort(e.message || "Worker failed.");
      w.onmessage = ({ data }) => {
        if (busy !== job) return;
        if (data.error) {
          abort(data.error);
          return;
        }
        if (data.frame) {
          showFrame(data.frame);
          return;
        }
        job.pairs[data.index] = {
          seed: config.seed + data.index,
          base: data.base,
          policy: data.policy,
        };
        job.done++;
        progress();
        if (job.done === 30) finished(job.pairs);
        else dispatch(w);
      };
      dispatch(w);
    }
  } catch (e) {
    abort(e.message);
  }
}
function caseCard(r, isExample) {
  return (
    '<article class="case"><span class="pill">' +
    (isExample ? "Reference experiment" : "Saved scenario") +
    "</span><h2>" +
    esc(r.name) +
    "</h2><p>" +
    esc(r.description) +
    "</p>" +
    metricList([
      ["Care access", fmt(r.summary.metrics.access.policy.mean) + "%"],
      ["Population", fmt(r.config.population, 0)],
      ["Horizon", r.config.days + " days"],
    ]) +
    '<div class="actions"><button class="btn" data-load="' +
    esc(r.id) +
    '">Open</button><button class="btn" data-compare="' +
    esc(r.id) +
    '">Compare</button>' +
    (!isExample
      ? '<button class="btn" data-delete="' + esc(r.id) + '">Delete</button>'
      : "") +
    "</div></article>"
  );
}
function library() {
  main.innerHTML =
    header(
      "Scenario library",
      "Open a reference experiment or revisit a saved policy run.",
    ) +
    '<div class="cases">' +
    examples.map((r) => caseCard(r, true)).join("") +
    '</div><h2 class="page-section">Your scenarios</h2>' +
    (saved.length
      ? '<div class="cases">' +
        saved.map((r) => caseCard(r, false)).join("") +
        "</div>"
      : '<section class="card pad"><p class="sub">' +
        (storageOK
          ? "Use Save scenario after a run to keep its settings and results here."
          : "Browser storage is unavailable. Export JSON from Compare scenarios to retain a copy.") +
        "</p></section>");
}
function compare() {
  let r = find(compareId) || current;
  r = r || examples[0];
  compareId = r.id;
  const s = summaryOf(r),
    b = find(compareB);
  const records = allRuns(),
    chooser = records.map((v) => [v.id, v.name]);
  const ic = s.icer;
  const description =
    ic.value === null
      ? "The mean paired QALY difference is zero."
      : ic.interpretation +
        ". " +
        (ic.unstable
          ? "Bootstrap gains cross zero. A finite ratio interval would be misleading."
          : "95% paired bootstrap interval RM " +
            fmt(ic.lo, 0) +
            " to RM " +
            fmt(ic.hi, 0) +
            " per QALY.");
  main.innerHTML =
    header(
      "Compare scenarios",
      "Evaluate policy effects against a baseline with matching population, horizon and seeds.",
      btn("csv", "Export CSV", "download") +
        btn("json", "Export JSON", "download"),
    ) +
    '<div class="stack"><section class="card pad compare-select"><label for="compare-id"><b>Policy scenario</b></label><select id="compare-id">' +
    options(chooser, r.id) +
    '</select><label for="compare-b">Also show</label><select id="compare-b">' +
    options(
      [["", "Matched baseline only"], ...chooser.filter(([id]) => id !== r.id)],
      b?.id || "",
    ) +
    "</select></section>" +
    (b
      ? '<div class="notice">The additional scenario column shows its own policy mean. Paired intervals apply to ' +
        esc(r.name) +
        " and its matching baseline.</div>"
      : "") +
    '<section class="card">' +
    cardHead(
      "Paired outcome estimates",
      "Arm means include 95% intervals · 30 replications · Seed " +
        r.config.seed +
        "–" +
        (r.config.seed + 29) +
        " · " +
        fmt(r.config.population, 0) +
        " citizens · " +
        r.config.days +
        " days",
    ) +
    table(
      [
        "Outcome",
        "Baseline mean",
        "Policy mean",
        "Difference",
        "95% CI of difference",
        ...(b ? [esc(b.name)] : []),
      ],
      Object.entries(METRICS).map(([k, [label, unit]]) => [
        esc(label) + " <small>(" + esc(unit) + ")</small>",
        numeric(k, s.metrics[k].base.mean) +
          '<small class="ci">' +
          bounds(k, s.metrics[k].base) +
          "</small>",
        numeric(k, s.metrics[k].policy.mean) +
          '<small class="ci">' +
          bounds(k, s.metrics[k].policy) +
          "</small>",
        signed(k, s.metrics[k].diff.mean),
        bounds(k, s.metrics[k].diff),
        ...(b ? [numeric(k, b.summary.metrics[k].policy.mean)] : []),
      ]),
    ) +
    '</section><div class="compare-block"><section class="card">' +
    cardHead(
      "Cost-effectiveness",
      "Exploratory health utility and cost assumptions.",
    ) +
    '<div class="panel-body">' +
    metricList([
      [
        "Incremental resource cost",
        "RM " + signed("cost", s.metrics.cost.diff.mean),
      ],
      ["Incremental QALYs", signed("qaly", s.metrics.qaly.diff.mean)],
      [
        "ICER",
        ic.value === null ? "N/A" : "RM " + fmt(ic.value, 0) + " / QALY",
      ],
    ]) +
    '<p class="sub">' +
    esc(description) +
    '</p></div></section><section class="card">' +
    cardHead("Cost-effectiveness plane", "One point per paired replication.") +
    '<div class="plane">' +
    plane(s.plane) +
    '</div></section></div><section class="card">' +
    cardHead(
      "Run configuration",
      "Policy settings held constant throughout the simulation.",
    ) +
    table(
      ["Parameter", "Matched baseline", "Policy"],
      [
        ["Subsidy per visit", "RM 0", "RM " + r.config.subsidy],
        ["Eligibility", BASE.eligibility, esc(r.config.eligibility)],
        [
          "Insurance reimbursement",
          BASE.insurance + "%",
          r.config.insurance + "%",
        ],
        ["Public capacity region", BASE.state, esc(r.config.state)],
        ["Public capacity change", "0%", units.capacity(r.config.capacity)],
        ["Private beds purchased", "0%", r.config.purchase + "%"],
      ],
    ) +
    "</section></div>";
}
function renderPage() {
  document.querySelectorAll("[data-nav]").forEach((b) => {
    b.classList.toggle("active", b.dataset.nav === page);
    if (b.dataset.nav === page) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  $("#crumb").textContent = views[page];
  document.title = views[page] + " · Policy Atlas";
  if (!current) {
    main.innerHTML =
      '<p class="load">' +
      (loadingError ? esc(loadingError) : "Loading reference simulation…") +
      "</p>";
    return;
  }
  if (page === "simulation") renderSim();
  else if (page === "library") library();
  else if (page === "compare") compare();
  else
    main.innerHTML =
      header(
        "Model guide",
        "Understand the experiment, its data and the limits of its results.",
      ) + guide(evaluation);
}
function exportBlob(file, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function exportResult(kind) {
  const r = find(compareId) || current;
  const filename = r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  if (kind === "json") {
    const hydrate = async (row) => {
      if (row.pairs || !row.asset) return row;
      const result = await fetch(row.asset);
      if (!result.ok) throw Error("Could not load raw replicate results.");
      return { ...row, pairs: await result.json() };
    };
    const other = find(compareB),
      full = await hydrate(r);
    const payload =
      other && other.id !== r.id
        ? { selected: full, additionalScenario: await hydrate(other) }
        : full;
    exportBlob(
      filename + ".json",
      JSON.stringify(payload, null, 2),
      "application/json",
    );
    return;
  }
  const rows = [
    [
      "scenario",
      "population",
      "days",
      "seed",
      "metric",
      "unit",
      "baseline_mean",
      "baseline_95_lo",
      "baseline_95_hi",
      "policy_mean",
      "policy_95_lo",
      "policy_95_hi",
      "paired_difference",
      "paired_95_lo",
      "paired_95_hi",
      "valid_pairs",
    ],
  ];
  for (const [k, [name, unit]] of Object.entries(METRICS)) {
    const m = r.summary.metrics[k];
    rows.push([
      r.name,
      r.config.population,
      r.config.days,
      r.config.seed,
      name,
      unit,
      m.base.mean,
      m.base.lo,
      m.base.hi,
      m.policy.mean,
      m.policy.lo,
      m.policy.hi,
      m.diff.mean,
      m.diff.lo,
      m.diff.hi,
      m.diff.n,
    ]);
  }
  const extra = find(compareB);
  if (extra && extra.id !== r.id) {
    rows[0].push("additional_scenario", "additional_policy_mean");
    Object.keys(METRICS).forEach((k, i) =>
      rows[i + 1].push(extra.name, extra.summary.metrics[k].policy.mean),
    );
  }
  // Neutralize spreadsheet formulas in user-provided names.
  const cell = (v) => {
    const s = String(v ?? "");
    return (
      '"' +
      (typeof v === "string" && /^[=+@\-\t\r]/.test(s) ? "'" : "") +
      s.replaceAll('"', '""') +
      '"'
    );
  };
  exportBlob(
    filename + ".csv",
    rows.map((row) => row.map(cell).join(",")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
document.addEventListener("input", (e) => {
  const k = e.target.dataset.key;
  if (!k || busy) return;
  const t = e.target;
  draft[k] = t.type === "range" ? +t.value : t.value;
  if (t.type === "range") {
    const [lo, hi] = LIMITS[k];
    t.style.setProperty("--fill", (100 * (draft[k] - lo)) / (hi - lo) + "%");
    $("#o-" + k).textContent = units[k](draft[k]);
  }
  if ($("#policy-note")) $("#policy-note").textContent = draftNote();
});
document.addEventListener("change", (e) => {
  const id = e.target.id;
  if (id === "chart-key") {
    chartKey = e.target.value;
    updateChart();
  }
  if (id === "compare-id") {
    compareId = e.target.value;
    if (compareId === compareB) compareB = "";
    compare();
  }
  if (id === "compare-b") {
    compareB = e.target.value;
    compare();
  }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  try {
    if (b.dataset.mode) {
      mapMode = b.dataset.mode;
      renderSim();
      return;
    }
    if (b.dataset.region) {
      regionDetail(b.dataset.region);
      return;
    }
    if (b.dataset.load) {
      if (busy) {
        toast("Finish or cancel the current simulation first.");
        return;
      }
      current = find(b.dataset.load);
      draft = { ...current.config };
      nav("simulation");
      return;
    }
    if (b.dataset.compare) {
      compareId = b.dataset.compare;
      compareB = "";
      nav("compare");
      return;
    }
    if (b.dataset.delete) {
      const r = find(b.dataset.delete);
      dialog(
        "Delete saved scenario?",
        '<p class="sub">' +
          esc(r.name) +
          ' will be removed from this browser.</p><div class="actions">' +
          btn("close", "Keep scenario") +
          '<button class="btn" data-confirm-delete="' +
          esc(r.id) +
          '">Delete scenario</button></div>',
      );
      return;
    }
    if (b.dataset.confirmDelete) {
      await deleteRun(b.dataset.confirmDelete);
      saved = saved.filter((r) => r.id !== b.dataset.confirmDelete);
      if (current.id === b.dataset.confirmDelete) {
        current = examples[0];
        draft = { ...current.config };
      }
      modal.close();
      renderPage();
      return;
    }
    if (act === "close") {
      modal.close();
      return;
    }
    if (act === "settings") {
      openSettings();
      return;
    }
    if (act === "run") {
      begin();
      return;
    }
    if (act === "reset" && !busy) {
      draft = { ...draft, ...BASE };
      renderSim();
      toast("Baseline policy settings restored.");
      return;
    }
    if (act === "cancel" && busy) {
      busy.cancelled = true;
      busy.stopServer?.();
      busy.workers.forEach((w) => w.terminate());
      busy = null;
      renderPage();
      toast("Run cancelled. Previous results restored.");
      return;
    }
    if (act === "results") {
      compareId = current.id;
      compareB = "";
      nav("compare");
      return;
    }
    if (act === "save" && !busy) {
      dialog(
        "Save scenario",
        '<p class="sub">Save the completed experiment and its results in this browser.</p><form id="save-form"><div class="field"><label for="scenario-name">Scenario name</label><input id="scenario-name" name="name" required maxlength="70" type="text" placeholder="e.g. Sabah capacity expansion"></div><div class="field"><label for="scenario-note">Notes (optional)</label><input id="scenario-note" name="note" maxlength="240" type="text"></div><div class="actions">' +
          btn("close", "Cancel") +
          '<button class="btn primary">Save scenario</button></div></form>',
      );
      return;
    }
    if (act === "csv" || act === "json") await exportResult(act);
  } catch (err) {
    toast(err.message);
  }
});
document.addEventListener("submit", async (e) => {
  if (e.target.id === "settings-form") {
    e.preventDefault();
    const f = new FormData(e.target),
      next = {
        ...draft,
        population: Number(f.get("population")),
        days: Number(f.get("days")),
        seed: Number(f.get("seed")),
      };
    try {
      validate(next);
      draft = next;
      modal.close();
      renderPage();
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  if (e.target.id === "save-form") {
    e.preventDefault();
    const f = new FormData(e.target),
      name = String(f.get("name")).trim();
    if (!name) {
      $("#scenario-name").setCustomValidity("Enter a scenario name.");
      $("#scenario-name").reportValidity();
      $("#scenario-name").setCustomValidity("");
      return;
    }
    const copy = {
      ...current,
      id: crypto.randomUUID(),
      name,
      description: String(f.get("note")).trim() || "Saved policy experiment.",
      created: new Date().toISOString(),
    };
    try {
      await saveRun(copy);
      saved.unshift(copy);
      current = copy;
      compareId = copy.id;
      modal.close();
      renderPage();
      toast("Scenario saved to your library.");
    } catch {
      toast(
        "Could not save in this browser. Use Export JSON to retain results.",
      );
    }
  }
});
async function start() {
  route();
  try {
    const responses = await Promise.all([
      fetch("./examples.json"),
      fetch("./evaluation.json"),
      fetch("./runtime.json"),
    ]);
    runtime = responses[2].ok ? (await responses[2].json()).mode : "browser";
    if (!responses[0].ok)
      throw Error(
        "Reference simulation could not be loaded. Refresh to retry.",
      );
    examples = await responses[0].json();
    evaluation = responses[1].ok ? await responses[1].json() : null;
    try {
      saved = (await listRuns()).sort((a, b) =>
        String(b.created).localeCompare(String(a.created)),
      );
    } catch {
      storageOK = false;
    }
    current = examples[0];
    draft = { ...current.config };
    compareId = examples[1]?.id || current.id;
    renderPage();
  } catch (e) {
    loadingError = e.message;
    renderPage();
  }
}
start();
