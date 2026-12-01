{
const CFG = window.PITSTOP_CONFIG || {};
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const KIND = { public: "Public washroom", business: "Business", portable: "Porta-potty", library: "Public library" };
const isPub = p => p.kind === "public" || p.kind === "portable" || p.kind === "library";
const ACCESS = {
  open: "Open to anyone",
  ask: "Ask nicely",
  customers: "Customers only",
  code: "Code / key needed"
};
const BEST = { quick: "Quick pee", sit: "Sit-down", both: "Both" };
const TAGS = { peaceful: "Peaceful", view: "Great view", design: "Cool design", backcountry: "Backcountry" };
const COLLECTIONS = [
  { key: "peaceful", title: "Most serene", blurb: "Quiet park spots where you can actually breathe.", tags: ["peaceful"] },
  { key: "view", title: "Outhouses with a view", blurb: "Backcountry thrones and loos with a vista.", tags: ["view", "backcountry"] },
  { key: "design", title: "Cool architecture", blurb: "Funky, modern and downright fancy washrooms.", tags: ["design"] }
];
const tagCount = (s, keys) => keys.reduce((a, k) => a + ((s && s[k]) || 0), 0);

/* ---------- storage ---------- */
const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let favs = new Set(ls.get("ps_favs", []));
const saveFavs = () => ls.set("ps_favs", [...favs]);

function summarize(rs) {
  const s = { n: rs.length, clean: 0, privacy: 0, vibes: 0, quick: 0, sit: 0, yes: 0, no: 0, peaceful: 0, view: 0, design: 0, backcountry: 0 };
  if (!rs.length) return s;
  for (const r of rs) {
    s.clean += r.clean; s.privacy += r.privacy; s.vibes += r.vibes;
    if (r.best_for === "quick" || r.best_for === "both") s.quick++;
    if (r.best_for === "sit" || r.best_for === "both") s.sit++;
    if (r.let_in === true) s.yes++;
    if (r.let_in === false) s.no++;
    for (const t of r.tags || []) if (t in TAGS) s[t]++;
  }
  s.clean /= s.n; s.privacy /= s.n; s.vibes /= s.n;
  return s;
}

const localStore = {
  name: "Saved on this phone",
  async spotsIn(b) {
    return ls.get("ps_spots", []).filter(p => b.contains([p.lat, p.lng]));
  },
  async summaries(ids) {
    const all = ls.get("ps_ratings", []), out = {};
    for (const id of ids) out[id] = summarize(all.filter(r => r.spot_id === id));
    return out;
  },
  async ratings(id) {
    return ls.get("ps_ratings", []).filter(r => r.spot_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async saveSpot(p, onlyIfNew) {
    const all = ls.get("ps_spots", []), i = all.findIndex(x => x.id === p.id);
    if (i >= 0) { if (!onlyIfNew) all[i] = p; } else all.push(p);
    ls.set("ps_spots", all);
  },
  async saveRating(r) {
    const all = ls.get("ps_ratings", []); all.push(r); ls.set("ps_ratings", all);
  },
  async spot(id) { return ls.get("ps_spots", []).find(p => p.id === id) || null; },
  async board() {
    const rs = ls.get("ps_ratings", []);
    return ls.get("ps_spots", []).map(p => ({ spot: p, s: summarize(rs.filter(r => r.spot_id === p.id)) }))
      .filter(x => x.s.n || x.spot.featured);
  }
};

const fromRow = r => ({ n: r.n || 0, clean: +r.clean || 0, privacy: +r.privacy || 0, vibes: +r.vibes || 0, quick: r.quick || 0, sit: r.sit || 0, yes: r.let_in_yes || 0, no: r.let_in_no || 0,
  peaceful: r.peaceful || 0, view: r.view_tags || 0, design: r.design || 0, backcountry: r.backcountry || 0 });
function supaStore(sb) {
  return {
    name: "Shared with everyone",
    async spotsIn(b) {
      const { data, error } = await sb.from("spots").select("*")
        .gte("lat", b.getSouth()).lte("lat", b.getNorth())
        .gte("lng", b.getWest()).lte("lng", b.getEast()).limit(800);
      if (error) throw error;
      return data;
    },
    async summaries(ids) {
      const out = {};
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await sb.from("spot_scores").select("*").in("spot_id", ids.slice(i, i + 150));
        if (error) throw error;
        for (const r of data) out[r.spot_id] = fromRow(r);
      }
      return out;
    },
    async ratings(id) {
      const { data, error } = await sb.from("ratings").select("*").eq("spot_id", id).order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    },
    async saveSpot(p, onlyIfNew) {
      const row = { id: p.id, name: p.name, lat: p.lat, lng: p.lng, kind: p.kind, access: p.access, details: p.details || null, access_note: p.access_note || null, hours: p.hours || null, truck: !!p.truck, boots: !!p.boots, source: p.source };
      const { error } = onlyIfNew
        ? await sb.from("spots").upsert(row, { onConflict: "id", ignoreDuplicates: true })
        : await sb.from("spots").insert(row);
      if (error) throw error;
    },
    async saveRating(r) {
      const { error } = await sb.from("ratings").insert(r);
      if (error) throw error;
    },
    async spot(id) {
      const { data } = await sb.from("spots").select("*").eq("id", id).maybeSingle();
      return data;
    },
    async board() {
      const { data, error } = await sb.from("spot_board").select("*").limit(1000);
      if (error) throw error;
      return data.map(r => ({ spot: r, s: fromRow(r) }));
    }
  };
}

let store = localStore;
if (CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase) {
  store = supaStore(window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY));
}

/* ---------- map ---------- */
const start = CFG.START || { lat: 49.2827, lng: -123.1207, zoom: 14 };
const last = ls.get("ps_view", null);
const map = L.map("map", { zoomControl: false }).setView(last ? [last.lat, last.lng] : [start.lat, start.lng], last ? last.zoom : start.zoom);
L.control.zoom({ position: "topleft" }).addTo(map);
map.attributionControl.addAttribution('Washrooms: <a href="https://opendata.vancouver.ca/explore/dataset/public-washrooms/">City of Vancouver</a> (OGL-Vancouver)');
function osmTiles() {
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, subdomains: "abc",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
}
if (CFG.GOOGLE_MAPS_KEY && L.gridLayer.googleMutant) {
  window.__psGoogleReady = () => {
    L.gridLayer.googleMutant({ type: "roadmap", maxZoom: 21,
      styles: [{ featureType: "poi.business", stylers: [{ visibility: "simplified" }] }] }).addTo(map);
  };
  window.gm_authFailure = () => { status("Google Maps key problem — using the free map", 4000); osmTiles(); };
  const gs = document.createElement("script");
  gs.async = true;
  gs.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(CFG.GOOGLE_MAPS_KEY) + "&loading=async&callback=__psGoogleReady";
  gs.onerror = () => osmTiles();
  document.head.appendChild(gs);
} else {
  osmTiles();
}
const layer = L.layerGroup().addTo(map);
let meMarker = null;

const spots = new Map();   // id -> spot
let scores = {};           // id -> summary
const filters = new Set();

function status(msg, ms = 1800) {
  const s = $("#status"); s.textContent = msg; s.classList.add("on");
  clearTimeout(status.t); if (ms) status.t = setTimeout(() => s.classList.remove("on"), ms);
}

/* OpenStreetMap public toilets via Overpass */
const loaded = [];
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
async function loadOSM() {
  if (map.getZoom() < 12) { status("Zoom in to see washrooms"); return; }
  const b = map.getBounds().pad(0.25);
  if (loaded.some(x => x.contains(b))) return;
  const q = `[out:json][timeout:25];(node["amenity"="toilets"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()});way["amenity"="toilets"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}););out center 400;`;
  status("Finding public washrooms…", 0);
  try {
    let js = null;
    for (const url of OVERPASS) {
      try {
        const res = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(12000) });
        if (res.ok) { js = await res.json(); break; }
      } catch {}
    }
    if (!js) throw new Error("all overpass servers failed");
    for (const el of js.elements) {
      const t = el.tags || {};
      if (t.access === "private" || t.access === "no") continue;
      const id = `osm-${el.type}-${el.id}`;
      if (spots.has(id) && spots.get(id).source !== "osm") continue;
      if ([...spots.values()].some(p => p.source !== "osm" && near(p, { lat: el.lat ?? el.center?.lat, lng: el.lon ?? el.center?.lon }, 40))) continue;
      const cust = t.access === "customers";
      spots.set(id, {
        id, source: "osm",
        lat: el.lat ?? el.center?.lat, lng: el.lon ?? el.center?.lon,
        name: t.name || (cust ? "Customer washroom" : "Public washroom"),
        kind: cust ? "business" : (t.portable === "yes" ? "portable" : "public"),
        access: cust ? "customers" : "open",
        access_note: [t.fee === "yes" ? "Pay to use" : "", t.wheelchair === "yes" ? "Wheelchair accessible" : "", t.changing_table === "yes" ? "Change table" : ""].filter(Boolean).join(" · "),
        hours: t.opening_hours || "", truck: false, boots: false
      });
    }
    loaded.push(b);
    if (js.elements.length) status(`${js.elements.length} public washroom${js.elements.length === 1 ? "" : "s"} nearby`);
  } catch (e) {
    status("Couldn't reach OpenStreetMap — showing crew spots only", 3000);
  }
}

/* City of Vancouver open data: every Park Board and city public washroom */
const VAN_URL = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/public-washrooms/exports/json?select=park_name,type,location,summer_hours,winter_hours,wheelchair_access,note,geo_point_2d";
const VAN_TYPES = {
  "Park - Field House": "Park field house", "Park - Public Washroom": "Park washroom", "Park - Portland Loo": "Portland Loo",
  "Community Center": "Community centre", "LargeAPT": "Automated toilet", "SmallAPT": "Automated toilet",
  "ComfortStation": "Comfort station", "Compostable": "Compostable toilet", "Park - Golf": "Golf course clubhouse"
};
const near = (a, b, m) => Math.abs(a.lat - b.lat) < m / 111000 && Math.abs(a.lng - b.lng) < m / 73000;
let cityLoaded = false;
async function loadCity() {
  if (cityLoaded) return;
  try {
    const res = await fetch(VAN_URL, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return;
    const rows = await res.json();
    cityLoaded = true;
    for (const r of rows) {
      const g = r.geo_point_2d, t = r.type || "";
      if (!g || t === "Staff" || /events only/i.test(t)) continue;
      const spot = { lat: g.lat, lng: g.lon };
      if ([...spots.values()].some(p => p.source !== "osm" && near(p, spot, 40))) continue;
      const label = VAN_TYPES[t] || "Public washroom";
      const cc = t === "Community Center", golf = t === "Park - Golf";
      const hrs = (r.summer_hours || "") === (r.winter_hours || "") ? (r.summer_hours || "")
        : [r.summer_hours && "Summer " + r.summer_hours, r.winter_hours && "Winter " + r.winter_hours].filter(Boolean).join(" · ");
      const id = `van-${g.lat.toFixed(5)}_${g.lon.toFixed(5)}`;
      spots.set(id, {
        id, source: "city", ...spot,
        name: cc ? `${r.park_name || r.location} Community Centre` : (r.park_name || r.location || "Public washroom"),
        kind: "public", access: golf ? "ask" : "open",
        details: [label, !cc && r.park_name && r.location ? r.location : "", /maintained by/i.test(r.note || "") ? "" : r.note].filter(Boolean).join(" · "),
        access_note: [cc ? "Inside the community centre" : "", r.wheelchair_access === "Yes" ? "Wheelchair accessible" : ""].filter(Boolean).join(" · "),
        hours: hrs.replace(/^as per CC operating hours$/i, "Community centre hours"), truck: false, boots: false
      });
      for (const [k, p] of spots) if (p.source === "osm" && near(p, spot, 40)) spots.delete(k);
    }
  } catch {}
  await loadLibraries();
}

/* Vancouver Public Library branches (City of Vancouver open data) */
const LIB_URL = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/libraries/exports/json?select=name,address,urllink,geo_point_2d";
let libsLoaded = false;
async function loadLibraries() {
  if (libsLoaded) return;
  try {
    const res = await fetch(LIB_URL, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return;
    const rows = await res.json();
    libsLoaded = true;
    for (const r of rows) {
      const g = r.geo_point_2d;
      if (!g || !r.name || /outreach|administration|office/i.test(r.name)) continue;
      const spot = { lat: g.lat, lng: g.lon };
      if ([...spots.values()].some(p => p.source !== "osm" && near(p, spot, 40))) continue;
      const id = `vpl-${g.lat.toFixed(4)}_${g.lon.toFixed(4)}`;
      spots.set(id, {
        id, source: "city", ...spot,
        name: /library/i.test(r.name) ? r.name : `${r.name} Library`,
        kind: "library", access: "open",
        details: ["Vancouver Public Library", r.address].filter(Boolean).join(" · "),
        access_note: "Washrooms inside, open to anyone during library hours",
        hours: "Library hours", truck: false, boots: false
      });
      for (const [k, p] of spots) if (p.source === "osm" && near(p, spot, 40)) spots.delete(k);
    }
  } catch {}
}

async function loadCommunity() {
  try {
    const b = map.getBounds().pad(0.25);
    for (const p of await store.spotsIn(b)) spots.set(p.id, { ...spots.get(p.id), ...p });
    const ids = [...spots.keys()].filter(id => map.getBounds().pad(0.5).contains([spots.get(id).lat, spots.get(id).lng]));
    Object.assign(scores, await store.summaries(ids));
  } catch (e) {
    status("Couldn't load shared ratings", 3000);
  }
}

function overall(s) { return s && s.n ? (s.clean + s.privacy + s.vibes) / 3 : null; }
function color(p, s) {
  if (p.kind === "library") return s && s.n ? "#2f7a4c" : "#4a6fa5";
  if (isPub(p)) return s && s.n ? "#2f7a4c" : "#7c8a80";
  if (p.access === "open" || p.access === "ask") return "#ff6b00";
  return "#c98f00";
}
function letsIn(p, s) {
  if (p.access === "open") return true;
  if (s && (s.yes || s.no)) return s.yes >= s.no;
  return p.access === "ask";
}
function pass(p) {
  const s = scores[p.id];
  for (const f of filters) {
    if (f === "public" && !isPub(p)) return false;
    if (f === "letin" && !letsIn(p, s)) return false;
    if (f === "quick" && !(s && s.quick > 0 && s.quick >= s.sit / 2)) return false;
    if (f === "sit" && !(s && s.sit > 0 && s.sit >= s.quick / 2)) return false;
    if (f === "clean" && !(s && s.n && s.clean >= 4)) return false;
    if (f === "truck" && !p.truck) return false;
    if (f === "saved" && !favs.has(p.id)) return false;
  }
  return true;
}

function draw() {
  layer.clearLayers();
  const view = map.getBounds().pad(0.5);
  for (const p of spots.values()) {
    if (p.lat == null || !view.contains([p.lat, p.lng]) || !pass(p)) continue;
    const s = scores[p.id], o = overall(s);
    const icon = L.divIcon({
      className: "", iconSize: [30, 30], iconAnchor: [15, 30],
      html: `<div class="pin${o == null ? " sm" : ""}" style="background:${color(p, s)}"><span>${o == null ? "" : o.toFixed(1)}</span></div>`
    });
    L.marker([p.lat, p.lng], { icon, title: p.name, keyboard: true }).on("click", () => openSpot(p.id)).addTo(layer);
  }
}

const seedReady = fetch("seed.json").then(r => r.ok ? r.json() : []).then(list => {
  for (const p of list) if (!spots.has(p.id)) spots.set(p.id, p);
}).catch(() => {});

let busy = false, again = false;
async function refresh() {
  if (busy) { again = true; return; }
  busy = true;
  await seedReady; await loadCity(); draw();
  await loadOSM(); draw();
  await loadCommunity(); draw();
  busy = false;
  if (again) { again = false; refresh(); }
}
let mt;
map.on("moveend", () => {
  const c = map.getCenter(); ls.set("ps_view", { lat: c.lat, lng: c.lng, zoom: map.getZoom() });
  draw();
  clearTimeout(mt); mt = setTimeout(refresh, 400);
});

/* ---------- location ---------- */
function locate(fly) {
  if (!navigator.geolocation) { status("Location isn't available"); return; }
  status("Finding you…", 0);
  navigator.geolocation.getCurrentPosition(pos => {
    const ll = [pos.coords.latitude, pos.coords.longitude];
    if (meMarker) meMarker.setLatLng(ll);
    else meMarker = L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1 }).addTo(map);
    if (fly) map.setView(ll, Math.max(map.getZoom(), 16));
    status("You're here");
  }, () => status("Turn on location to see what's near you", 3000), { enableHighAccuracy: true, timeout: 10000 });
}
$("#locBtn").onclick = () => locate(true);

/* ---------- filters ---------- */
$("#chips").addEventListener("click", e => {
  const c = e.target.closest(".chip"); if (!c) return;
  const f = c.dataset.f, on = !filters.has(f);
  on ? filters.add(f) : filters.delete(f);
  c.setAttribute("aria-pressed", on);
  draw();
});

/* ---------- sheet ---------- */
const sheet = $("#sheet");
function openSheet(html) { sheet.innerHTML = `<div class="grab"></div>${html}`; sheet.classList.add("open"); sheet.scrollTop = 0; }
function closeSheet() { sheet.classList.remove("open"); }
sheet.addEventListener("click", e => { if (e.target.closest("[data-close]")) closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeSheet(); endPlace(); } });
map.on("click", closeSheet);

function bar(label, v) {
  return `<div class="sc"><span>${label}</span><div class="bar"><i style="width:${(v / 5) * 100}%"></i></div><b>${v.toFixed(1)}</b></div>`;
}
const ago = iso => {
  const d = (Date.now() - new Date(iso)) / 864e5;
  return d < 1 ? "today" : d < 2 ? "yesterday" : d < 30 ? `${Math.floor(d)} days ago` : new Date(iso).toLocaleDateString();
};

async function openSpot(id) {
  const p = spots.get(id); if (!p) return;
  const s = scores[id] || { n: 0 };
  const pub = isPub(p);
  const fav = favs.has(id);
  const tags = [
    `<span class="tag gr">${esc(KIND[p.kind] || "Washroom")}</span>`,
    `<span class="tag o">${esc(ACCESS[p.access] || "")}</span>`,
    p.truck ? `<span class="tag">Truck parking</span>` : "",
    p.boots ? `<span class="tag">Work boots OK</span>` : "",
    ...Object.keys(TAGS).filter(k => s[k]).map(k => `<span class="tag">${TAGS[k]} ×${s[k]}</span>`),
    p.source === "osm" ? `<span class="tag">From OpenStreetMap</span>` : "",
    p.source === "city" ? `<span class="tag">City of Vancouver data</span>` : ""
  ].join("");
  openSheet(`
    <div class="shead"><h2>${esc(p.name)}</h2><button class="x" data-close aria-label="Close">×</button></div>
    ${top10.has(id) ? `<div class="rank"><span>#${top10.get(id)}</span>Ranked #${top10.get(id)} in this month's Top 10 for your #2</div>` : ""}
    ${p.featured ? `<div class="pick"><b>Pit Stop pick</b>${esc(p.featured)}</div>` : ""}
    <div class="tags">${tags}</div>
    ${p.details ? `<p style="margin:4px 0">${esc(p.details)}</p>` : ""}
    ${p.access_note ? `<div class="muted">${esc(p.access_note)}</div>` : ""}
    ${p.hours ? `<div class="muted">Hours: ${esc(p.hours)}</div>` : ""}
    ${pub ? "" : `<div class="note">This is a private business doing us a favour. Ask first, buy something if you can, and leave it spotless.</div>`}
    ${s.n ? `
      <div class="scores">${bar("Cleanliness", s.clean)}${bar("Privacy", s.privacy)}${bar("Vibes", s.vibes)}</div>
      <div class="split">
        <div><strong>${s.quick}</strong><span class="muted">say quick pee</span></div>
        <div><strong>${s.sit}</strong><span class="muted">say sit-down</span></div>
        ${pub ? "" : `<div><strong>${s.yes}/${s.yes + s.no}</strong><span class="muted">got let in</span></div>`}
      </div>
      <div class="muted">${s.n} rating${s.n === 1 ? "" : "s"}</div>` : `<p class="muted">No ratings yet. Be the first.</p>`}
    <div class="row" style="margin-top:12px">
      <button class="btn pri" id="rateBtn">Rate it</button>
      <button class="btn g" id="favBtn" aria-pressed="${fav}">${fav ? "★ Saved" : "☆ Save"}</button>
      <a class="btn" style="text-decoration:none;display:inline-flex;align-items:center" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}" target="_blank" rel="noopener">Directions</a>
    </div>
    <h3>What people said</h3><div id="revs" class="muted">Loading…</div>`);
  $("#rateBtn").onclick = () => rateForm(p);
  $("#favBtn").onclick = () => { fav ? favs.delete(id) : favs.add(id); saveFavs(); openSpot(id); draw(); };
  try {
    const rs = await store.ratings(id);
    const box = $("#revs"); if (!box) return;
    box.classList.remove("muted");
    box.innerHTML = rs.length ? rs.map(r => `
      <div class="rev">
        <div class="meta">${"★".repeat(Math.round((r.clean + r.privacy + r.vibes) / 3))} · ${esc(BEST[r.best_for] || "")}${r.let_in === true ? " · let in" : r.let_in === false ? " · turned away" : ""} · ${esc(ago(r.created_at))}</div>
        ${r.comment ? `<div>${esc(r.comment)}</div>` : ""}
      </div>`).join("") : `<span class="muted">Nothing yet.</span>`;
  } catch { const box = $("#revs"); if (box) box.textContent = "Couldn't load reviews."; }
}

function seg(name, opts, val) {
  return `<div class="seg" data-name="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${String(v) === String(val)}">${l}</button>`).join("")}</div>`;
}
function wireSegs(root, state) {
  root.querySelectorAll(".seg").forEach(g => g.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (g.classList.contains("multi")) {
      b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
      state[g.dataset.name] = [...g.querySelectorAll('[aria-pressed="true"]')].map(x => x.dataset.v);
      return;
    }
    g.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    state[g.dataset.name] = b.dataset.v;
  }));
}
const five = [[1, "1"], [2, "2"], [3, "3"], [4, "4"], [5, "5"]];

function rateForm(p) {
  const pub = isPub(p);
  const st = {};
  openSheet(`
    <div class="shead"><h2>Rate ${esc(p.name)}</h2><button class="x" data-close aria-label="Close">×</button></div>
    <form id="rf">
      <label class="f">Cleanliness</label>${seg("clean", five)}
      <label class="f">Privacy</label>${seg("privacy", five)}
      <label class="f">Vibes</label>${seg("vibes", five)}
      <label class="f">Best for</label>${seg("best_for", [["quick", "Quick pee"], ["sit", "Sit-down"], ["both", "Both"]])}
      <label class="f">Worth the trip? <span class="muted">(pick any)</span></label>
      <div class="seg multi" data-name="tags">${Object.entries(TAGS).map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="false">${l}</button>`).join("")}</div>
      ${pub ? "" : `<label class="f">Did they let you use it?</label>${seg("let_in", [["yes", "Yes"], ["no", "No"], ["na", "Didn't ask"]])}`}
      <label class="f" for="rc">Tips for the crew <span class="muted">(optional)</span></label>
      <textarea id="rc" maxlength="400" placeholder="Ask the front counter for the key. Second stall is the good one."></textarea>
      <div class="muted" style="margin-top:4px">Keep it about the washroom. No names or photos of staff, and don't post codes a business asked you to keep private.</div>
      <div class="err" id="rerr"></div>
      <div class="row" style="margin-top:8px"><button class="btn pri" type="submit">Post rating</button><button class="btn" type="button" data-close>Cancel</button></div>
    </form>`);
  const f = $("#rf"); wireSegs(f, st);
  f.addEventListener("submit", async e => {
    e.preventDefault();
    if (!st.clean || !st.privacy || !st.vibes || !st.best_for) { $("#rerr").textContent = "Pick a score for each row and what it's best for."; return; }
    const r = {
      id: uid(), spot_id: p.id, clean: +st.clean, privacy: +st.privacy, vibes: +st.vibes, best_for: st.best_for,
      let_in: st.let_in === "yes" ? true : st.let_in === "no" ? false : null,
      tags: (st.tags || []).filter(t => t in TAGS),
      comment: $("#rc").value.trim().slice(0, 400) || null, created_at: new Date().toISOString()
    };
    try {
      await store.saveSpot(p, true);
      await store.saveRating(r);
      scores = { ...scores, ...(await store.summaries([p.id])) };
      draw(); openSpot(p.id); status("Thanks — rating posted");
    } catch (err) { $("#rerr").textContent = "Couldn't save. Check your connection and try again."; }
  });
}

/* ---------- add a spot ---------- */
function startPlace() {
  closeSheet();
  if (map.getZoom() < 16) map.setZoom(17);
  $("#cross").style.display = "block"; $("#placeBar").style.display = "block";
  $("#addBtn").style.display = "none"; $("#locBtn").style.display = "none"; $("#sosBtn").style.display = "none";
}
function endPlace() {
  $("#cross").style.display = "none"; $("#placeBar").style.display = "none";
  $("#addBtn").style.display = ""; $("#locBtn").style.display = ""; $("#sosBtn").style.display = "";
}
$("#addBtn").onclick = startPlace;
$("#placeCancel").onclick = endPlace;
$("#placeOk").onclick = () => { const c = map.getCenter(); endPlace(); addForm(c.lat, c.lng); };

function addForm(lat, lng) {
  const st = { kind: "business", access: "ask" };
  openSheet(`
    <div class="shead"><h2>Add a washroom</h2><button class="x" data-close aria-label="Close">×</button></div>
    <form id="af">
      <label class="f" for="an">Name</label>
      <input type="text" id="an" maxlength="80" placeholder="Tim Hortons on King George" required>
      <label class="f">What is it?</label>${seg("kind", [["public", "Public"], ["business", "Business"], ["portable", "Porta-potty"]], st.kind)}
      <label class="f">Can you get in?</label>${seg("access", [["open", "Anyone"], ["ask", "Ask nicely"], ["customers", "Customers"], ["code", "Code/key"]], st.access)}
      <label class="f" for="adet">What's inside <span class="muted">(optional)</span></label>
      <input type="text" id="adet" maxlength="140" placeholder="2 stalls, 2 urinals. Quiet, clean, good light.">
      <label class="f" for="anote">How to get in <span class="muted">(optional)</span></label>
      <input type="text" id="anote" maxlength="140" placeholder="Code is on the receipt. Key behind the counter.">
      <label class="f" for="ah">Hours <span class="muted">(optional)</span></label>
      <input type="text" id="ah" maxlength="60" placeholder="6am–9pm">
      <label class="chk"><input type="checkbox" id="atr"> Room to park a truck and trailer</label>
      <label class="chk"><input type="checkbox" id="abo"> Fine with muddy boots and work gear</label>
      <div class="err" id="aerr"></div>
      <div class="row" style="margin-top:8px"><button class="btn pri" type="submit">Add and rate it</button><button class="btn" type="button" data-close>Cancel</button></div>
    </form>`);
  const f = $("#af"); wireSegs(f, st);
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("#an").value.trim();
    if (!name) { $("#aerr").textContent = "Give it a name so people can find it."; return; }
    const p = {
      id: "u-" + uid(), source: "user", lat: +lat.toFixed(6), lng: +lng.toFixed(6), name: name.slice(0, 80),
      kind: st.kind, access: st.kind === "public" && st.access === "ask" ? "open" : st.access,
      details: $("#adet").value.trim().slice(0, 140),
      access_note: $("#anote").value.trim().slice(0, 140), hours: $("#ah").value.trim().slice(0, 60),
      truck: $("#atr").checked, boots: $("#abo").checked
    };
    try {
      await store.saveSpot(p, false);
      spots.set(p.id, p); draw(); rateForm(p);
    } catch { $("#aerr").textContent = "Couldn't save. Check your connection and try again."; }
  });
}


/* ---------- the code ---------- */
const CODE = [
  ["Leave it cleaner than you found it", "Flush, wipe the seat, rinse the sink, and get your paper towel in the bin."],
  ["Mind the mud", "Knock your boots off outside. Never wash tools, buckets or gear in the sink."],
  ["Ask first, say thanks", "At a business, ask nicely and buy something when you can. Being friendly keeps the door open."],
  ["Customers come first", "Be quick when it's busy. Don't camp out or take calls in there."],
  ["Report it, don't leave it", "Out of paper or something broken? Tell the staff and mention it in your rating."],
  ["Respect their rules", "If a business asks you not to share a door code, don't post it."],
  ["Rate the washroom, not the people", "Keep reviews honest and about the facility. No names or photos of staff or customers."]
];
function showCode() {
  openSheet(`
    <div class="shead"><h2>The Pit Stop code</h2><button class="x" data-close aria-label="Close">×</button></div>
    <p>These spots stay open because people treat them well. One mess or bad attitude can get a door locked for everyone.</p>
    <ol class="code">${CODE.map(([t, d]) => `<li><b>${t}</b>${d}</li>`).join("")}</ol>
    <div class="row" style="margin-top:12px"><button class="btn pri" data-close>Got it</button></div>`);
  ls.set("ps_seen_code", true);
}
$("#codeBtn").onclick = showCode;

/* ---------- featured ---------- */
const top10 = new Map();
fetch("top10/current.json").then(r => r.ok ? r.json() : null).then(j => {
  if (j && Array.isArray(j.ids)) j.ids.forEach((id, i) => top10.set(String(id), i + 1));
}).catch(() => {});
const avg = s => s && s.n ? (s.clean + s.privacy + s.vibes) / 3 : 0;
function ranked(list, tags) {
  return list.filter(x => tagCount(x.s, tags) > 0)
    .sort((a, b) => tagCount(b.s, tags) - tagCount(a.s, tags) || avg(b.s) - avg(a.s)).slice(0, 5);
}
function item(x, i) {
  const p = x.spot, o = avg(x.s);
  return `<button class="fi" data-go="${esc(p.id)}"><span class="fn">${i + 1}</span><span><b>${esc(p.name)}</b>
    <span class="muted">${o ? o.toFixed(1) + " avg" : "Not rated yet"}${x.s.n ? ` · ${x.s.n} rating${x.s.n === 1 ? "" : "s"}` : ""}</span></span></button>`;
}
async function showFeatured() {
  openSheet(`<div class="shead"><h2>Featured</h2><button class="x" data-close aria-label="Close">×</button></div><div id="feat" class="muted">Loading…</div>`);
  let list = [];
  try { list = await store.board(); } catch { $("#feat").textContent = "Couldn't load featured spots."; return; }
  for (const x of list) { if (!spots.has(x.spot.id)) spots.set(x.spot.id, x.spot); scores[x.spot.id] = x.s; }
  const picks = list.filter(x => x.spot.featured);
  const sec = (title, blurb, rows) => `<h3>${title}</h3><p class="muted" style="margin:0 0 6px">${blurb}</p>` +
    (rows.length ? rows.map(item).join("") : `<p class="muted">Nothing tagged yet. Tag spots when you rate them to fill this list.</p>`);
  const box = $("#feat"); if (!box) return;
  box.classList.remove("muted");
  box.innerHTML = `<a class="top10" href="top10/">This month's Top 10 <span>→</span></a>` +
    (picks.length ? sec("Pit Stop picks", "Hand-picked favourites.", picks.slice(0, 10)) : "") +
    COLLECTIONS.map(c => sec(c.title, c.blurb, ranked(list, c.tags))).join("") +
    `<p class="muted" style="margin-top:14px">${esc(store.name)}.</p>`;
  box.querySelectorAll("[data-go]").forEach(b => b.onclick = () => goTo(b.dataset.go));
}
async function goTo(id) {
  let p = spots.get(id);
  if (!p) { try { p = await store.spot(id); } catch {} if (p) spots.set(id, p); }
  if (!p) { status("Couldn't find that spot"); return; }
  map.setView([p.lat, p.lng], Math.max(map.getZoom(), 16));
  if (!scores[id]) Object.assign(scores, await store.summaries([id]).catch(() => ({})));
  draw(); openSpot(id);
}
$("#featBtn").onclick = showFeatured;




/* ---------- emergency button ---------- */
const PANIC = ["Hang in there!", "Clench mode: ON", "Code brown? Stay calm.", "Breathe. Walk, don't run.", "This is not a drill!"];
const kmBetween = (a, b) => {
  const R = 6371, d = x => x * Math.PI / 180;
  const h = Math.sin(d(b.lat - a.lat) / 2) ** 2 + Math.cos(d(a.lat)) * Math.cos(d(b.lat)) * Math.sin(d(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
function myPosition() {
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => res(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
  });
}
async function driveTimes(from, list) {
  // Real drive times from Google (needs the Routes API on the key); otherwise a rough estimate.
  try {
    if (!(window.google && google.maps && google.maps.importLibrary)) throw 0;
    const { RouteMatrix } = await google.maps.importLibrary("routes");
    const { matrix } = await RouteMatrix.computeRouteMatrix({
      origins: [from], destinations: list.map(x => ({ lat: x.p.lat, lng: x.p.lng })),
      travelMode: "DRIVING", fields: ["durationMillis", "distanceMeters", "condition"]
    });
    const items = matrix.rows[0].items;
    list.forEach((x, i) => {
      const it = items[i];
      if (it && it.durationMillis != null) { x.min = it.durationMillis / 60000; x.km = (it.distanceMeters || 0) / 1000; x.real = true; }
    });
    if (list.some(x => x.real)) return true;
  } catch {}
  for (const x of list) { x.km = x.crow * 1.35; x.min = x.km / 30 * 60 + 0.5; x.real = false; }
  return false;
}
async function emergency() {
  openSheet(`<div class="sos"><div class="lights"><i></i><i></i></div><h2>${PANIC[Math.floor(Math.random() * PANIC.length)]}</h2>
    <p class="muted">Finding the closest washroom…</p></div>`);
  let me = await myPosition(), usedMap = false;
  if (!me) { const c = map.getCenter(); me = { lat: c.lat, lng: c.lng }; usedMap = true; }
  if (me && !usedMap) {
    if (meMarker) meMarker.setLatLng([me.lat, me.lng]);
    else meMarker = L.circleMarker([me.lat, me.lng], { radius: 8, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1 }).addTo(map);
  }
  const cands = [...spots.values()].filter(p => p.lat != null)
    .map(p => ({ p, crow: kmBetween(me, p) })).filter(x => x.crow < 6)
    .sort((a, b) => a.crow - b.crow).slice(0, 10);
  if (!cands.length) {
    openSheet(`<div class="sos"><h2>Uh oh.</h2><p>No washrooms on the map near ${usedMap ? "the map centre" : "you"}. Try zooming out so more load, or find a coffee shop and ask nicely.</p>
      <button class="btn" data-close>Close</button></div>`); return;
  }
  const real = await driveTimes(me, cands);
  cands.sort((a, b) => a.min - b.min);
  const fast = cands.filter(x => x.min <= 5).slice(0, 3);
  const show = fast.length ? fast : cands.slice(0, 1);
  const row = x => `<div class="hit"><span class="t">${Math.max(1, Math.round(x.min))}<small>min drive</small></span>
    <span style="flex:1"><b>${esc(x.p.name)}</b><span class="muted">${esc(KIND[x.p.kind] || "Washroom")} · ${esc(ACCESS[x.p.access] || "")} · ${x.km.toFixed(1)} km</span></span>
    <a class="go" href="https://www.google.com/maps/dir/?api=1&destination=${x.p.lat},${x.p.lng}&travelmode=driving" target="_blank" rel="noopener">GO!</a></div>`;
  openSheet(`<div class="sos"><div class="lights"><i></i><i></i></div>
    <h2>${fast.length ? "Relief is near!" : "Godspeed, friend."}</h2>
    <p class="muted" style="margin:0 0 6px">${fast.length ? `${fast.length === 1 ? "One washroom" : fast.length + " washrooms"} under 5 minutes away` : "Nothing within 5 minutes. Here's the closest:"}</p></div>
    ${show.map(row).join("")}
    <p class="muted" style="margin-top:10px">${usedMap ? "Couldn't get your location, so this is from the map centre. " : ""}${real ? "Drive times from Google." : "Drive times are estimates."} Remember the code: leave it cleaner than you found it.</p>
    <div class="row" style="margin-top:8px"><button class="btn" id="sosMap">Show on map</button><button class="btn" data-close>I'm fine now</button></div>`);
  $("#sosMap").onclick = () => {
    const b = L.latLngBounds([[me.lat, me.lng], ...show.map(x => [x.p.lat, x.p.lng])]);
    closeSheet(); map.fitBounds(b.pad(0.3));
  };
}
$("#sosBtn").onclick = emergency;

/* ---------- go ---------- */
refresh();
if (!last) locate(true);
const deep = decodeURIComponent(location.hash.slice(1));
if (deep.startsWith("s-")) goTo(deep.slice(2));
else if (!ls.get("ps_seen_code", false)) showCode();
}
