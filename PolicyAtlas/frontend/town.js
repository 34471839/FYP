// The server owns healthcare outcomes. The browser interpolates the clock and street animation.
const states = ["well", "ill", "recovering", "deceased", "buried"];
let run = 0,
  revision = -1,
  serverHour = 0,
  syncedAt = 0,
  person = null;
let commandCount = 0;
let busy = false,
  loadingState = false,
  selectionKey = "",
  dirty = false;
const pauseButton = $("pause");
const controls = [
  "pause",
  "speed",
  "jump",
  "apply",
  "reset",
  "fork",
  "library",
];
function enableControls() {
  for (const id of controls) $(id).disabled = busy || !live;
  if (live) {
    $("jump").disabled = busy || live.day >= 365;
    $("apply").disabled = busy || live.day >= 365;
    pauseButton.disabled = busy || live.day >= 365;
  }
}
async function request(path, body) {
  const options = { cache: "no-store" };
  if (body) {
    options.method = "POST";
    options.headers = { "X-Atlas-Request": "1" };
    options.body = new URLSearchParams(body);
  }
  const response = await fetch("/api/town/" + path, options);
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Request failed");
  return data;
}
function sliders() {
  $("vo").textContent = "RM " + $("voucher").value;
  $("so").textContent = $("slots").value;
}
$("slots").oninput = $("voucher").oninput = () => {
  dirty = true;
  sliders();
};
function showMetrics() {
  const fields = [
    ["Waiting", "waiting"],
    ["Visits completed", "visits"],
    ["Subsidies paid", "subsidy"],
    ["Patient spending", "personal"],
    ["Deaths", "deaths"],
    ["Burials", "burials"],
  ];
  $("metrics").innerHTML = fields
    .map(([label, k]) => {
      const delta = live[k] - base[k],
        money = k === "personal" || k === "subsidy";
      return (
        '<div class="metric"><small>' +
        label +
        "</small><b>" +
        (money ? "RM " : "") +
        live[k].toLocaleString("en-US") +
        "</b><small>" +
        (delta > 0 ? "+" : "") +
        delta.toLocaleString("en-US") +
        " vs original</small></div>"
      );
    })
    .join("");
}
function accept(data) {
  const changed = run !== data.id;
  if (changed) {
    selected = 52;
    zoom = 1;
    panX = panY = 0;
    follow = false;
    dirty = false;
    person = null;
  }
  run = data.id;
  revision = data.revision;
  paused = data.paused;
  speed = data.speed;
  serverHour = hour = data.hour;
  syncedAt = performance.now();
  $("connection").textContent = paused ? "Paused" : "Live";
  pauseButton.textContent = paused ? "Play" : "Pause";
  $("speed").value = speed;
  if (data.error) $("notice").textContent = data.error;
  if (data.live) {
    if (!census.length) prepareMap(data.ages);
    const people = Array.from({ length: data.ages.length }, () => ({
      state: "well",
      site: 0,
      death: 0,
      recovered: 0,
    }));
    for (const [i, state, site, recovered, death] of data.changes)
      people[i] = { state: states[state], site, recovered, death };
    live = { ...data.live, day: data.day, people };
    base = data.base;
    if (!dirty) {
      $("voucher").value = data.pending?.[0] ?? data.voucher;
      $("slots").value = data.pending?.[1] ?? data.slots;
      sliders();
    }
    $("status").textContent =
      "Active · RM" +
      data.voucher +
      " / " +
      data.slots +
      " slots" +
      (data.pending
        ? " · Day " +
          (live.day + 1) +
          " → RM" +
          data.pending[0] +
          " / " +
          data.pending[1] +
          " slots"
        : "");
    $("townId").textContent = "Town " + run + " · 10,000 residents";
    $("export").href = "/api/town/daily.csv?run=" + run;
    $("jump").textContent =
      data.day < 56
        ? "Go to day 56"
        : "Advance " + Math.min(30, 365 - data.day) + " days";
    $("case").disabled = live.waiting === 0;
    $("memorial").disabled = live.burials === 0;
    showMetrics();
    draw();
  }
  enableControls();
  ui();
}
function key() {
  return run + "-" + live.day + "-" + selected;
}
async function loadResident(token) {
  person = null;
  $("history").replaceChildren();
  try {
    const result = await request(
      "resident?run=" + run + "&id=" + (selected + 1),
    );
    if (token !== key()) return;
    person = result;
    for (const [day, msg] of result.events) {
      const item = document.createElement("li"),
        tag = document.createElement("strong");
      tag.textContent = "Day " + day + "  ";
      item.append(tag, msg);
      $("history").append(item);
    }
    if (!result.events.length) $("history").textContent = "No care events yet.";
    $("history").scrollTop = 0;
  } catch (err) {
    if (token === key()) {
      $("history").textContent = err.message;
      selectionKey = "";
    }
  }
}
function ui() {
  if (!live) return;
  if (key() !== selectionKey) {
    selectionKey = key();
    loadResident(selectionKey);
  }
  const p = live.people[selected],
    c = census[selected],
    m = motion(selected);
  const time =
    String(Math.floor(hour)).padStart(2, "0") +
    ":" +
    String(Math.floor((hour % 1) * 60)).padStart(2, "0");
  $("clock").textContent = "Day " + live.day + " · " + time;
  $("name").textContent = nameOf(selected);
  $("profile").innerHTML =
    "#" +
    String(selected + 1).padStart(5, "0") +
    " · Age " +
    c.age +
    " · " +
    (c.age < 18 ? "Student" : c.age < 65 ? "Worker" : "Retired") +
    "<br>" +
    m.act +
    " · " +
    p.state +
    "<br>" +
    (person
      ? "Care funds RM " +
        person.cash.toFixed(2) +
        " · Original " +
        person.baseline
      : "Loading…");
  $("follow").textContent = follow ? "Stop following" : "Follow";
}
async function poll() {
  if (loadingState || busy) return;
  loadingState = true;
  try {
    const serial = commandCount;
    const data = await request("state?known=" + revision);
    if (serial !== commandCount) return;
    if (!busy && data.revision >= revision) accept(data);
    else if (!busy && data.revision < revision) revision = -1;
  } catch (err) {
    $("connection").textContent = "Reconnecting…";
    paused = true;
  } finally {
    loadingState = false;
  }
}
async function command(action, params = {}) {
  if (busy || !live) return;
  busy = true;
  commandCount++;
  enableControls();
  $("notice").textContent = "";
  $("connection").textContent = "Saving…";
  try {
    const result = await request("command", {
      action,
      run,
      revision,
      ...params,
    });
    if (action === "policy") dirty = false;
    accept(result);
  } catch (err) {
    $("notice").textContent = err.message;
    revision = -1;
  } finally {
    busy = false;
    enableControls();
  }
}
$("apply").onclick = () =>
  command("policy", { voucher: $("voucher").value, slots: $("slots").value });
$("pause").onclick = () => command(paused ? "play" : "pause");
$("speed").onchange = (e) => command("speed", { speed: e.target.value });
$("jump").onclick = () =>
  command("jump", {
    target: live.day < 56 ? 56 : Math.min(365, live.day + 30),
  });
$("fork").onclick = () => command("fork");
$("reset").onclick = () => command("new");
$("library").onclick = async () => {
  try {
    if (!paused) await command("pause");
    const runs = await request("runs");
    $("runs").replaceChildren();
    for (const town of runs) {
      const btn = document.createElement("button");
      btn.textContent =
        "Town " +
        town.id +
        " · Day " +
        town.day +
        (town.parent ? " · Branch of " + town.parent : "") +
        (run === town.id ? " · Open" : "");
      btn.onclick = () => {
        $("saved").close();
        command("open", { target: town.id });
      };
      $("runs").append(btn);
    }
    $("saved").showModal();
  } catch (err) {
    $("notice").textContent = err.message;
  }
};
function inspect(index) {
  if (index < 0 || !live) return;
  selected = index;
  follow = true;
  zoom = Math.max(zoom, 1.8);
  ui();
  draw();
}
$("lookup").onsubmit = (e) => {
  e.preventDefault();
  inspect(Number($("personNumber").value) - 1);
};
$("follow").onclick = () => {
  if (follow) {
    follow = false;
    ui();
  } else inspect(selected);
};
$("case").onclick = () => {
  if (!live) return;
  for (let j = 1; j <= live.people.length; j++) {
    const id = (j + selected) % live.people.length;
    if (live.people[id].state === "ill") {
      inspect(id);
      return;
    }
  }
};
$("memorial").onclick = () => {
  if (!live) return;
  let found = -1;
  live.people.forEach((p, i) => {
    if (
      p.state === "buried" &&
      (found < 0 || p.death > live.people[found].death)
    )
      found = i;
  });
  inspect(found);
};
function frame(ts) {
  if (live && ts - lastPaint > 55 && !paused) {
    hour = Math.min(
      23.999,
      serverHour + (Math.max(0, ts - syncedAt) * speed) / 1000,
    );
    draw();
    lastPaint = ts;
  }
  requestAnimationFrame(frame);
}
new ResizeObserver(() => draw()).observe(cn);
enableControls();
sliders();
poll();
setInterval(poll, 800);
setInterval(ui, 400);
requestAnimationFrame(frame);
