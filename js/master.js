const $ = (id) => document.getElementById(id);
let tab = "dash";
let supportTicketId = "";
let supportTicketStatus = "";
let supportChatId = "";
let supportChatTimer = 0;
let backupPane = "backup";
let analyticsPane = "overview";
let seoPane = "overview";
let websitePane = "images";
let panelFlash = "";
let dashRange = "30";
let liveTimer = 0;
let bizTimer = 0;
let syncTimer = 0;
let bizMapView = null;
let liveState = { q: "", presence: "all", category: "", plan: "", sort: "activity", page: 1 };
let masterNotices = [];
let alertLogFocus = "";
let dsaCode = "0001";
let dsaFrom = "";
let dsaTo = "";
let opFrom = "";
let opTo = "";
let opPreset = "month";
let opBusiness = "";
let opBranch = "";
let opOffer = "";
let opProduct = "";
let opCategory = "";

async function api(path, options) {
  const { res, data } = await posRequest(path, options);
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function money(n) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(n) || 0);
}

const BIZ_TYPES = ["Retail", "Wholesale", "Distributor", "Restaurant", "Cafe", "Bakery", "Bar", "Resort", "Grocery", "Pharmacy", "Electronics", "Fashion", "Footwear", "Services", "Printing Business", "Gym & Fitness Center", "Other"];
const BIZ_CATEGORIES = [
  "Spices & masala",
  "Kirana / FMCG",
  "Supermarket",
  "Apparel",
  "Garments",
  "Clothing",
  "Boutique",
  "Saree Shop",
  "Ladies Fashion",
  "Mens Fashion",
  "Kids Fashion",
  "Footwear",
  "Mobile & electronics",
  "Food & beverage",
  "Bar & Lounge",
  "Resort & Restaurant with Room Booking",
  "Hardware",
  "Jewellery",
  "Medical",
  "Services",
  "Salon / spa",
  "Repair",
  "Consultancy",
  "Flex & Printing",
  "Gym & Fitness Center",
  "General trade",
  "Other",
];
const BIZ_CATEGORIES_FOR_TYPE = {
  Restaurant: ["Food & beverage", "Bar & Lounge"],
  Cafe: ["Food & beverage"],
  Bakery: ["Food & beverage"],
  Bar: ["Bar & Lounge"],
  Resort: ["Resort & Restaurant with Room Booking"],
  Grocery: ["Kirana / FMCG", "Supermarket", "General trade"],
  Pharmacy: ["Medical"],
  Electronics: ["Mobile & electronics"],
  Fashion: ["Apparel", "Garments", "Clothing", "Boutique", "Saree Shop", "Ladies Fashion", "Mens Fashion", "Kids Fashion"],
  Footwear: ["Footwear"],
  Services: ["Services", "Salon / spa", "Repair", "Consultancy"],
  "Printing Business": ["Flex & Printing"],
  "Gym & Fitness Center": ["Gym & Fitness Center"],
};

function categoriesForType(type) {
  return BIZ_CATEGORIES_FOR_TYPE[String(type || "").trim()] || BIZ_CATEGORIES;
}

function isRestaurantCafeModule(type) {
  const t = String(type || "").trim().toLowerCase();
  return t === "restaurant" || t === "cafe";
}

function qrModuleTypeAllowed(type, category) {
  const text = `${type || ""} ${category || ""}`.toLowerCase();
  if (/(pharmacy|medical|printing|flex\s*&\s*printing|gym|fitness)/.test(text)) return false;
  return true;
}

function fillCategorySelect(sel, type, current) {
  if (!sel) return;
  const list = categoriesForType(type);
  const cur = String(current || sel.value || "").trim();
  const want = list.includes(cur) ? cur : list.length === 1 ? list[0] : "";
  sel.innerHTML = `<option value="">Select category</option>${list.map((v) => `<option>${v}</option>`).join("")}`;
  if (want) sel.value = want;
}
const IN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Puducherry",
  "Chandigarh",
  "Andaman and Nicobar Islands",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Lakshadweep",
];

function options(list, placeholder) {
  return `<option value="">${placeholder}</option>${list.map((v) => `<option>${v}</option>`).join("")}`;
}

function readLogo(file, max = 280) {
  if (!file || !file.size) return Promise.resolve("");
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const size = max;
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read logo"));
    };
    img.src = url;
  });
}

function ymd(v) {
  if (!v) return "";
  return String(v).slice(0, 10);
}

function yearlyStartYmd(fromYmd) {
  const base = ymd(fromYmd) || todayYmdIst();
  const [year, month, day] = base.split("-").map(Number);
  if (!year || !month || !day) return "";
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  return dt.toISOString().slice(0, 10);
}

function streetAddress(b) {
  let a = String(b.address || "");
  const tail = b.city && b.state && b.pin_code ? `, ${b.city}, ${b.state} ${b.pin_code}` : "";
  if (tail && a.endsWith(tail)) return a.slice(0, -tail.length);
  return a;
}

function setSelect(sel, value) {
  if (!value) {
    sel.value = "";
    return;
  }
  if (![...sel.options].some((o) => o.value === value)) sel.add(new Option(value, value));
  sel.value = value;
}

function showLogin(on) {
  const gate = $("master-gate");
  const app = $("master-app");
  if (gate) gate.hidden = !on;
  if (app) app.hidden = on;
  const panel = $("panel");
  if (panel) panel.hidden = on;
  document.body.classList.toggle("master-locked", on);
  document.body.classList.toggle("auth-body", on);
  setMasterNavOpen(false);
}

const NAV_FAMILIES = {
  main: ["dash", "live", "ipmap", "bizmap", "sync", "profile", "biz", "users", "plans", "fees", "dsa-sales", "offer-profit", "health", "api-doc"],
  alerts: ["expiry", "alert-log"],
  people: ["managers", "staff", "support", "tickets", "chat"],
  advance: ["advance", "backup", "languages", "notes", "automation", "branches", "devices", "audit", "customers"],
  analytics: ["analytics"],
  seo: ["seo"],
  website: ["website"],
};

const PAGE_HINTS = {
  dash: "Shops, sales, and who is signed in",
  fees: "Yearly plan fees stored on each shop",
  health: "Database and process status from this server",
  "api-doc": "How to call the Master JSON API and what each field means",
  live: "Online only after a real click or keypress",
  ipmap: "Website visitors plotted by address",
  bizmap: "Business admins plotted by approximate IP location",
  sync: "Bills, payments, and stock waiting on each shop's devices",
  profile: "Your name, address, password, and preferences",
  biz: "Shops, plans, and module permissions",
  users: "Passwords and locked accounts",
  plans: "Yearly fees and limits",
  "dsa-sales": "Invoice-wise sales by DSA code",
  "offer-profit": "Offer sales and profit for every business",
  expiry: "WhatsApp and email alerts",
  "alert-log": "Delivery history",
  managers: "Assign shops to support staff",
  staff: "Shop logins, roles, and passwords",
  support: "Fallback helpline",
  tickets: "Tickets from shop business admins",
  chat: "Live chat with shop business admins",
  advance: "Settings, backup, and logs",
  backup: "Download or restore data",
  languages: "India language pack",
  notes: "Shop dashboard notices",
  automation: "Scheduled stock, sales, collections, and day-end reports",
  branches: "Every shop branch",
  devices: "Registered tills",
  audit: "Who changed what",
  customers: "Duplicate customers by shop",
  analytics: "Website traffic",
  seo: "Search and pages",
  website: "Login page and branding",
  alerts: "WhatsApp and SMTP",
};

const WEBSITE_LOGIN_PANES = ["images", "logo", "background", "banner", "text", "layout", "mobile", "settings", "preview", "history", "campaigns"];

const WEBSITE_TITLES = {
  images: "Login Page",
  logo: "Login Logo",
  background: "Login Background",
  banner: "Login Banner",
  text: "Login Text",
  layout: "Login Layout",
  mobile: "Login Mobile Image",
  settings: "Login Settings",
  preview: "Login Preview",
  history: "Publish History",
  campaigns: "Login Campaigns",
  branding: "Branding",
  media: "Media Library",
  homepage: "Homepage",
  register: "Registration Page",
  contact: "Contact Page",
};

const WEBSITE_HINTS = {
  images: "Upload the shop login image",
  logo: "Sign-in card logo",
  background: "Scene background",
  banner: "Promotional banner",
  text: "Headings and button labels",
  layout: "Card size and layout",
  mobile: "Phone login image",
  settings: "Colors, slider, and CTAs",
  preview: "Business-type experience",
  history: "Published versions",
  campaigns: "Scheduled login images",
  branding: "Company name and logo",
  media: "Uploaded login images",
  homepage: "Public marketing homepage",
  register: "Shop sign-up on login",
  contact: "Public contact and demo",
};

const MASTER_PAGES = [
  { tab: "dash", title: "Overview", keywords: "home shops overview sales revenue dashboard" },
  { tab: "fees", title: "Payments", keywords: "fees yearly plan billing" },
  { tab: "health", title: "System monitoring", keywords: "health database status" },
  { tab: "api-doc", title: "API", keywords: "json api endpoint v1 documentation" },
  { tab: "live", title: "Live active users", keywords: "online offline session heartbeat" },
  { tab: "ipmap", title: "Website traffic map", keywords: "ip geolocation map website traffic visitors country city globe" },
  { tab: "bizmap", title: "Business admin map", keywords: "business admin online offline heartbeat map country state city" },
  { tab: "sync", title: "Offline sync", keywords: "offline sync pending conflict device invoice stock payment" },
  { tab: "profile", title: "My profile", keywords: "password name email address timezone language" },
  { tab: "biz", title: "Businesses", keywords: "shops create open pos" },
  { tab: "users", title: "Users", keywords: "password unlock login" },
  { tab: "plans", title: "Plans", keywords: "subscription fee yearly" },
  { tab: "dsa-sales", title: "Revenue analytics", keywords: "dsa 0001 agent invoice sales report revenue" },
  { tab: "offer-profit", title: "Offer and profit", keywords: "offer discount profit margin gst sales report" },
  { tab: "expiry", title: "Send alerts", keywords: "whatsapp email renewal" },
  { tab: "alert-log", title: "WA & Email log", keywords: "whatsapp email delivery" },
  { tab: "managers", title: "Account managers", keywords: "support assign" },
  { tab: "staff", title: "Staff master", keywords: "staff user password role cashier login" },
  { tab: "support", title: "Support helpline", keywords: "phone email" },
  { tab: "tickets", title: "Support tickets", keywords: "ticket shop reply support team" },
  { tab: "chat", title: "Live chat", keywords: "live chat support team shop message" },
  { tab: "advance", title: "Advanced", keywords: "tools hub" },
  { tab: "backup", pane: "settings", title: "Settings", keywords: "whatsapp smtp messages" },
  { tab: "backup", pane: "backup", title: "Backup", keywords: "download restore email" },
  { tab: "languages", title: "Languages", keywords: "i18n translation" },
  { tab: "notes", title: "Messages", keywords: "notification notice" },
  { tab: "automation", title: "Automation", keywords: "cron jobs low stock sales collection overdue day end" },
  { tab: "branches", title: "Branches", keywords: "shop branch" },
  { tab: "devices", title: "POS devices", keywords: "till device code" },
  { tab: "audit", title: "Activity logs", keywords: "audit history changes" },
  { tab: "customers", title: "Customer duplicates", keywords: "merge mobile gstin email" },
  { tab: "analytics", pane: "overview", title: "Google Analytics", keywords: "traffic website" },
  { tab: "analytics", pane: "realtime", title: "Realtime", keywords: "analytics live" },
  { tab: "analytics", pane: "acquisition", title: "Acquisition", keywords: "analytics source" },
  { tab: "analytics", pane: "settings", title: "Analytics settings", keywords: "ga4 measurement" },
  { tab: "seo", pane: "overview", title: "SEO Overview", keywords: "search keywords" },
  { tab: "seo", pane: "keywords", title: "Keywords", keywords: "seo" },
  { tab: "seo", pane: "pages", title: "SEO Pages", keywords: "seo meta" },
  { tab: "seo", pane: "settings", title: "Global SEO Settings", keywords: "seo" },
  { tab: "website", pane: "images", title: "Login Page", keywords: "website images branding" },
  { tab: "website", pane: "homepage", title: "Homepage", keywords: "website" },
  { tab: "website", pane: "register", title: "Registration Page", keywords: "website" },
  { tab: "website", pane: "contact", title: "Contact Page", keywords: "website" },
  { tab: "website", pane: "media", title: "Media Library", keywords: "website images" },
  { tab: "website", pane: "branding", title: "Branding", keywords: "website logo" },
];

function currentPageHint() {
  if (tab === "backup") return backupPane === "settings" ? "WhatsApp, SMTP, and auto-messages" : PAGE_HINTS.backup;
  if (tab === "website") return WEBSITE_HINTS[websitePane] || PAGE_HINTS.website;
  return PAGE_HINTS[tab] || "Platform control";
}

function setMasterNavOpen(on) {
  const app = $("master-app");
  const toggle = $("master-nav-toggle");
  const scrim = $("master-nav-scrim");
  document.body.classList.toggle("master-nav-open", Boolean(on) && !document.body.classList.contains("master-locked"));
  if (toggle) toggle.setAttribute("aria-expanded", on ? "true" : "false");
  if (scrim) scrim.hidden = !on;
  if (app) app.classList.toggle("nav-open", Boolean(on));
}

function syncMasterNav() {
  document.querySelectorAll(".master-nav [data-tab]").forEach((b) => {
    const backup = b.dataset.backupPane;
    const analytics = b.dataset.analyticsPane;
    let on = b.dataset.tab === tab;
    if (backup != null) on = tab === "backup" && backup === backupPane;
    if (analytics != null) on = tab === "analytics" && analytics === analyticsPane;
    const seo = b.dataset.seoPane;
    if (seo != null) on = tab === "seo" && seo === seoPane;
    const website = b.dataset.websitePane;
    if (website != null) {
      if (website === "images") on = tab === "website" && (websitePane === "images" || WEBSITE_LOGIN_PANES.includes(websitePane));
      else on = tab === "website" && website === websitePane;
    }
    b.classList.toggle("active", on);
  });
  document.querySelectorAll(".master-nav-group[data-nav-family]").forEach((g) => {
    const tabs = NAV_FAMILIES[g.dataset.navFamily] || [];
    if (tabs.includes(tab)) g.classList.add("is-open");
    const toggle = g.querySelector("[data-nav-toggle]");
    if (toggle) toggle.setAttribute("aria-expanded", g.classList.contains("is-open") ? "true" : "false");
  });
}

(() => {
  const saved = localStorage.getItem("pos_remember_master");
  if (!saved) return;
  const form = $("master-login");
  const email = form.querySelector('[name="email"]');
  const box = form.querySelector('[name="remember"]');
  if (email) email.value = saved;
  if (box) box.checked = true;
})();

async function boot() {
  try {
    let me = await api("/api/auth/me");
    if (me.type === "staff" && me.impersonating) {
      await api("/api/auth/exit-impersonate", { method: "POST" });
      me = await api("/api/auth/me");
    }
    if (me.type !== "master") throw new Error("not master");
    paintMasterIdentity(me.admin);
    showLogin(false);
    api("/api/master/health").then((health) => paintSystemStatus(health)).catch(() => paintSystemStatus({ database: "unavailable" }));
    await render();
  } catch {
    showLogin(true);
  }
}

(() => {
  const pass = document.querySelector("#master-login [name='password']");
  const toggle = $("master-pass-toggle");
  if (!pass || !toggle) return;
  toggle.addEventListener("click", () => {
    const show = pass.type === "password";
    pass.type = show ? "text" : "password";
    toggle.textContent = show ? "Hide" : "Show";
    toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
})();

$("master-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const hint = $("login-hint");
  const submit = $("master-login-submit");
  if (hint) {
    hint.className = "hint";
    hint.textContent = "Signing in…";
  }
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Signing in…";
  }
  try {
    await api("/api/auth/master-login", {
      method: "POST",
      body: JSON.stringify({
        email: fd.get("email"),
        password: fd.get("password"),
        remember: Boolean(fd.get("remember")),
      }),
    });
    if (fd.get("remember")) localStorage.setItem("pos_remember_master", String(fd.get("email") || ""));
    else localStorage.removeItem("pos_remember_master");
    showLogin(false);
    const me = await api("/api/auth/me");
    if (me?.admin) paintMasterIdentity(me.admin);
    api("/api/master/health").then((health) => paintSystemStatus(health)).catch(() => paintSystemStatus({ database: "unavailable" }));
    await render();
  } catch (err) {
    if (hint) {
      hint.textContent = err.message;
      hint.className = "hint error";
    }
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Sign in";
    }
  }
});

$("logout").onclick = async () => {
  await api("/api/auth/logout", { method: "POST" });
  location.href = "/login.html";
};

function backupFamilyTabs(active) {
  const tabBtn = (id, label) =>
    `<button class="btn${active === id ? " active" : ""}" type="button" role="tab" aria-selected="${active === id}" data-master-pane="${id}">${label}</button>`;
  return `<div class="settings-tabs" role="tablist" aria-label="Settings, backup, and messages">
    ${tabBtn("settings", "Settings")}
    ${tabBtn("backup", "Backup")}
    ${tabBtn("notes", "Messages")}
    ${tabBtn("automation", "Automation")}
  </div>`;
}

function bindBackupFamilyTabs(root) {
  root?.querySelectorAll("[data-master-pane]").forEach((btn) => {
    btn.onclick = () => {
      const pane = btn.dataset.masterPane;
      if (pane === "notes") setMasterTab("notes");
      else if (pane === "automation") setMasterTab("automation");
      else setMasterTab("backup", pane);
    };
  });
}

function resolveWebsitePane(pane) {
  const p = String(pane || "").trim();
  if (!p) return "images";
  return p;
}

function waitMasterUi(name, tries = 40) {
  return new Promise((resolve) => {
    const tick = () => {
      if (window[name]?.render) return resolve(true);
      if (tries-- <= 0) return resolve(false);
      setTimeout(tick, 50);
    };
    tick();
  });
}

function setMasterTab(next, pane) {
  tab = next;
  if (next === "backup") backupPane = pane || "settings";
  if (next === "analytics") analyticsPane = pane || "overview";
  if (next === "seo") seoPane = pane || "overview";
  if (next === "website") websitePane = resolveWebsitePane(pane);
  syncMasterNav();
  document.querySelector(".master-main")?.scrollTo({ top: 0 });
  if (window.matchMedia("(max-width: 900px)").matches) setMasterNavOpen(false);
  render();
}

document.querySelectorAll(".master-nav [data-tab]").forEach((btn) => {
  btn.onclick = () =>
    setMasterTab(
      btn.dataset.tab,
      btn.dataset.backupPane || btn.dataset.analyticsPane || btn.dataset.seoPane || btn.dataset.websitePane,
    );
});

document.querySelectorAll(".master-nav [data-nav-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const group = btn.closest(".master-nav-group");
    if (!group) return;
    const family = btn.dataset.navToggle;
    const tabs = NAV_FAMILIES[family] || [];
    if (tabs.includes(tab) && group.classList.contains("is-open")) return;
    group.classList.toggle("is-open");
    btn.setAttribute("aria-expanded", group.classList.contains("is-open") ? "true" : "false");
  });
});

function bindMasterJump() {
  const input = $("master-jump-q");
  const list = $("master-jump-list");
  if (!input || !list || input.dataset.bound) return;
  input.dataset.bound = "1";
  const paint = () => {
    const q = String(input.value || "").trim().toLowerCase();
    const hits = MASTER_PAGES.filter((p) => !q || `${p.title} ${p.keywords || ""}`.toLowerCase().includes(q)).slice(0, 16);
    list.hidden = !hits.length || document.activeElement !== input;
    list.innerHTML = hits
      .map((p, i) => `<button type="button" class="master-jump-item" data-jump="${i}">${attr(p.title)}</button>`)
      .join("");
    list.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.onclick = () => {
        const page = hits[Number(btn.dataset.jump)];
        if (!page) return;
        input.value = "";
        list.hidden = true;
        setMasterTab(page.tab, page.pane);
      };
    });
  };
  input.addEventListener("input", paint);
  input.addEventListener("focus", paint);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      list.querySelector("[data-jump]")?.click();
    }
    if (e.key === "Escape") {
      list.hidden = true;
      input.blur();
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.body.classList.contains("master-locked")) {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".master-jump")) list.hidden = true;
  });
}

$("master-nav-toggle")?.addEventListener("click", () => {
  setMasterNavOpen(!document.body.classList.contains("master-nav-open"));
});
$("master-nav-scrim")?.addEventListener("click", () => setMasterNavOpen(false));
bindMasterJump();

function stopLivePoll() {
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = 0;
}

function stopBizPoll() {
  if (bizTimer) clearInterval(bizTimer);
  bizTimer = 0;
  bizMapView?.destroy?.();
  bizMapView = null;
}

function stopSyncPoll() {
  if (syncTimer) clearInterval(syncTimer);
  syncTimer = 0;
}

function growthMarkup(item) {
  if (!item || item.growth === null || item.growth === undefined) return "";
  const n = Number(item.growth);
  const dir = n > 0 ? "up" : n < 0 ? "down" : "flat";
  const sign = n > 0 ? "+" : "";
  return `<span class="master-growth is-${dir}">${sign}${n}%</span>`;
}

const KPI_ICONS = {
  shop: `<svg viewBox="0 0 24 24"><path d="M3 21h18M6 21V7l6-3 6 3v14"/></svg>`,
  users: `<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="3"/></svg>`,
  pulse: `<svg viewBox="0 0 24 24"><path d="M3 12h4l2-5 4 10 2-5h6"/></svg>`,
  plan: `<svg viewBox="0 0 24 24"><path d="M6 4h12v16H6zM9 8h6M9 12h6"/></svg>`,
  sales: `<svg viewBox="0 0 24 24"><path d="M4 19V5M4 19h16"/><path d="m7 14 4-4 3 3 5-6"/></svg>`,
  bill: `<svg viewBox="0 0 24 24"><path d="M6 3h9l5 5v13H6z"/><path d="M14 3v6h6"/></svg>`,
};

function sparklineSvg(rows, key) {
  const list = (rows || []).slice(-24);
  if (list.length < 2) return "";
  const vals = list.map((row) => Number(row[key]) || 0);
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals, 0);
  const w = 120;
  const h = 32;
  const span = max - min || 1;
  const pts = vals
    .map((v, i) => {
      const x = (i / (vals.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return `<svg class="ma-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" /></svg>`;
}

function kpiButton(label, value, item, nextTab, opts = {}) {
  const spark = opts.series ? sparklineSvg(opts.series, opts.key || "sales") : "";
  return `<button type="button" class="master-kpi" data-open-tab="${attr(nextTab || "")}">
    <span class="ma-kpi-top"><span class="ma-kpi-icon" aria-hidden="true">${KPI_ICONS[opts.icon] || KPI_ICONS.pulse}</span>${growthMarkup(item)}</span>
    <span class="ma-kpi-label">${attr(label)}</span>
    <strong>${value}</strong>
    ${spark}
  </button>`;
}

function revenueChart(rows) {
  const list = (rows || []).slice(-31);
  if (!list.length) return `<p class="hint">No bills in this range.</p>`;
  const vals = list.map((row) => Number(row.sales) || 0);
  const max = Math.max(...vals, 1);
  const w = 640;
  const h = 220;
  const padX = 8;
  const padY = 16;
  const coords = vals.map((v, i) => {
    const x = padX + (i / Math.max(list.length - 1, 1)) * (w - padX * 2);
    const y = h - padY - (v / max) * (h - padY * 2);
    return [x, y];
  });
  const line = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${coords[0][0].toFixed(1)},${h - padY} ${line} ${coords.at(-1)[0].toFixed(1)},${h - padY}`;
  const axis = [list[0], list[Math.floor((list.length - 1) / 2)], list.at(-1)];
  return `<div class="ma-chart" role="img" aria-label="Sales by day"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polygon class="ma-chart-area" points="${area}" /><polyline class="ma-chart-line" points="${line}" /></svg><div class="ma-chart-axis">${axis
    .map((row) => `<span>${attr(String(row?.day || "").slice(5))}</span>`)
    .join("")}</div><p class="ma-chart-legend"><i></i>Sales</p></div>`;
}

function categoryDonut(rows) {
  const list = (rows || []).filter((row) => Number(row.n) > 0).slice(0, 8);
  const total = list.reduce((sum, row) => sum + (Number(row.n) || 0), 0);
  if (!total) return `<p class="hint">No businesses yet.</p>`;
  const r = 42;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const slices = list
    .map((row, i) => {
      const n = Number(row.n) || 0;
      const len = (n / total) * c;
      const dash = `${len.toFixed(2)} ${(c - len).toFixed(2)}`;
      const offset = (-acc).toFixed(2);
      acc += len;
      return `<circle class="ma-donut-slice ma-slice-${i}" r="${r}" cx="60" cy="60" fill="none" stroke-width="14" stroke-dasharray="${dash}" stroke-dashoffset="${offset}"><title>${attr(row.label)} ${n}</title></circle>`;
    })
    .join("");
  const legend = list
    .map((row, i) => {
      const n = Number(row.n) || 0;
      const pct = Math.round((n / total) * 100);
      return `<li><i class="ma-slice-${i}"></i><span>${attr(row.label)}</span><strong>${n}</strong><em>${pct}%</em></li>`;
    })
    .join("");
  return `<div class="ma-donut"><svg viewBox="0 0 120 120" role="img" aria-label="Business types"><g transform="rotate(-90 60 60)">${slices}</g><text x="60" y="58" text-anchor="middle">${total}</text><text x="60" y="74" text-anchor="middle">Shops</text></svg><ul>${legend}</ul></div>`;
}

function subscriptionMix(subs) {
  const parts = [
    ["Active", Number(subs?.active) || 0, "is-ok"],
    ["Expired", Number(subs?.expired) || 0, "is-bad"],
    ["Suspended", Number(subs?.suspended) || 0, "is-warn"],
    ["Inactive", Number(subs?.inactive) || 0, "is-muted"],
  ];
  const total = parts.reduce((sum, part) => sum + part[1], 0);
  if (!total) return `<p class="hint">No subscriptions yet.</p>`;
  return `<div class="ma-mix" role="img" aria-label="Subscription mix">${parts
    .map(([label, n, cls]) => `<span class="${cls}" style="width:${(n / total) * 100}%" title="${attr(label)} ${n}"></span>`)
    .join("")}</div><ul class="ma-mix-legend">${parts.map(([label, n]) => `<li><span>${attr(label)}</span><strong>${n}</strong></li>`).join("")}</ul>`;
}

function loadFigure(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : "";
}

function applicationLoadText(health) {
  const one = loadFigure(health?.load1 ?? health?.loadAvg);
  const five = loadFigure(health?.load5);
  const fifteen = loadFigure(health?.load15);
  if (!one && !five && !fifteen) return "Unavailable";
  if (one && !five && !fifteen) return one;
  return [one || "—", five || "—", fifteen || "—"].join(" / ");
}

function healthLines(health) {
  if (!health) return `<p class="hint">System status is unavailable.</p>`;
  const rows = [
    ["Database", health.database || "—"],
    ["Query", `${Number(health.dbMs) || 0} ms`],
    ["Application load", applicationLoadText(health)],
  ];
  if (health.uptimeSeconds) rows.push(["Process uptime", `${Math.round(Number(health.uptimeSeconds) / 60)} min`]);
  if (health.memoryRss) rows.push(["Process memory", `${Math.round(Number(health.memoryRss) / 1048576)} MB`]);
  return `<ul class="ma-health-list">${rows.map(([label, value]) => `<li><span>${attr(label)}</span><strong>${attr(value)}</strong></li>`).join("")}</ul><p class="hint">Application load is the 1, 5, and 15 minute average.</p>${health.note ? `<p class="hint">${attr(health.note)}</p>` : ""}`;
}

function livePreviewTable(payload) {
  const rows = payload?.rows || [];
  if (!rows.length) return `<p class="hint">No staff accounts in this view.</p>`;
  const when = (value) => (value ? String(value).replace("T", " ").slice(0, 16) : "—");
  return `<div class="table-wrap"><table class="master-live-table"><thead><tr><th>Business</th><th>User</th><th>Status</th><th>Last activity</th><th>Device</th><th>Plan</th></tr></thead><tbody>${rows
    .map(
      (row) => `<tr>
        <td>${attr(row.businessName)}</td>
        <td><strong>${attr(row.name)}</strong><span>${attr(row.role || "")}</span></td>
        <td><span class="master-presence${row.online ? " is-on" : ""}">${row.online ? "Online" : "Offline"}</span></td>
        <td>${attr(when(row.lastActivity))}</td>
        <td>${attr(row.device)} · ${attr(row.browser)}</td>
        <td>${attr(row.plan)}</td>
      </tr>`,
    )
    .join("")}</tbody></table></div>`;
}

function readNoticeIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem("pos_master_notice_read") || "[]"));
  } catch {
    return new Set();
  }
}

function paintMasterNotices() {
  const panel = $("master-notice-panel");
  const button = $("master-notices");
  if (!panel || !button) return;
  const seen = readNoticeIds();
  const unread = masterNotices.filter((item) => !seen.has(item.id)).length;
  const badge = button.querySelector(".ma-badge");
  if (badge) {
    badge.hidden = !unread;
    badge.textContent = unread > 9 ? "9+" : String(unread);
  } else button.textContent = unread ? `Alerts ${unread}` : "Alerts";
  panel.innerHTML = masterNotices.length
    ? masterNotices
        .map(
          (item) => `<button type="button" class="master-notice${seen.has(item.id) ? "" : " is-new"}" data-notice="${attr(item.id)}">
            <strong>${attr(item.title)}</strong>
            <span>${attr(item.body || "")}</span>
          </button>`,
        )
        .join("")
    : `<p class="hint">No new shops, renewals, or expired plans right now.</p>`;
}

function paintThemeButton() {
  const theme = $("master-theme");
  if (!theme) return;
  const dark = document.body.classList.contains("master-dark");
  theme.textContent = dark ? "Light" : "Dark";
  theme.setAttribute("aria-pressed", dark ? "true" : "false");
  theme.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
}

function paintSystemStatus(health) {
  const el = $("master-system-status");
  if (!el) return;
  if (!health) {
    el.className = "ma-status";
    el.innerHTML = `<span class="ma-dot" aria-hidden="true"></span>Checking system`;
    return;
  }
  const ok = health.database === "connected";
  const load = applicationLoadText(health);
  const loadBit = load !== "Unavailable" ? ` · load ${load}` : "";
  el.className = `ma-status${ok ? " is-ok" : " is-bad"}`;
  el.innerHTML = `<span class="ma-dot" aria-hidden="true"></span>${ok ? "System operational" : "Database unavailable"}${attr(loadBit)}`;
  if (health.note) el.title = health.note;
}

function bindMasterMenu(buttonId, panelId) {
  const button = $(buttonId);
  const panel = $(panelId);
  if (!button || !panel || button.dataset.boundMenu) return;
  button.dataset.boundMenu = "1";
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = panel.hidden;
    document.querySelectorAll(".ma-menu-panel").forEach((el) => {
      el.hidden = true;
    });
    panel.hidden = !open;
    button.setAttribute("aria-expanded", open ? "true" : "false");
  });
}

function bindMasterChrome() {
  const theme = $("master-theme");
  if (localStorage.getItem("pos_master_theme") === "dark") document.body.classList.add("master-dark");
  paintThemeButton();
  const app = $("master-app");
  const collapse = $("master-nav-collapse");
  if (localStorage.getItem("pos_master_collapsed") === "1") app?.classList.add("is-collapsed");
  collapse?.setAttribute("aria-expanded", app?.classList.contains("is-collapsed") ? "false" : "true");
  collapse?.addEventListener("click", () => {
    app?.classList.toggle("is-collapsed");
    const closed = app?.classList.contains("is-collapsed");
    localStorage.setItem("pos_master_collapsed", closed ? "1" : "0");
    collapse.setAttribute("aria-expanded", closed ? "false" : "true");
  });
  $("master-side-profile")?.addEventListener("click", () => setMasterTab("profile"));
  $("master-side-logout")?.addEventListener("click", () => $("logout")?.click());
  document.querySelectorAll(".master-topbar [data-open-tab], #master-profile-menu [data-open-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.openTab;
      if (!next) return;
      $("master-quick-menu") && ($("master-quick-menu").hidden = true);
      $("master-profile-menu") && ($("master-profile-menu").hidden = true);
      setMasterTab(next, btn.dataset.openPane);
    });
  });
  bindMasterMenu("master-quick", "master-quick-menu");
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".ma-menu")) {
      document.querySelectorAll(".ma-menu-panel").forEach((el) => {
        el.hidden = true;
      });
    }
  });
  theme?.addEventListener("click", () => {
    document.body.classList.toggle("master-dark");
    localStorage.setItem("pos_master_theme", document.body.classList.contains("master-dark") ? "dark" : "light");
    paintThemeButton();
  });
  $("master-notices")?.addEventListener("click", async () => {
    const panel = $("master-notice-panel");
    if (!panel) return;
    const open = panel.hidden;
    panel.hidden = !open;
    $("master-notices")?.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && !masterNotices.length) {
      try {
        const insight = await api("/api/master/insights?range=30");
        masterNotices = insight.notices || [];
        paintMasterNotices();
      } catch (err) {
        panel.innerHTML = `<p class="hint error">${attr(err.message)}</p>`;
      }
    }
  });
  $("master-notice-panel")?.addEventListener("click", (event) => {
    const item = event.target.closest("[data-notice]");
    if (!item) return;
    const seen = readNoticeIds();
    seen.add(item.dataset.notice);
    localStorage.setItem("pos_master_notice_read", JSON.stringify([...seen].slice(-200)));
    paintMasterNotices();
  });
}

bindMasterChrome();

const ALERT_LOG_KIND_LABEL = {
  welcome: "Welcome",
  credentials: "User ID",
  updates: "Update",
  closing: "Closing",
  low_stock: "Low stock",
  renewal_before: "Renewal",
  renewal_expired: "Expired",
  test: "Test",
  backup: "Backup",
};

function alertLogKindLabel(kind) {
  return ALERT_LOG_KIND_LABEL[kind] || kind || "—";
}

function alertLogStatusValue(row) {
  const s = String(row?.status || "");
  if (s === "queued" && /HTTP 20\d/.test(String(row?.detail || row?.error || ""))) return "sent";
  return s || "—";
}

function alertLogStatusChip(row) {
  const s = typeof row === "string" ? row : alertLogStatusValue(row);
  const kind = s === "failed" ? "is-bad" : s === "skipped" || s === "queued" ? "is-warn" : "is-ok";
  const label = s === "queued" ? "Queued" : s === "sent" ? "Sent" : s === "skipped" ? "Skipped" : s === "failed" ? "Failed" : s;
  return `<span class="item-chip ${kind}">${label}</span>`;
}

function alertLogDetail(row) {
  const err = String(row?.error || "").trim();
  const detail = String(row?.detail || "").trim();
  if (err) return err;
  if (/^HTTP 20\d$/.test(detail)) return `${detail} · WhatsApp accepted`;
  return detail || row?.subject || "—";
}

function alertLogChannelLabel(channel) {
  return channel === "whatsapp" ? "WhatsApp" : channel === "email" ? "Email" : channel || "—";
}

function formatAlertLogTo(row) {
  const n = String(row?.recipient || "").replace(/\D/g, "");
  if (row?.channel === "whatsapp" && n) return n.length === 10 ? `+91${n}` : `+${n}`;
  return row?.recipient || "—";
}

function uniqueAlertLogRecipients(list) {
  const wa = [];
  const mail = [];
  const seenWa = new Set();
  const seenMail = new Set();
  for (const row of list || []) {
    if (row?.channel === "whatsapp") {
      const to = formatAlertLogTo(row);
      if (to && to !== "—" && !seenWa.has(to)) {
        seenWa.add(to);
        wa.push(to);
      }
    } else if (row?.channel === "email") {
      const to = String(row?.recipient || "").trim();
      if (to && !seenMail.has(to.toLowerCase())) {
        seenMail.add(to.toLowerCase());
        mail.push(to);
      }
    }
  }
  return { wa, mail };
}

function alertLogRecipientChips(items, empty) {
  if (!items.length) return `<span class="hint">${empty}</span>`;
  return items.map((to) => `<button class="item-chip is-ok" type="button" data-alert-log-to="${attr(to)}">${attr(to)}</button>`).join("");
}

function alertRecipientsFromSend(out) {
  const results = Array.isArray(out?.results) ? out.results : [];
  return [...new Set(results.map(formatAlertWaTo).filter(Boolean))];
}

function openWaEmailLog(out) {
  panelFlash = summarizeAlertDelivery(out);
  const tos = alertRecipientsFromSend(out);
  alertLogFocus = tos[0] ? String(tos[0]).replace(/\D/g, "").slice(-10) : "";
  setMasterTab("alert-log");
}

function alertLogRowHay(row) {
  const to = formatAlertLogTo(row);
  const digits = String(row?.recipient || to || "").replace(/\D/g, "");
  return `${row.shop_name || ""} ${row.recipient || ""} ${to} ${digits} ${row.kind || ""} ${row.channel || ""} ${row.subject || ""} ${row.error || ""} ${row.detail || ""}`.toLowerCase();
}

function alertLogPageHtml(rows, recipientRows) {
  const list = rows || [];
  const recipientSource = Array.isArray(recipientRows) && recipientRows.length ? recipientRows : list;
  const waN = list.filter((r) => r.channel === "whatsapp").length;
  const mailN = list.filter((r) => r.channel === "email").length;
  const failN = list.filter((r) => r.status === "failed").length;
  const skipN = list.filter((r) => r.status === "skipped").length;
  const recips = uniqueAlertLogRecipients(recipientSource);
  const flash = panelFlash
    ? `<p class="hint ok" id="alert-log-flash" style="white-space:pre-line">${attr(panelFlash)}</p>`
    : "";
  return `<div class="items-desk master-desk expiry-alerts-desk">
    ${masterHero("Platform", "WhatsApp & Email log", "Every WhatsApp number and email this platform sent or mailed. Sent + HTTP 200 means CPASS accepted the chat.", [
      { label: "Rows", value: list.length },
      { label: "Numbers", value: recips.wa.length },
      { label: "Emails", value: recips.mail.length },
      { label: "Failed", value: failN, warn: failN > 0 },
    ])}
    <section class="settings item-composer expiry-alerts-panel">
      ${flash}
      <div class="alert-log-recipients">
        <div>
          <p class="support-preview-label">Every number</p>
          <div class="msg-chips" id="alert-log-wa-chips">${alertLogRecipientChips(recips.wa, "No WhatsApp numbers yet.")}</div>
        </div>
        <div>
          <p class="support-preview-label">Every email</p>
          <div class="msg-chips" id="alert-log-mail-chips">${alertLogRecipientChips(recips.mail, "No emails yet.")}</div>
        </div>
      </div>
      <div class="items-library-head expiry-alerts-filters">
        <div class="settings-tabs" role="tablist" aria-label="Channel filters">
          <button class="btn active" type="button" data-alert-log-filter="all">All</button>
          <button class="btn" type="button" data-alert-log-filter="whatsapp">WhatsApp</button>
          <button class="btn" type="button" data-alert-log-filter="email">Email</button>
          <button class="btn" type="button" data-alert-log-filter="failed">Failed</button>
          <button class="btn" type="button" data-alert-log-filter="skipped">Skipped</button>
        </div>
        <input id="alert-log-search" type="search" placeholder="Search shop, number, email…" autocomplete="off" />
      </div>
      <div class="table-wrap expired-accounts-table">
        ${
          list.length
            ? table(
                ["When", "Channel", "Shop", "To", "Type", "Status", "Detail"],
                list.map((r) => [
                  formatPlatformTime(r.created_at),
                  alertLogChannelLabel(r.channel),
                  attr(r.shop_name || "—"),
                  attr(formatAlertLogTo(r)),
                  alertLogKindLabel(r.kind),
                  alertLogStatusChip(r),
                  attr(alertLogDetail(r)),
                ]),
              ).replace("<tbody>", `<tbody id="alert-log-body">`)
            : `<p class="hint">No WhatsApp or email attempts yet. Send an alert, then refresh this page.</p>`
        }
      </div>
      <p class="hint">${skipN ? `${skipN} skipped (often SMTP not configured). ` : ""}Latest ${list.length} rows. Every number and every email above is the full list, not only these rows.</p>
    </section>
  </div>`;
}

function bindAlertLogPage(rows) {
  const list = rows || [];
  const body = $("alert-log-body");
  if (panelFlash) panelFlash = "";
  if (!body) return;
  let filter = "all";
  const paint = () => {
    const q = String($("alert-log-search")?.value || "").trim().toLowerCase();
    const shown = list.filter((r) => {
      if (filter === "whatsapp" || filter === "email") {
        if (r.channel !== filter) return false;
      } else if (filter === "failed" || filter === "skipped") {
        if (r.status !== filter) return false;
      }
      return !q || alertLogRowHay(r).includes(q);
    });
    body.innerHTML = shown
      .map(
        (r) => `<tr>
          <td>${formatPlatformTime(r.created_at)}</td>
          <td>${alertLogChannelLabel(r.channel)}</td>
          <td>${attr(r.shop_name || "—")}</td>
          <td>${attr(formatAlertLogTo(r))}</td>
          <td>${alertLogKindLabel(r.kind)}</td>
          <td>${alertLogStatusChip(r.status)}</td>
          <td>${attr(r.error || r.detail || r.subject || "—")}</td>
        </tr>`,
      )
      .join("");
  };
  document.querySelectorAll("[data-alert-log-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filter = btn.dataset.alertLogFilter || "all";
      document.querySelectorAll("[data-alert-log-filter]").forEach((b) => b.classList.toggle("active", b === btn));
      paint();
    });
  });
  const search = $("alert-log-search");
  search?.addEventListener("input", paint);
  document.querySelectorAll("[data-alert-log-to]").forEach((chip) => {
    const to = chip.dataset.alertLogTo || "";
    const digits = to.replace(/\D/g, "");
    if (alertLogFocus && digits.endsWith(alertLogFocus)) chip.classList.add("is-warn");
    chip.onclick = () => {
      if (!search) return;
      search.value = digits || to;
      paint();
    };
  });
  alertLogFocus = "";
}

function formatPlatformTime(value) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function auditDetails(row) {
  const target = row.target_name || "";
  let extra = "";
  if (row.details) {
    try {
      const d = typeof row.details === "string" ? JSON.parse(row.details) : row.details;
      const bits = [];
      if (d.customer_name) bits.push(d.customer_name);
      if (d.total != null) bits.push(`₹${Number(d.total).toFixed(2)}`);
      if (d.payment_method) bits.push(String(d.payment_method).toUpperCase());
      extra = bits.join(" · ");
    } catch {
      extra = String(row.details).slice(0, 80);
    }
  }
  return [target, extra].filter(Boolean).join(" — ");
}

function businessLabel(row) {
  if (row.business_name) return row.business_name;
  if (row.business_id === "platform") return "Platform";
  return row.business_id || "—";
}

async function enterBusinessPos(businessId) {
  await api(`/api/master/businesses/${businessId}/enter`, { method: "POST" });
  location.replace("/index.html");
}

async function enterUserPos(userId) {
  await api(`/api/master/users/${userId}/enter`, { method: "POST" });
  location.replace("/index.html");
}

function bindEnterPosButtons(root) {
  root.querySelectorAll("[data-enter]").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await enterBusinessPos(btn.dataset.enter);
      } catch (err) {
        alert(err.message || "Could not open POS");
        btn.disabled = false;
      }
    };
  });
  root.querySelectorAll("[data-enter-user]").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await enterUserPos(btn.dataset.enterUser);
      } catch (err) {
        alert(err.message || "Could not open POS");
        btn.disabled = false;
      }
    };
  });
}

function accountLocked(u) {
  if (!u?.locked_until) return false;
  const until = new Date(u.locked_until);
  return !Number.isNaN(until.getTime()) && until.getTime() > Date.now();
}

function accountStatusLabel(u) {
  if (u.status && u.status !== "active") return u.status;
  if (accountLocked(u)) return "Locked";
  const fails = Number(u.failed_logins) || 0;
  if (fails > 0) return `Active · ${fails} failed`;
  return "Active";
}

function bindPasswordForm(form, hint, whoEl, cancelBtn, saveFn) {
  if (!form) return {
    open() {},
  };
  cancelBtn.onclick = () => {
    form.hidden = true;
    form.reset();
    hint.textContent = "";
    hint.className = "hint";
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const password = String(fd.get("password") || "");
    const confirm = String(fd.get("confirm") || "");
    if (password !== confirm) {
      hint.textContent = "Password and confirm password do not match";
      hint.className = "hint error";
      return;
    }
    try {
      hint.className = "hint";
      hint.textContent = "Saving password…";
      await saveFn(fd, password);
      panelFlash = "Password saved. The new login is ready.";
      render();
    } catch (err) {
      hint.textContent = err.message;
      hint.className = "hint error";
    }
  };
  return {
    open(id, label) {
      form.hidden = false;
      if (form.user_id) form.user_id.value = id;
      if (form.business_id) form.business_id.value = id;
      if (whoEl) whoEl.textContent = label;
      form.password.value = "";
      form.confirm.value = "";
      hint.textContent = "";
      hint.className = "hint";
      form.scrollIntoView({ block: "start" });
      form.password.focus();
    },
  };
}

async function readBackupFile(input) {
  const file = input?.files?.[0];
  if (!file) throw new Error("Choose a backup JSON file first");
  const text = await file.text();
  const payload = JSON.parse(text);
  if (!payload || typeof payload !== "object") throw new Error("Backup file is not valid JSON");
  return payload;
}

function bindMasterBackup(root, shops, emailCfg = {}) {
  const shopSel = root.querySelector("#master-backup-shop");
  const shopDl = root.querySelector("#btn-master-shop-download");
  const shopHint = root.querySelector("#master-shop-backup-hint");
  const platformDl = root.querySelector("#btn-master-platform-download");
  function selectedShop() {
    return shops.find((s) => s.id === shopSel.value) || null;
  }
  function syncShopLink() {
    const shop = selectedShop();
    shopDl.href = shop ? posUrl(`/api/master/backup?business_id=${encodeURIComponent(shop.id)}`) : "#";
  }
  if (platformDl) platformDl.href = posUrl("/api/master/backup/platform");
  shopSel.onchange = syncShopLink;
  syncShopLink();
  shopDl.addEventListener("click", (e) => {
    syncShopLink();
    if (!selectedShop()) {
      e.preventDefault();
      shopHint.textContent = "Select a shop first";
      shopHint.className = "hint error";
    }
  });
  root.querySelector("#btn-master-shop-restore").onclick = async () => {
    shopHint.className = "hint";
    shopHint.textContent = "";
    const shop = selectedShop();
    if (!shop) {
      shopHint.textContent = "Select a shop first";
      shopHint.className = "hint error";
      return;
    }
    let payload;
    try {
      payload = await readBackupFile(root.querySelector("#master-shop-backup-file"));
    } catch (err) {
      shopHint.textContent = err.message;
      shopHint.className = "hint error";
      return;
    }
    if (payload.business_id && payload.business_id !== shop.id) {
      shopHint.textContent = "This file belongs to another shop. Select that shop first.";
      shopHint.className = "hint error";
      return;
    }
    if (!confirm(`Restore this backup into ${shop.name}? It replaces items, stock, customers, invoices, and purchases for that shop.`)) {
      return;
    }
    shopHint.textContent = "Restoring…";
    try {
      const data = await api(
        `/api/master/backup/restore?business_id=${encodeURIComponent(shop.id)}`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      shopHint.textContent = `Restored ${data.tables || 0} tables into ${shop.name}.`;
      shopHint.className = "hint ok";
    } catch (err) {
      shopHint.textContent = err.message;
      shopHint.className = "hint error";
    }
  };
  const platformHint = root.querySelector("#master-platform-backup-hint");
  root.querySelector("#btn-master-platform-download").addEventListener("click", () => {
    root.querySelector("#btn-master-platform-download").href = posUrl("/api/master/backup/platform");
  });
  root.querySelector("#btn-master-platform-restore").onclick = async () => {
    platformHint.className = "hint";
    platformHint.textContent = "";
    let payload;
    try {
      payload = await readBackupFile(root.querySelector("#master-platform-backup-file"));
    } catch (err) {
      platformHint.textContent = err.message;
      platformHint.className = "hint error";
      return;
    }
    if (
      !confirm(
        "Restore the full platform backup? This replaces every shop, plan, and master-admin record. Sign-in sessions stay as they are.",
      )
    ) {
      return;
    }
    const typed = prompt("Type RESTORE PLATFORM to confirm.");
    if (typed !== "RESTORE PLATFORM") {
      platformHint.textContent = "Platform restore cancelled.";
      return;
    }
    platformHint.textContent = "Restoring platform…";
    try {
      const data = await api("/api/master/backup/platform/restore", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      platformHint.textContent = `Restored ${data.tables || 0} platform tables.`;
      platformHint.className = "hint ok";
    } catch (err) {
      platformHint.textContent = err.message;
      platformHint.className = "hint error";
    }
  };
  bindMasterBackupEmail(root, emailCfg);
}

function backupEmailStatusHint(cfg = {}) {
  const hours = Array.isArray(cfg.hours) && cfg.hours.length ? cfg.hours : [6, 10, 14, 18, 22];
  const times = hours.map((h) => `${String(h).padStart(2, "0")}:00`).join(", ");
  const slot = String(cfg.last_slot || "");
  const m = slot.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})/);
  const last = m ? `Last sent ${m[1]} ${m[2]}:00 IST.` : "No automatic send logged yet.";
  const err = String(cfg.last_error || "").trim();
  const dest = cfg.to || cfg.fallback_to || "pos@atavtelecom.in";
  return `${last} Times: ${times} IST. Recipient falls back to ${dest}.${err ? ` Last error: ${err}` : ""}`;
}

function bindMasterBackupEmail(root, emailCfg = {}) {
  const enabled = root.querySelector("#master-backup-email-enabled");
  const toInput = root.querySelector("#master-backup-email-to");
  const hint = root.querySelector("#master-backup-email-hint");
  const meta = root.querySelector("#master-backup-email-meta");
  const saveBtn = root.querySelector("#btn-master-backup-email-save");
  const sendBtn = root.querySelector("#btn-master-backup-email-now");
  if (!enabled || !saveBtn || !sendBtn) return;
  const paintSwitch = () => {
    const label = enabled.closest(".alert-switch")?.querySelector(".alert-switch-label");
    if (label) label.textContent = enabled.checked ? "Active" : "Inactive";
  };
  enabled.addEventListener("change", paintSwitch);
  paintSwitch();
  saveBtn.onclick = async () => {
    hint.className = "hint";
    hint.textContent = "Saving…";
    try {
      const saved = await api("/api/master/backup/email/settings", {
        method: "POST",
        body: JSON.stringify({ enabled: enabled.checked ? "1" : "0", to: toInput?.value || "" }),
      });
      if (meta) meta.textContent = backupEmailStatusHint(saved);
      if (toInput && saved.to != null) toInput.value = saved.to;
      hint.textContent = `Saved. Emails go to ${saved.to || saved.fallback_to || "pos@atavtelecom.in"} at 06:00, 10:00, 14:00, 18:00, and 22:00 IST.`;
      hint.className = "hint ok";
    } catch (err) {
      hint.textContent = err.message;
      hint.className = "hint error";
    }
  };
  sendBtn.onclick = async () => {
    hint.className = "hint";
    hint.textContent = "Building and sending the platform backup…";
    sendBtn.disabled = true;
    try {
      const out = await api("/api/master/backup/email", { method: "POST", body: "{}" });
      if (meta) {
        meta.textContent = backupEmailStatusHint({
          ...emailCfg,
          last_slot: out.slot || emailCfg.last_slot,
          last_error: out.ok ? "" : out.error || emailCfg.last_error,
          to: toInput?.value || emailCfg.to,
        });
      }
      if (out.ok) {
        hint.textContent = `Sent to ${out.to || toInput?.value || "the backup mailbox"}${out.attached === false ? " (no attachment — file too large)" : ""}.`;
        hint.className = "hint ok";
      } else if (out.skipped) {
        hint.textContent = out.error || "Backup email was skipped.";
        hint.className = "hint";
      } else {
        hint.textContent = out.error || "Could not send backup email";
        hint.className = "hint error";
      }
    } catch (err) {
      hint.textContent = err.message;
      hint.className = "hint error";
    } finally {
      sendBtn.disabled = false;
    }
  };
}

function masterHero(kicker, title, lede, stats = []) {
  const statHtml = stats
    .map(
      (s) =>
        `<div class="items-stat${s.warn ? " is-warn" : ""}"><span>${s.label}</span><strong>${s.value}</strong></div>`,
    )
    .join("");
  return `<header class="items-hero">
    <div class="items-hero-copy">
      <p class="items-kicker">${kicker}</p>
      <h3>${title}</h3>
      <p class="lede">${lede}</p>
    </div>
    ${statHtml ? `<div class="items-hero-stats">${statHtml}</div>` : ""}
  </header>`;
}

function masterDesk(kicker, title, lede, stats, inner) {
  return `<div class="items-desk master-desk">${masterHero(kicker, title, lede, stats)}${inner}</div>`;
}

const MASTER_ZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "UTC", "Europe/London"];
const MASTER_LOCALES = [
  ["en", "English"],
  ["hi", "Hindi"],
  ["mr", "Marathi"],
  ["gu", "Gujarati"],
  ["bn", "Bengali"],
  ["ta", "Tamil"],
  ["te", "Telugu"],
  ["kn", "Kannada"],
  ["ml", "Malayalam"],
  ["pa", "Punjabi"],
  ["ur", "Urdu"],
];

function selectOptions(values, selected, placeholder) {
  const cur = String(selected || "");
  const rows = placeholder ? [`<option value="">${attr(placeholder)}</option>`] : [];
  const list = values.map((item) => (Array.isArray(item) ? item : [item, item]));
  for (const [value, label] of list) {
    rows.push(`<option value="${attr(value)}"${value === cur ? " selected" : ""}>${attr(label)}</option>`);
  }
  if (cur && !list.some(([value]) => value === cur)) {
    rows.push(`<option value="${attr(cur)}" selected>${attr(cur)}</option>`);
  }
  return rows.join("");
}

function masterProfilePlace(profile) {
  const parts = [profile?.address, profile?.city, profile?.district, profile?.state]
    .map((part) => String(part || "").trim())
    .filter(Boolean);
  return parts.filter((part, i) => part.toLowerCase() !== String(parts[i - 1] || "").toLowerCase()).join(", ");
}

function paintMasterIdentity(admin) {
  const name = admin?.name || "Master Admin";
  const extra = [admin?.designation, admin?.email].filter(Boolean).join(" · ");
  const html = `<strong>${attr(name)}</strong><span>${attr(extra || "My profile")}</span>`;
  const side = $("master-side-profile");
  if (side) side.innerHTML = html;
  const slot = $("master-profile-slot");
  if (!slot) return;
  slot.innerHTML = `<button type="button" class="ma-profile-btn" id="master-identity" aria-haspopup="menu" aria-expanded="false" aria-controls="master-profile-menu">${html}</button>`;
  $("master-identity")?.addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = $("master-profile-menu");
    if (!menu) return;
    const open = menu.hidden;
    document.querySelectorAll(".ma-menu-panel").forEach((el) => {
      el.hidden = true;
    });
    menu.hidden = !open;
    $("master-identity")?.setAttribute("aria-expanded", open ? "true" : "false");
  });
}

function advanceCard(tabId, pane, title, blurb) {
  return `<button class="master-advance-card" type="button" data-advance-tab="${tabId}"${pane ? ` data-advance-pane="${pane}"` : ""}>
    <strong>${title}</strong>
    <span>${blurb}</span>
  </button>`;
}

function bindAdvanceCards(root) {
  root?.querySelectorAll("[data-advance-tab]").forEach((btn) => {
    btn.onclick = () => setMasterTab(btn.dataset.advanceTab, btn.dataset.advancePane || undefined);
  });
}

function advanceHubHtml() {
  return masterDesk(
    "Platform",
    "Advanced",
    "Advanced tools: WhatsApp and SMTP, backups, shop notices, and the full branch, device, and audit lists.",
    [],
    `<div class="master-advance-grid">
      ${advanceCard("backup", "settings", "Settings", "WhatsApp, Hostinger SMTP, and Active or Inactive auto-messages.")}
      ${advanceCard("backup", "backup", "Backup", "Download or restore one shop, or the full platform.")}
      ${advanceCard("notes", "", "Messages", "Post a notice to one shop or every business.")}
      ${advanceCard("automation", "", "Automation", "Scheduled stock, sales, collection, and day-end reports.")}
      ${advanceCard("languages", "", "Languages", "India language pack coverage, missing keys, and import or export.")}
      ${advanceCard("branches", "", "Branches", "Every shop branch and its status.")}
      ${advanceCard("devices", "", "POS devices", "Registered tills and device codes.")}
      ${advanceCard("audit", "", "Audit log", "Who changed what across the platform.")}
      ${advanceCard("customers", "", "Customer duplicates", "Find and merge same-shop duplicates. History is kept; records are not deleted.")}
    </div>`,
  );
}

function statusChip(status) {
  const s = String(status || "—");
  const low = s.toLowerCase();
  const kind = /expir/.test(low) ? "is-warn" : /suspend|inactiv|lock/.test(low) ? "is-bad" : "is-ok";
  return `<span class="item-chip ${kind}">${attr(s)}</span>`;
}

function letterMark(name) {
  const t = String(name || "?").trim();
  return (t[0] || "?").toUpperCase();
}

const DEFAULT_SEND_KINDS = new Set(["renewal_before", "renewal_expired"]);

const ALERT_DEFS = [
  {
    key: "welcome",
    flag: "alert_welcome",
    title: "Welcome",
    blurb: "Sent when a shop is created or an owner signs up. The standard welcome email (no password) is still sent separately.",
    channels: "WhatsApp",
    metaName: "pos_welcome",
    placeholders: "{{shop}} {{name}} {{signInUrl}}",
  },
  {
    key: "credentials",
    flag: "alert_credentials",
    title: "User ID & password",
    blurb: "Login details when a shop, staff user, or password reset is created.",
    channels: "WhatsApp · Email",
    metaName: "pos_credentials",
    placeholders: "{{shop}} {{name}} {{username}} {{email}} {{password}} {{role}} {{signInUrl}}",
  },
  {
    key: "updates",
    flag: "alert_updates",
    title: "New update",
    blurb: "When you send a shop update from Settings → Messages.",
    channels: "WhatsApp · Email",
    metaName: "pos_update",
    placeholders: "{{shop}} {{title}} {{body}}",
  },
  {
    key: "closing",
    flag: "alert_closing",
    title: "Closing sales summary",
    blurb: "Once per shop per day after the closing hour. Hour 0 sends at 00:01 for the day that just ended.",
    channels: "WhatsApp · Email",
    metaName: "pos_closing",
    placeholders: "{{shop}} {{day}} {{bills}} {{takings}} {{cash}} {{upi}} {{card}} {{credit}} {{gst}} {{lowStock}}",
  },
  {
    key: "low_stock",
    flag: "alert_low_stock",
    title: "Low stock alert",
    blurb: "Sends the full low-stock list on WhatsApp to the business admin. Includes out-of-stock items, items at or below reorder, and piece items at or below the shop low-stock threshold.",
    channels: "WhatsApp · Email",
    metaName: "pos_low_stock",
    placeholders: "{{shop}} {{lowStock}}",
  },
  {
    key: "renewal_before",
    flag: "alert_renewal_before",
    title: "Renewal before expiry",
    blurb: "Once per shop in the last 7 days before the plan end date. Sent to every business with an expiry date.",
    channels: "WhatsApp · Email",
    metaName: "pos_renewal",
    placeholders: "{{shop}} {{name}} {{plan}} {{expiry}} {{days}} {{signInUrl}} {{supportPhone}}",
  },
  {
    key: "renewal_expired",
    flag: "alert_renewal_expired",
    title: "Expired plan",
    blurb: "Once after the plan end date. Sent to every expired business until they renew.",
    channels: "WhatsApp · Email",
    metaName: "pos_expired",
    placeholders: "{{shop}} {{name}} {{plan}} {{expiry}} {{signInUrl}} {{supportPhone}}",
  },
];

function templateVarOrder(tpl) {
  const seen = [];
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match;
  while ((match = re.exec(String(tpl || "")))) {
    if (!seen.includes(match[1])) seen.push(match[1]);
  }
  return seen;
}

function varOrderHtml(tpl) {
  const vars = templateVarOrder(tpl);
  if (!vars.length) return `<p class="hint full" data-var-order>Add {{variables}} in the message. CPASS sends them in that order.</p>`;
  return `<div class="msg-chips full" data-var-order>${vars
    .map((name, i) => `<span class="msg-chip">${i + 1} {{${attr(name)}}}</span>`)
    .join("")}</div>`;
}

function placeholderChips(raw) {
  return String(raw || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => `<button class="msg-chip" type="button" data-insert="${attr(token)}">${attr(token)}</button>`)
    .join("");
}

function todayYmdIst() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function formatMasterWhen(v) {
  const s = String(v || "");
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  if (m) return `${m[1]} ${m[2]}`;
  return s.replace("T", " ").slice(0, 16);
}

function dsaPayChip(status) {
  const s = String(status || "paid").toLowerCase();
  const label = s === "unpaid" ? "Unpaid" : s === "partial" ? "Partial" : "Paid";
  return `<span class="pay-status ${attr(s)}">${label}</span>`;
}

function dsaExcelHref() {
  const from = dsaFrom || todayYmdIst();
  const to = dsaTo || from;
  const q = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&code=${encodeURIComponent(dsaCode || "0001")}`;
  return typeof posUrl === "function" ? posUrl(`/api/master/dsa-sales/excel?${q}`) : `/api/master/dsa-sales/excel?${q}`;
}

function isExpiredBusiness(b) {
  const st = String(b?.computed_status || b?.status || "").toLowerCase();
  if (st === "expired") return true;
  const exp = ymd(b?.subscription_expires_at);
  if (!exp) return false;
  return exp <= todayYmdIst();
}

function formatPlatformDate(value) {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function activationDate(b) {
  return formatPlatformDate(b?.activated_at || b?.created_at);
}

function expiryDaysLabel(b) {
  const exp = ymd(b?.subscription_expires_at);
  if (!exp) return "—";
  const today = todayYmdIst();
  const days = Math.round((Date.parse(`${exp}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`;
  if (days === 0) return "Today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

function expiryFilterKind(b) {
  if (isExpiredBusiness(b)) return "expired";
  const exp = ymd(b?.subscription_expires_at);
  if (!exp) return "none";
  const today = todayYmdIst();
  const days = Math.round((Date.parse(`${exp}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (days >= 0 && days <= 7) return "due";
  return "active";
}

function expiryAlertsPageHtml(shops) {
  const rows = shops || [];
  const expiredN = rows.filter(isExpiredBusiness).length;
  const dueN = rows.filter((b) => expiryFilterKind(b) === "due").length;
  const noExpN = rows.filter((b) => !ymd(b.subscription_expires_at)).length;
  return `<div class="items-desk master-desk expiry-alerts-desk">
    ${masterHero("Platform", "Send alerts", "Pick alert types, then send WhatsApp and email to one shop or every shop. WhatsApp goes out through CPASS. Email From is pos@atavtelecom.in. Templates live in Settings.", [
      { label: "Shops", value: rows.length },
      { label: "Expired", value: expiredN, warn: expiredN > 0 },
      { label: "From", value: "pos@atavtelecom.in" },
      { label: "Types", value: ALERT_DEFS.length },
    ])}
    <section class="settings item-composer expiry-alerts-panel">
      <div class="item-composer-top">
        <p class="item-mode">Alert types</p>
        <p class="item-composer-note">Renewal and expired are ticked by default. All types to every shop can hit the 300-chats-a-minute limit. Send shops one by one if you just saw HTTP 429.</p>
      </div>
      <fieldset class="item-block" id="send-alert-kinds">
        <legend>Send</legend>
        <label class="alert-switch">
          <input type="checkbox" id="send-alert-all-types" />
          <span class="alert-switch-ui" aria-hidden="true"></span>
          <span class="alert-switch-label">All types</span>
        </label>
        ${ALERT_DEFS.map(
          (d) => `<label class="alert-switch">
            <input type="checkbox" data-send-kind="${d.key}" ${DEFAULT_SEND_KINDS.has(d.key) ? "checked" : ""} />
            <span class="alert-switch-ui" aria-hidden="true"></span>
            <span class="alert-switch-label">${d.title}</span>
          </label>`,
        ).join("")}
      </fieldset>
      <fieldset class="item-block" id="send-alert-update-fields">
        <legend>New update text</legend>
        <label class="full">Title <input id="send-alert-title" maxlength="180" placeholder="Holiday hours" /></label>
        <label class="full">Body <textarea id="send-alert-body" rows="3" maxlength="2000" placeholder="Optional details…"></textarea></label>
      </fieldset>
      <div class="item-composer-actions backup-actions">
        <button class="btn primary" type="button" id="send-alert-all-shops">Send to all shops</button>
        <button class="btn" type="button" id="expiry-send-expired">Expired only</button>
        <button class="btn" type="button" id="expiry-send-all">Renewal + expired</button>
        <button class="btn" type="button" id="open-alert-log">WA & Email log</button>
      </div>
      <div class="items-library-head expiry-alerts-filters">
        <div class="settings-tabs" role="tablist" aria-label="Shop filters">
          <button class="btn active" type="button" data-expiry-filter="all">All</button>
          <button class="btn" type="button" data-expiry-filter="expired">Expired</button>
          <button class="btn" type="button" data-expiry-filter="due">Due in 7 days</button>
          <button class="btn" type="button" data-expiry-filter="active">Active</button>
          <button class="btn" type="button" data-expiry-filter="none">No expiry</button>
        </div>
        <input id="expiry-search" type="search" placeholder="Search shop, owner, mobile…" autocomplete="off" />
      </div>
      <div class="table-wrap expired-accounts-table">
        <table id="expiry-table">
          <thead>
            <tr>
              <th>Shop</th>
              <th>Owner</th>
              <th>Status</th>
              <th>Activated</th>
              <th>Expires</th>
              <th>Days</th>
              <th>Mobile</th>
              <th>Email</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((b) => {
                const hay = `${b.name || ""} ${b.owner_name || ""} ${b.mobile || ""} ${b.email || ""} ${b.city || ""}`.toLowerCase();
                return `<tr data-expiry-row data-expiry-kind="${attr(expiryFilterKind(b))}" data-expiry-search="${attr(hay)}">
                  <td><strong>${attr(b.name)}</strong><br><span class="item-chip">${attr(b.plan_name || b.plan_id || "—")}</span></td>
                  <td>${attr(b.owner_name || "—")}</td>
                  <td>${statusChip(b.computed_status || b.status)}</td>
                  <td>${attr(activationDate(b))}</td>
                  <td>${attr(ymd(b.subscription_expires_at) || "—")}</td>
                  <td>${attr(expiryDaysLabel(b))}</td>
                  <td>${attr(b.mobile || "—")}</td>
                  <td>${attr(b.email || "—")}</td>
                  <td><button class="btn" type="button" data-send-alert-row="${attr(b.id)}">Send</button></td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
      <p class="hint" id="expiry-page-hint"></p>
    </section>
  </div>`;
}

function bindExpiryAlertsPage(shops) {
  $("open-alert-log")?.addEventListener("click", () => setMasterTab("alert-log"));
  const hint = $("expiry-page-hint");
  const allTypes = $("send-alert-all-types");
  const kindBoxes = [...document.querySelectorAll("[data-send-kind]")];
  const selectedKinds = () => {
    if (allTypes?.checked) return ALERT_DEFS.map((d) => d.key);
    return kindBoxes.filter((el) => el.checked).map((el) => el.dataset.sendKind);
  };
  const syncAllTypes = () => {
    if (!allTypes) return;
    allTypes.checked = kindBoxes.length > 0 && kindBoxes.every((el) => el.checked);
  };
  allTypes?.addEventListener("change", () => {
    kindBoxes.forEach((el) => {
      el.checked = allTypes.checked;
    });
  });
  kindBoxes.forEach((el) => el.addEventListener("change", syncAllTypes));
  const updateFields = $("send-alert-update-fields");
  const toggleUpdateFields = () => {
    const kinds = selectedKinds();
    if (updateFields) updateFields.hidden = !kinds.includes("updates");
  };
  kindBoxes.forEach((el) => el.addEventListener("change", toggleUpdateFields));
  allTypes?.addEventListener("change", toggleUpdateFields);
  toggleUpdateFields();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const alertResultLimited = (out) =>
    (out?.results || []).some((r) => /429|rate limited/i.test(String(r.wa?.error || r.wa?.reason || "")));
  const mergeAlertResults = (parts) => {
    const results = parts.flatMap((p) => (Array.isArray(p?.results) ? p.results : []));
    return {
      ok: true,
      results,
      summary: {
        wa: results.filter((r) => r.wa?.ok).length,
        mail: results.filter((r) => (r.mail || []).some((m) => m?.ok)).length,
        sent: results.filter((r) => r.wa?.ok || (r.mail || []).some((m) => m?.ok)).length,
        skipped: results.filter((r) => r.skipped).length,
        total: results.length,
      },
    };
  };
  const postSendShops = async (kinds, list, confirmText) => {
    if (!kinds.length) {
      if (hint) {
        hint.textContent = "Tick at least one alert type.";
        hint.className = "hint error";
      }
      return;
    }
    if (!list.length) {
      if (hint) {
        hint.textContent = "No shops to send to.";
        hint.className = "hint";
      }
      return;
    }
    if (confirmText && !confirm(confirmText)) return;
    if (hint) {
      hint.className = "hint";
      hint.textContent = `Sending 1/${list.length}…`;
    }
    const parts = [];
    const title = $("send-alert-title")?.value || "";
    const body = $("send-alert-body")?.value || "";
    for (let i = 0; i < list.length; i++) {
      const shop = list[i];
      if (hint) hint.textContent = `Sending ${i + 1}/${list.length} · ${shop.name || "shop"}…`;
      let tries = 0;
      while (tries < 3) {
        try {
          const out = await api("/api/master/alerts/send", {
            method: "POST",
            body: JSON.stringify({ kinds, business_id: shop.id, title, body }),
          });
          parts.push(out);
          if (alertResultLimited(out) && i < list.length - 1) {
            if (hint) hint.textContent = `WhatsApp rate limit. Waiting 60s, then ${i + 2}/${list.length}…`;
            await sleep(60000);
          } else {
            await sleep(400);
          }
          break;
        } catch (err) {
          tries += 1;
          if (/429|rate/i.test(String(err.message || "")) && tries < 3) {
            if (hint) hint.textContent = `Rate limit. Waiting 60s (${tries}/3)…`;
            await sleep(60000);
            continue;
          }
          parts.push({
            results: [{ shopName: shop.name, wa: { ok: false, error: String(err.message || err) }, mail: [] }],
          });
          break;
        }
      }
    }
    openWaEmailLog(mergeAlertResults(parts));
  };
  $("send-alert-all-shops")?.addEventListener("click", async () => {
    const kinds = selectedKinds();
    await postSendShops(
      kinds,
      shops || [],
      `Send ${kinds.length} alert type${kinds.length === 1 ? "" : "s"} to all ${(shops || []).length} shop${(shops || []).length === 1 ? "" : "s"}, one shop at a time? If you just saw HTTP 429, wait a minute first.`,
    );
  });
  let filter = "all";
  const applyFilter = () => {
    const q = String($("expiry-search")?.value || "").trim().toLowerCase();
    document.querySelectorAll("[data-expiry-row]").forEach((row) => {
      const kind = row.dataset.expiryKind || "";
      const matchFilter = filter === "all" || kind === filter;
      const matchSearch = !q || String(row.dataset.expirySearch || "").includes(q);
      row.hidden = !matchFilter || !matchSearch;
    });
    document.querySelectorAll("[data-expiry-filter]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.expiryFilter === filter);
    });
  };
  document.querySelectorAll("[data-expiry-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filter = btn.dataset.expiryFilter || "all";
      applyFilter();
    });
  });
  $("expiry-search")?.addEventListener("input", applyFilter);
  applyFilter();
  $("expiry-send-expired")?.addEventListener("click", async () => {
    const expired = (shops || []).filter(isExpiredBusiness);
    await postSendShops(
      ["renewal_expired"],
      expired,
      `Send expired-plan alerts to ${expired.length} expired shop${expired.length === 1 ? "" : "s"}, one shop at a time?`,
    );
  });
  $("expiry-send-all")?.addEventListener("click", async () => {
    const due = (shops || []).filter((b) => ymd(b?.subscription_expires_at));
    await postSendShops(
      ["renewal_before", "renewal_expired"],
      due,
      `Send renewal/expired alerts to ${due.length} shop${due.length === 1 ? "" : "s"} with an expiry date, one shop at a time?`,
    );
  });
  document.querySelectorAll("[data-send-alert-row]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const shop = (shops || []).find((b) => b.id === btn.dataset.sendAlertRow);
      const kinds = selectedKinds();
      if (!kinds.length) {
        if (hint) {
          hint.textContent = "Tick at least one alert type.";
          hint.className = "hint error";
        }
        return;
      }
      if (!confirm(`Send ${kinds.length} alert type${kinds.length === 1 ? "" : "s"} to ${shop?.name || "this shop"}?`)) return;
      btn.disabled = true;
      if (hint) {
        hint.className = "hint";
        hint.textContent = "Sending…";
      }
      try {
        const out = await api("/api/master/alerts/send", {
          method: "POST",
          body: JSON.stringify({
            kinds,
            business_id: btn.dataset.sendAlertRow,
            title: $("send-alert-title")?.value || "",
            body: $("send-alert-body")?.value || "",
          }),
        });
        openWaEmailLog(out);
      } catch (err) {
        if (hint) {
          hint.textContent = err.message;
          hint.className = "hint error";
        }
      } finally {
        btn.disabled = false;
      }
    });
  });
  if (panelFlash && hint) {
    hint.textContent = panelFlash;
    hint.className = "hint ok";
    panelFlash = "";
  }
}

function alertsFormHtml(alerts = {}) {
  const vars = alerts.sample_vars || {};
  const fill = (tpl) =>
    String(tpl || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => (vars[key] == null ? "" : String(vars[key])));
  const waOn = alerts.wa_enabled === "1";
  const smtpOn = alerts.smtp_enabled !== "0";
  const fromAddr = alerts.from || alerts.mail_from || alerts.smtp_user || "pos@atavtelecom.in";
  return `<form class="msg-settings" id="alert-form">
    <section class="settings item-composer msg-wa">
      <div class="item-composer-top">
        <p class="item-mode">Outgoing email (SMTP)</p>
        <p class="smtp-from-line" id="smtp-from-display">From <strong>${attr(fromAddr)}</strong>${alerts.smtp_stored ? " · saved on the platform" : ""}</p>
        <p class="item-composer-note">Hostinger mailbox. POS only sends mail. IMAP (imap.hostinger.com:993) is for receiving in a mail app. Save stores this connection in platform settings.</p>
        <label class="alert-switch">
          <input type="checkbox" name="smtp_enabled" ${smtpOn ? "checked" : ""} />
          <span class="alert-switch-ui" aria-hidden="true"></span>
          <span class="alert-switch-label">${smtpOn ? "Active" : "Inactive"}</span>
        </label>
      </div>
      <fieldset class="item-block">
        <legend>Mailbox</legend>
        <label>From / username <input name="smtp_user" value="${attr(alerts.smtp_user || "pos@atavtelecom.in")}" autocomplete="off" /></label>
        <label>Password <input name="smtp_pass" type="password" autocomplete="off" value="${attr(alerts.smtp_pass || "")}" /></label>
        <label>SMTP host <input name="smtp_host" value="${attr(alerts.smtp_host || "smtp.hostinger.com")}" autocomplete="off" /></label>
        <label>Port <input name="smtp_port" inputmode="numeric" value="${attr(alerts.smtp_port || "465")}" /></label>
        <label>From address <input name="mail_from" value="${attr(fromAddr)}" autocomplete="off" /></label>
        <label>From name <input name="mail_from_name" value="${attr(alerts.mail_from_name || "ATAV POS")}" autocomplete="off" /></label>
        <div class="backup-actions full">
          <button class="btn primary" type="button" id="smtp-save-connection">Save SMTP connection</button>
        </div>
        <p class="hint full" id="smtp-hint">${alerts.smtp_stored ? `Saved on the platform. From ${fromAddr}.` : "Save to store this mailbox on the platform."}</p>
      </fieldset>
    </section>
    <section class="settings item-composer msg-wa">
      <div class="item-composer-top">
        <p class="item-mode">WhatsApp connection</p>
        <p class="item-composer-note">CPASS sends shop messages and the owner login code. The API key stays on the platform and is never shown in full.</p>
        <label class="alert-switch">
          <input type="checkbox" name="wa_enabled" ${waOn ? "checked" : ""} />
          <span class="alert-switch-ui" aria-hidden="true"></span>
          <span class="alert-switch-label">${waOn ? "Active" : "Inactive"}</span>
        </label>
      </div>
      <fieldset class="item-block">
        <legend>API</legend>
        <label class="full">API URL <input name="wa_api_url" value="${attr(alerts.wa_api_url || "https://cpass.atavtelecom.in/app/send-whatsapp-message")}" placeholder="https://cpass.atavtelecom.in/app/send-whatsapp-message" autocomplete="off" /></label>
        <label>CPASS API key <input name="wa_api_key" type="password" autocomplete="off" value="${attr(alerts.wa_api_key || "")}" /></label>
        <label>Country code <input name="wa_country_code" value="${attr(alerts.wa_country_code || "91")}" maxlength="3" inputmode="numeric" /></label>
        <label class="alert-switch full">
          <input type="checkbox" name="owner_otp_enabled" ${alerts.owner_otp_enabled !== "0" ? "checked" : ""} />
          <span class="alert-switch-ui" aria-hidden="true"></span>
          <span class="alert-switch-label">Owner WhatsApp OTP login</span>
        </label>
        <label>New signup alert <input name="signup_wa_to" value="${attr(alerts.signup_wa_to || "+919112090347")}" inputmode="tel" autocomplete="off" placeholder="+919112090347" /></label>
        <label>Test mobile <input id="alert-test-number" inputmode="tel" placeholder="+91…" autocomplete="off" /></label>
        <div class="backup-actions full">
          <button class="btn primary" type="button" id="alert-send-test">Send test WhatsApp</button>
        </div>
        <p class="hint full" id="alert-test-hint">Sends a short test chat to this number, then opens the WA &amp; Email log.</p>
      </fieldset>
    </section>
    <div class="items-split msg-split">
      <aside class="items-library msg-nav">
        <div class="items-library-head">
          <h4>Auto-messages</h4>
          <p class="item-composer-note">Turn a message Active, then edit its template on the right.</p>
        </div>
        <div class="msg-nav-list" role="tablist" aria-label="Auto-messages">
          ${ALERT_DEFS.map((d, i) => {
            const on = alerts[d.flag] === "1";
            return `<button class="msg-nav-item${i === 0 ? " is-active" : ""}" type="button" role="tab" aria-selected="${i === 0}" data-msg-kind="${d.key}">
              <span class="msg-nav-copy">
                <strong>${d.title}</strong>
                <span>${d.channels}</span>
              </span>
              <span class="item-chip ${on ? "is-ok" : "is-bad"}" data-msg-flag="${d.key}">${on ? "Active" : "Off"}</span>
            </button>`;
          }).join("")}
        </div>
      </aside>
      <div class="msg-editors">
        ${ALERT_DEFS.map((d, i) => {
          const on = alerts[d.flag] === "1";
          const tpl = alerts[`tpl_${d.key}`] || (alerts.defaults && alerts.defaults[d.key]) || "";
          return `<article class="settings item-composer alert-card${on ? "" : " is-inactive"}" data-kind="${d.key}" ${i ? "hidden" : ""}>
            <div class="item-composer-top">
              <p class="item-mode">${d.title}</p>
              <p class="item-composer-note">${d.blurb}</p>
              <label class="alert-switch">
                <input type="checkbox" name="${d.flag}" ${on ? "checked" : ""} />
                <span class="alert-switch-ui" aria-hidden="true"></span>
                <span class="alert-switch-label">${on ? "Active" : "Inactive"}</span>
              </label>
            </div>
            ${
              d.key === "closing"
                ? `<fieldset class="item-block">
                    <legend>Schedule</legend>
                    <label>Closing hour (0 sends at 00:01)
                      <input name="alert_closing_hour" type="number" min="0" max="23" value="${attr(alerts.alert_closing_hour == null || alerts.alert_closing_hour === "" ? "22" : alerts.alert_closing_hour)}" />
                    </label>
                  </fieldset>`
                : ""
            }
            <fieldset class="item-block">
              <legend>Meta template</legend>
              <label class="full">Template name
                <input name="wa_tpl_${d.key}" value="${attr(alerts[`wa_tpl_${d.key}`] || d.metaName)}" placeholder="${attr(d.metaName)}" autocomplete="off" spellcheck="false" />
              </label>
              <p class="hint full">Approved CPASS name. The message variables below are sent as var_values[] in this order.</p>
              ${varOrderHtml(tpl)}
            </fieldset>
            <fieldset class="item-block">
              <legend>Template</legend>
              <label class="full">Message
                <textarea name="tpl_${d.key}" rows="8">${attr(tpl)}</textarea>
              </label>
              <div class="msg-chips full" data-chips-for="${d.key}">${placeholderChips(d.placeholders)}</div>
            </fieldset>
            <div class="msg-preview-block">
              <div class="msg-preview-head">
                <span>Live preview</span>
                <button class="btn" type="button" data-reset-tpl="${d.key}">Reset template</button>
              </div>
              <pre class="alert-preview">${attr(fill(tpl))}</pre>
            </div>
          </article>`;
        }).join("")}
      </div>
    </div>
    <div class="msg-savebar">
      <button class="btn primary" type="submit">Save message settings</button>
      <button class="btn" type="button" id="alert-send-expiry">Send expiry alerts now</button>
      <p class="hint" id="alert-hint"></p>
    </div>
  </form>`;
}

function bindAlertsForm(alerts) {
  const form = $("alert-form");
  if (!form) return;
  const vars = alerts.sample_vars || {};
  const fill = (tpl) =>
    String(tpl || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => (vars[key] == null ? "" : String(vars[key])));
  const showKind = (kind) => {
    form.querySelectorAll("[data-kind]").forEach((el) => {
      el.hidden = el.dataset.kind !== kind;
    });
    form.querySelectorAll("[data-msg-kind]").forEach((btn) => {
      const on = btn.dataset.msgKind === kind;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  };
  const paintSwitch = (input) => {
    const label = input.closest(".alert-switch")?.querySelector(".alert-switch-label");
    if (label) label.textContent = input.checked ? "Active" : "Inactive";
    const card = input.closest("[data-kind]");
    if (card && input.name?.startsWith("alert_")) {
      card.classList.toggle("is-inactive", !input.checked);
      const chip = form.querySelector(`[data-msg-flag="${card.dataset.kind}"]`);
      if (chip) {
        chip.textContent = input.checked ? "Active" : "Off";
        chip.classList.toggle("is-ok", input.checked);
        chip.classList.toggle("is-bad", !input.checked);
      }
    }
  };
  form.querySelectorAll(".alert-switch input[type=checkbox]").forEach((input) => {
    input.addEventListener("change", () => paintSwitch(input));
    paintSwitch(input);
  });
  form.querySelectorAll("[data-msg-kind]").forEach((btn) => {
    btn.addEventListener("click", () => showKind(btn.dataset.msgKind));
  });
  const paintPreview = (kind) => {
    const card = form.querySelector(`[data-kind="${kind}"]`);
    const ta = card?.querySelector(`textarea[name="tpl_${kind}"]`);
    const pre = card?.querySelector(".alert-preview");
    if (ta && pre) pre.textContent = fill(ta.value);
    const order = card?.querySelector("[data-var-order]");
    if (ta && order) order.outerHTML = varOrderHtml(ta.value);
  };
  form.querySelectorAll("textarea[name^='tpl_']").forEach((ta) => {
    const kind = ta.name.replace("tpl_", "");
    ta.addEventListener("input", () => paintPreview(kind));
  });
  form.querySelectorAll("[data-insert]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.closest("[data-kind]")?.dataset.kind;
      const ta = form.querySelector(`textarea[name="tpl_${kind}"]`);
      if (!ta) return;
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? ta.value.length;
      const token = btn.dataset.insert || "";
      ta.value = `${ta.value.slice(0, start)}${token}${ta.value.slice(end)}`;
      ta.focus();
      const pos = start + token.length;
      ta.setSelectionRange(pos, pos);
      paintPreview(kind);
    });
  });
  form.querySelectorAll("[data-reset-tpl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.resetTpl;
      const ta = form.querySelector(`textarea[name="tpl_${kind}"]`);
      if (ta) {
        ta.value = (alerts.defaults && alerts.defaults[kind]) || "";
        paintPreview(kind);
      }
    });
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const hint = $("alert-hint");
    const fd = Object.fromEntries(new FormData(form).entries());
    fd.wa_enabled = form.wa_enabled?.checked ? "1" : "0";
    fd.owner_otp_enabled = form.owner_otp_enabled?.checked ? "1" : "0";
    fd.smtp_enabled = form.smtp_enabled?.checked ? "1" : "0";
    fd.smtp_secure = String(fd.smtp_port || "465") === "465" ? "1" : "0";
    for (const d of ALERT_DEFS) fd[d.flag] = form[d.flag]?.checked ? "1" : "0";
    hint.className = "hint";
    hint.textContent = "Saving…";
    try {
      const saved = await api("/api/master/alerts", { method: "POST", body: JSON.stringify(fd) });
      const from = saved?.from || fd.mail_from || fd.smtp_user || "pos@atavtelecom.in";
      hint.textContent = `Saved on the platform. From ${from}. Active templates will auto-send.`;
      hint.className = "hint ok";
      const fromLine = $("smtp-from-display");
      if (fromLine) fromLine.innerHTML = `From <strong>${attr(from)}</strong> · saved on the platform`;
    } catch (err) {
      hint.textContent = err.message;
      hint.className = "hint error";
    }
  };
  $("smtp-save-connection")?.addEventListener("click", async () => {
    const hint = $("smtp-hint");
    const fd = Object.fromEntries(new FormData(form).entries());
    fd.smtp_enabled = form.smtp_enabled?.checked ? "1" : "0";
    fd.smtp_secure = String(fd.smtp_port || "465") === "465" ? "1" : "0";
    if (hint) {
      hint.className = "hint";
      hint.textContent = "Saving SMTP connection…";
    }
    try {
      const saved = await api("/api/master/alerts/smtp", { method: "POST", body: JSON.stringify(fd) });
      const from = saved?.from || fd.mail_from || fd.smtp_user || "pos@atavtelecom.in";
      if (hint) {
        hint.textContent = `Saved on the platform. From ${from}.`;
        hint.className = "hint ok";
      }
      const fromLine = $("smtp-from-display");
      if (fromLine) fromLine.innerHTML = `From <strong>${attr(from)}</strong> · saved on the platform`;
    } catch (err) {
      if (hint) {
        hint.textContent = err.message;
        hint.className = "hint error";
      }
    }
  });
  $("alert-send-expiry")?.addEventListener("click", async () => {
    const hint = $("alert-hint");
    if (!confirm("Send expiry alerts (WhatsApp + email) to all shops with a subscription expiry date?")) return;
    hint.className = "hint";
    hint.textContent = "Sending…";
    try {
      const out = await api("/api/master/alerts/send-expiry", { method: "POST", body: JSON.stringify({ scope: "all" }) });
      openWaEmailLog(out);
    } catch (err) {
      hint.textContent = err.message;
      hint.className = "hint error";
    }
  });
  const sendTest = $("alert-send-test");
  if (sendTest) sendTest.addEventListener("click", async () => {
    const hint = $("alert-test-hint") || $("alert-hint");
    const number = $("alert-test-number")?.value || "";
    if (hint) {
      hint.className = "hint";
      hint.textContent = "Sending test…";
    }
    try {
      const out = await api("/api/master/alerts/test", { method: "POST", body: JSON.stringify({ number }) });
      openWaEmailLog(out);
    } catch (err) {
      if (hint) {
        hint.textContent = err.message;
        hint.className = "hint error";
      }
    }
  });
}

async function renderMasterTickets(body) {
  const S = window.SupportPage;
  if (!S?.ticketListHtml) {
    body.innerHTML = `<p class="hint error">Support ticket UI is not loaded.</p>`;
    return;
  }
  let tickets = [];
  let detail = null;
  const statusQ = supportTicketStatus ? `?status=${encodeURIComponent(supportTicketStatus)}` : "";
  try {
    if (supportTicketId) {
      detail = await api(`/api/master/support-tickets/${encodeURIComponent(supportTicketId)}`);
    } else {
      const data = await api(`/api/master/support-tickets${statusQ}`);
      tickets = data.tickets || [];
    }
  } catch (err) {
    body.innerHTML = `<p class="hint error">${attr(err.message)}</p>`;
    return;
  }
  const filters = [
    ["", "All"],
    ["open", "Open"],
    ["pending", "Waiting on shop"],
    ["resolved", "Resolved"],
  ];
  const filterHtml = detail
    ? ""
    : `<div class="support-ticket-filters">${filters
        .map(
          ([key, label]) =>
            `<button type="button" class="btn${supportTicketStatus === key ? " primary" : ""}" data-ticket-filter="${attr(key)}">${label}</button>`,
        )
        .join("")}</div>`;
  const inner = detail
    ? S.ticketThreadHtml(detail.ticket, detail.replies, { audience: "master" })
    : `${filterHtml}<article class="support-panel"><h3>Inbox</h3><p class="support-panel-note">Newest first. Open a ticket to reply to the shop.</p>${S.ticketListHtml(tickets, { audience: "master" })}</article>`;
  const openCount = detail ? 0 : tickets.filter((row) => (row.status || "open") === "open").length;
  const stats = detail
    ? []
    : [
        { label: "Listed", value: String(tickets.length) },
        { label: "Open", value: String(openCount), warn: openCount > 0 },
      ];
  body.innerHTML = masterDesk(
    "People",
    "Support tickets",
    "Shops send these from Support in the business admin console. Reply here to reach the shop thread.",
    stats,
    `<div class="support-desk">${inner}</div>`,
  );
  body.querySelector("[data-ticket-back]")?.addEventListener("click", () => {
    supportTicketId = "";
    render();
  });
  body.querySelectorAll("[data-ticket-open]").forEach((btn) => {
    btn.addEventListener("click", () => {
      supportTicketId = btn.getAttribute("data-ticket-open") || "";
      render();
    });
  });
  body.querySelectorAll("[data-ticket-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      supportTicketStatus = btn.getAttribute("data-ticket-filter") || "";
      supportTicketId = "";
      render();
    });
  });
  body.querySelector("#master-ticket-reply")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const hint = document.getElementById("master-ticket-hint");
    const button = form.querySelector("button[type=submit]");
    const payload = Object.fromEntries(new FormData(form).entries());
    if (button) button.disabled = true;
    try {
      await api(`/api/master/support-tickets/${encodeURIComponent(supportTicketId)}/reply`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      form.reset();
      if (hint) {
        hint.textContent = "Reply sent.";
        hint.className = "hint ok";
      }
      render();
    } catch (err) {
      if (button) button.disabled = false;
      if (hint) {
        hint.textContent = err.message;
        hint.className = "hint error";
      }
    }
  });
}

function stopSupportChatPoll() {
  if (supportChatTimer) clearInterval(supportChatTimer);
  supportChatTimer = 0;
}

function startSupportChatPoll() {
  stopSupportChatPoll();
  supportChatTimer = setInterval(() => {
    if (tab !== "chat") {
      stopSupportChatPoll();
      return;
    }
    refreshMasterChat();
  }, 4000);
}

async function refreshMasterChat() {
  const S = window.SupportPage;
  if (!S?.chatLogHtml) return;
  try {
    if (supportChatId) {
      const log = document.getElementById("master-chat-log");
      if (!log) return;
      const data = await api(`/api/master/support-chat/${encodeURIComponent(supportChatId)}`);
      const messages = data.messages || [];
      const last = messages.length ? messages[messages.length - 1].id || "" : "";
      if (log.dataset.last === last) return;
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 64;
      log.innerHTML = S.chatLogHtml(messages);
      log.dataset.last = last;
      if (nearBottom) log.scrollTop = log.scrollHeight;
      return;
    }
    const list = document.getElementById("master-chat-inbox");
    if (!list) return;
    const data = await api("/api/master/support-chat");
    const chats = data.chats || [];
    const stamp = chats.map((row) => `${row.business_id}:${row.created_at}`).join("|");
    if (list.dataset.stamp === stamp) return;
    list.innerHTML = S.chatInboxHtml(chats);
    list.dataset.stamp = stamp;
    list.querySelectorAll("[data-chat-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        supportChatId = btn.getAttribute("data-chat-open") || "";
        render();
      });
    });
  } catch {
    /* keep the open thread */
  }
}

async function renderMasterChat(body) {
  const S = window.SupportPage;
  if (!S?.chatPanelHtml || !S?.chatInboxHtml) {
    body.innerHTML = `<p class="hint error">Live chat UI is not loaded.</p>`;
    return;
  }
  let chats = [];
  let detail = null;
  try {
    if (supportChatId) {
      detail = await api(`/api/master/support-chat/${encodeURIComponent(supportChatId)}`);
    } else {
      const data = await api("/api/master/support-chat");
      chats = data.chats || [];
    }
  } catch (err) {
    body.innerHTML = `<p class="hint error">${attr(err.message)}</p>`;
    return;
  }
  const waiting = chats.filter((row) => row.author_role !== "master").length;
  const inner = detail
    ? `<div class="support-thread-head"><button type="button" class="btn ghost" data-chat-back>All chats</button></div>${S.chatPanelHtml(detail.messages || [], { audience: "master", shopName: detail.shop?.name || "Shop" })}`
    : `<article class="support-panel"><h3>Shops</h3><p class="support-panel-note">Newest message first. Open a shop to reply in the live chat.</p><div id="master-chat-inbox">${S.chatInboxHtml(chats)}</div></article>`;
  body.innerHTML = masterDesk(
    "People",
    "Live chat",
    "Shops write from the chat box at the bottom of the business admin console. Replies show up there within a few seconds.",
    detail ? [] : [
      { label: "Chats", value: String(chats.length) },
      { label: "Waiting", value: String(waiting), warn: waiting > 0 },
    ],
    `<div class="support-desk">${inner}</div>`,
  );
  body.querySelector("[data-chat-back]")?.addEventListener("click", () => {
    supportChatId = "";
    render();
  });
  body.querySelectorAll("[data-chat-open]").forEach((btn) => {
    btn.addEventListener("click", () => {
      supportChatId = btn.getAttribute("data-chat-open") || "";
      render();
    });
  });
  body.querySelector("#master-chat-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const hint = document.getElementById("master-chat-hint");
    const button = form.querySelector("button[type=submit]");
    const payload = Object.fromEntries(new FormData(form).entries());
    if (button) button.disabled = true;
    try {
      const saved = await api(`/api/master/support-chat/${encodeURIComponent(supportChatId)}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      form.reset();
      const log = document.getElementById("master-chat-log");
      const messages = saved.messages || [];
      if (log) {
        log.innerHTML = S.chatLogHtml(messages);
        log.dataset.last = messages.length ? messages[messages.length - 1].id || "" : "";
        log.scrollTop = log.scrollHeight;
      }
      if (hint) {
        hint.textContent = "Sent.";
        hint.className = "hint ok";
      }
    } catch (err) {
      if (hint) {
        hint.textContent = err.message;
        hint.className = "hint error";
      }
    } finally {
      if (button) button.disabled = false;
    }
  });
  const log = document.getElementById("master-chat-log");
  if (log) log.scrollTop = log.scrollHeight;
  startSupportChatPoll();
}

const API_DOC_MODULES = [
  {
    module: "Overview",
    path: "/dashboard/overview",
    summary: "Platform totals for shops that are not deleted. Today's sales use the database calendar day and leave out void and cancelled bills.",
    fields: [
      ["businesses", "Shop count"],
      ["active", "Shops whose public status is active"],
      ["inactive", "Inactive shops"],
      ["expired", "Expired shops"],
      ["suspended", "Suspended shops"],
      ["trial", "Shops on the trial plan"],
      ["users", "Staff who are not deleted, on shops that are not deleted"],
      ["devices", "Registered POS devices. 0 if that table is missing"],
      ["today_sales", "Bill total for the current database day"],
      ["today_bills", "Bill count for that same day"],
      ["subscription_revenue", "Sum of the yearly plan fee for active shops. The column is named fee_monthly"],
    ],
  },
  {
    module: "Live Users",
    path: "/users/live",
    summary: "Staff sessions, newest activity first. Online means a session was seen inside the online window.",
    query: [
      ["q", "Search email, mobile, name, username, shop, or owner. Max 80 characters"],
      ["presence", "all, online, or offline. Default all"],
      ["category", "Business type or category. Max 80 characters"],
      ["plan", "Plan id. Max 64 characters"],
      ["sort", "activity or name. Default activity"],
      ["page", "Page number, starting at 1"],
      ["pageSize", "1 to 50. Default 20"],
    ],
    fields: [
      ["counts.registered", "All staff rows"],
      ["counts.activeAccounts", "Staff with status active"],
      ["counts.online", "Distinct staff with an online session"],
      ["counts.offline", "Registered minus online"],
      ["counts.activeToday", "Distinct staff seen today"],
      ["counts.newToday", "Staff created today"],
      ["counts.sessions", "Online session rows"],
      ["counts.activeBusinesses", "Shops with public status active"],
      ["counts.onlineWindowSeconds", "How long a session stays online"],
      ["page, pageSize, total, pages", "Paging for rows"],
      ["filters.categories", "Business types and categories that exist"],
      ["filters.plans", "Plan id and name"],
      ["rows[].name, email, mobile, role", "The staff member"],
      ["rows[].businessName, ownerName, category", "Their shop"],
      ["rows[].online", "True when the latest session is inside the window"],
      ["rows[].lastLogin, lastActivity", "Session created time and last seen time"],
      ["rows[].device, browser", "Parsed from the session user agent"],
      ["rows[].plan, accountStatus, businessStatus", "Plan, staff status, and shop status"],
      ["rows[].sessionId", "Present only while the user is online"],
    ],
  },
  {
    module: "Traffic Map",
    path: "/analytics/traffic-map",
    summary: "Website page views from the last 14 days, grouped by visitor IP. Private networks stay off the map. At most 800 events are read.",
    fields: [
      ["windowDays", "14"],
      ["traffic", "website"],
      ["totals.ips, views, sessions, online, countries, mapped", "Counts across the places"],
      ["places[].ip, views, sessions, online, lastSeen, local", "One visitor address"],
      ["places[].businesses", "Up to four page paths seen from that address"],
      ["places[].lat, lon, country, countryCode, region, city", "Added when a location was found"],
      ["countries[].country, sessions, views, ips, online", "The same visits rolled up by country"],
    ],
  },
  {
    module: "Business Map",
    path: "/businesses/map",
    summary: "One row per active business admin or resort owner. Online means a heartbeat in the last 90 seconds. Recent means activity in the last 30 minutes.",
    fields: [
      ["pollSeconds", "30"],
      ["summary.total, online, recent, offline, activeToday, plotted", "Counts across the shops"],
      ["businesses[].businessId, businessName, ownerName, category", "The shop"],
      ["businesses[].status", "online, recent, or offline"],
      ["businesses[].ip, loginAt, heartbeatAt, logoutAt", "Latest presence"],
      ["businesses[].country, region, city, lat, lon", "Location. A device fix is kept ahead of an IP estimate"],
      ["businesses[].shopCity, shopState, locationSource, deviceLabel", "Shop address and how the point was found"],
    ],
  },
  {
    module: "Offline Sync",
    path: "/sync/status",
    summary: "Bills, payments, and stock still sitting on each shop's devices. Shops with more waiting and conflicts are listed first.",
    fields: [
      ["businesses[].id, name", "Every shop, including shops that have not reported"],
      ["businesses[].devices", "Devices that have reported for that shop"],
      ["businesses[].pending", "Items still on those devices"],
      ["businesses[].conflicts", "Items that need a person"],
      ["businesses[].lastError, reportedAt", "The first device error, and the latest report time"],
    ],
  },
  {
    module: "Business",
    path: "/businesses",
    summary: "Up to 500 shops that are not deleted, ordered by name.",
    fields: [
      ["businesses[].id, name, owner_name, mobile, email", "Shop identity"],
      ["businesses[].city, state, business_type, category", "Place and trade"],
      ["businesses[].status", "active, inactive, expired, or suspended"],
      ["businesses[].plan_id, plan_name, fee_monthly", "Plan. fee_monthly is the yearly fee"],
      ["businesses[].subscription_expires_at, created_at", "Expiry date YYYY-MM-DD, and when the shop was created"],
    ],
  },
  {
    module: "Users",
    path: "/users",
    summary: "Up to 500 staff who are not deleted, on shops that are not deleted, ordered by email.",
    fields: [
      ["users[].id, email, username, mobile", "Login identity"],
      ["users[].first_name, last_name, role, status", "Name, role, and account status"],
      ["users[].business_id, business_name", "The shop they belong to"],
    ],
  },
  {
    module: "Subscription",
    path: "/subscriptions",
    summary: "The same shops as Business, reduced to the plan fields.",
    fields: [
      ["subscriptions[].business_id, business_name, status", "The shop and its public status"],
      ["subscriptions[].plan_id, plan_name, fee_monthly, expires_at", "Plan, yearly fee, and expiry date"],
    ],
  },
  {
    module: "Plans",
    path: "/plans",
    summary: "Every subscription plan, cheapest yearly fee first.",
    fields: [
      ["plans[].id, code, name, active", "Plan identity. active is true when it can be assigned"],
      ["plans[].fee_monthly", "Yearly fee, stored in this column"],
      ["plans[].max_branches, max_users, max_devices, max_products, max_invoices", "Plan limits"],
    ],
  },
  {
    module: "Payments",
    path: "/payments",
    summary: "The last 200 subscription changes recorded by Master Admin. Shop bill receipts stay on each business.",
    fields: [
      ["payments[].id, created_at, actor_email", "Who recorded the change, and when"],
      ["payments[].business_id, business_name", "The shop"],
      ["payments[].action, status, note", "What changed"],
      ["payments[].plan_id, plan_name, fee_monthly, expires_at", "The plan on that event"],
    ],
  },
  {
    module: "Revenue",
    path: "/analytics/revenue",
    summary: "Shop sales for the last 30 database days, plus the current yearly subscription total. Void and cancelled bills are left out.",
    fields: [
      ["range_days", "30"],
      ["sales, bills", "Sum of bill totals, and the bill count"],
      ["subscription_revenue", "Same figure as Overview"],
      ["days[].day, bills, sales", "One database day, YYYY-MM-DD"],
    ],
  },
  {
    module: "Offers",
    path: "/offers",
    summary: "The last 200 promo offers, newest update first.",
    fields: [
      ["counts", "How many offers are in each status"],
      ["offers[].id, business_id, business_name, name", "The offer and its shop"],
      ["offers[].offer_type, status, discount_type, discount_value", "Kind, status, and discount"],
      ["offers[].start_date, end_date, used_count", "Dates are YYYY-MM-DD"],
    ],
  },
  {
    module: "Profit",
    path: "/analytics/profit",
    summary: "Sales, cost, and profit from bill lines over the last 30 database days. Cancelled lines and void bills are left out.",
    fields: [
      ["range_days", "30"],
      ["sales, cost, profit", "Line amount, cost, and profit. cost and profit are null when line cost is not stored"],
    ],
  },
  {
    module: "Reports",
    path: "/reports",
    summary: "The 50 shops with the highest sales over the last 30 database days, plus the older report paths still used by the till.",
    fields: [
      ["range_days", "30"],
      ["businesses[].business_id, business_name, bills, sales", "One shop in the range"],
      ["catalog[].id, title, path", "sales, item sales, item purchases, item oversells, offer profit, and DSA sales. Those paths are outside /api/v1"],
    ],
  },
  {
    module: "Monitoring",
    path: "/system/health",
    summary: "Database reachability and this Node process. Host credentials are not included.",
    fields: [
      ["ok, database, dbMs", "True and connected when SELECT 1 succeeded, plus the query time"],
      ["uptimeSeconds, memoryRss", "How long this process has been up, and its resident memory in bytes"],
      ["load1, load5, load15, loadAvg", "1, 5, and 15 minute load. loadAvg repeats load1"],
    ],
  },
  {
    module: "Activity Logs",
    path: "/logs/activity",
    summary: "The last 200 audit rows, newest first.",
    fields: [
      ["logs[].id, created_at, actor_name", "The row, when it was written, and who did it"],
      ["logs[].module, action, target_name", "What changed"],
      ["logs[].business_id, business_name", "The shop. Platform rows have no business name"],
    ],
  },
];

const API_DOC_ROUTES = API_DOC_MODULES.map((item) => [item.module, item.path]);

function apiDocCatalog(payload) {
  const data = payload?.data && Array.isArray(payload.data.routes) ? payload.data : payload;
  if (data && Array.isArray(data.routes) && data.routes.length) return data;
  const origin = typeof location !== "undefined" && location.origin ? location.origin : "https://pos.atavtelecom.in";
  return {
    public_base: `${origin}/api/v1`,
    auth: "Master admin session (pos_master cookie)",
    routes: API_DOC_ROUTES.map(([module, path]) => ({
      module,
      method: "GET",
      path,
      url: `${origin}/api/v1${path}`,
    })),
  };
}

function apiDocTable(headers, rows) {
  const head = headers.map((name) => `<th>${attr(name)}</th>`).join("");
  const body = rows
    .map((row) => `<tr>${row.map((cell, index) => `<td${index === 0 ? ' class="api-doc-url"' : ""}>${attr(cell)}</td>`).join("")}</tr>`)
    .join("");
  return `<div class="table-wrap"><table class="master-data data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function apiDocPage(base) {
  const modules = API_DOC_MODULES.map((item) => {
    const url = `${base}${item.path}`;
    const id = `api-doc-${item.path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`;
    const query = item.query
      ? `<h4>Query</h4>${apiDocTable(["Name", "Meaning"], item.query)}`
      : "";
    return `<details class="api-doc-module" id="${attr(id)}"${item.path === "/dashboard/overview" ? " open" : ""}>
      <summary><span>${attr(item.module)}</span><code>GET ${attr(item.path)}</code></summary>
      <div class="api-doc-body">
        <p>${attr(item.summary)}</p>
        <div class="api-doc-bar">
          <code class="api-doc-base">${attr(url)}</code>
          <button type="button" class="btn" data-copy-api="${attr(url)}">Copy</button>
        </div>
        ${query}
        <h4>data</h4>
        ${apiDocTable(["Field", "Meaning"], item.fields)}
      </div>
    </details>`;
  }).join("");
  return `<section class="api-doc-block">
      <h3>Sign in</h3>
      <p>Sign in on this desk first. The browser keeps a <code>pos_master</code> cookie. Every call below is GET and read-only. Send <code>Accept: application/json</code>.</p>
      <p>To sign in from another program, POST <code>/api/auth/master-login</code> with <code>email</code>, <code>password</code>, and optional <code>remember</code>, then keep the cookie.</p>
    </section>
    <section class="api-doc-block">
      <h3>Response envelope</h3>
      <p>A successful call is HTTP 200. The module payload is inside <code>data</code>. <code>generated_at</code> is UTC.</p>
      ${apiDocTable(
        ["Field", "Example", "Meaning"],
        [
          ["ok", "true", "The call succeeded"],
          ["version", "v1", "This document"],
          ["base", "/api/v1", "Path prefix"],
          ["module", "Overview", "Index when the path is /api/v1"],
          ["path", "/dashboard/overview", "Path after /api/v1"],
          ["generated_at", "2026-11-29T08:00:00.000Z", "When this response was built"],
          ["data", "{ ... }", "The fields in each module below"],
        ],
      )}
    </section>
    <section class="api-doc-block">
      <h3>Errors</h3>
      ${apiDocTable(
        ["Status", "When"],
        [
          ["401", "No pos_master session. The message is Master admin sign in required"],
          ["405", "Any method other than GET. The message is This API is read-only"],
          ["404", "The path is not in this document"],
          ["500", "The query failed. The message is the server error"],
        ],
      )}
    </section>
    <h3>Fields</h3>
    ${modules}`;
}

function bindApiDocCopy(root) {
  root.querySelectorAll("[data-copy-api]").forEach((button) => {
    button.addEventListener("click", async () => {
      const text = button.getAttribute("data-copy-api") || "";
      const previous = button.textContent;
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = "Copied";
      } catch {
        button.textContent = "Copy blocked";
      }
      setTimeout(() => {
        button.textContent = previous;
      }, 1200);
    });
  });
}

async function render() {
  stopLivePoll();
  stopSupportChatPoll();
  stopBizPoll();
  stopSyncPoll();
  const titles = {
    dash: "Overview",
    live: "Live active users",
    ipmap: "Website traffic map",
    bizmap: "Business admin map",
    sync: "Offline sync",
    profile: "My profile",
    biz: "Business management",
    fees: "Plan fees",
    health: "System monitoring",
    "api-doc": "API document",
    managers: "Account managers",
    users: "User management",
    staff: "Staff master",
    plans: "Subscription plans",
    "dsa-sales": "Revenue analytics",
    "offer-profit": "Offer and profit",
    branches: "Branches",
    devices: "POS devices",
    audit: "Activity logs",
    customers: "Customer duplicates",
    expiry: "Send alerts",
    "alert-log": "WhatsApp & Email log",
    backup: backupPane === "settings" ? "Settings" : "Backup",
    analytics: "Google Analytics",
    seo: "SEO Management",
    website: WEBSITE_TITLES[websitePane] || "Website Management",
    notes: "Messages",
    automation: "Automation",
    languages: "Languages",
    alerts: "Settings",
    support: "Support helpline",
    tickets: "Support tickets",
    chat: "Live chat",
    advance: "Advanced",
  };
  syncMasterNav();
  const familyNames = {
    main: "Overview",
    alerts: "Notifications",
    people: "People",
    advance: "Advanced",
    analytics: "Reports",
    seo: "SEO",
    website: "Website",
  };
  let family = "Overview";
  for (const [name, tabs] of Object.entries(NAV_FAMILIES)) {
    if (tabs.includes(tab)) {
      family = familyNames[name] || name;
      break;
    }
  }
  const rangeNames = { today: "Today", yesterday: "Yesterday", 7: "7 days", 30: "30 days", month: "This month", prev: "Last month" };
  $("panel-title").textContent = titles[tab] || "Overview";
  if ($("master-top-title")) $("master-top-title").textContent = titles[tab] || "Overview";
  if ($("master-top-hint")) $("master-top-hint").textContent = currentPageHint();
  if ($("master-crumb")) $("master-crumb").textContent = `ATAV POS / ${family}`;
  const rangeChip = $("master-range-chip");
  if (rangeChip) {
    rangeChip.hidden = tab !== "dash";
    rangeChip.textContent = rangeNames[dashRange] || "30 days";
  }
  $("panel")?.classList.toggle("has-desk", true);
  const body = $("panel-body");
  body.innerHTML = "<p class='hint'>Loading…</p>";
  try {
    if (tab === "dash") {
      const [d, insight, health, audit, live] = await Promise.all([
        api("/api/master/dashboard"),
        api(`/api/master/insights?range=${encodeURIComponent(dashRange)}`).catch(() => null),
        api("/api/master/health").catch(() => null),
        api("/api/master/audit").catch(() => []),
        api("/api/master/live-users?page=1&pageSize=8&sort=activity&presence=all").catch(() => null),
      ]);
      paintSystemStatus(health);
      const t = d.totals;
      const k = insight?.kpis || {};
      if (insight?.notices) {
        masterNotices = insight.notices;
        paintMasterNotices();
      }
      const ranges = [
        ["today", "Today"],
        ["yesterday", "Yesterday"],
        ["7", "7 days"],
        ["30", "30 days"],
        ["month", "This month"],
        ["prev", "Last month"],
      ];
      const subs = insight?.subscriptions || {};
      const auditRows = (Array.isArray(audit) ? audit : []).slice(0, 6);
      body.innerHTML = masterDesk(
        "Overview",
        "Dashboard",
        insight?.feeNote || "Shops, subscriptions, and a shortcut into any POS.",
        [
          { label: "Shops", value: k.businesses?.value ?? t.businesses },
          { label: "Online", value: k.online?.value ?? 0 },
          { label: "Today's sales", value: money(k.todaySales?.value ?? t.todaySales) },
          { label: "Fees / year", value: money(k.arr?.value ?? t.subscriptionRevenue) },
        ],
        `<div class="master-range" role="group" aria-label="Date range">${ranges
          .map(([key, label]) => `<button type="button" class="btn${dashRange === key ? " primary" : ""}" data-dash-range="${attr(key)}">${attr(label)}</button>`)
          .join("")}</div>
        <div class="master-kpi-grid">
          ${kpiButton("Businesses", k.businesses?.value ?? t.businesses, null, "biz", { icon: "shop" })}
          ${kpiButton("New businesses", k.newBusinesses?.value ?? 0, k.newBusinesses, "biz", { icon: "shop" })}
          ${kpiButton("Registered users", k.users?.value ?? t.users, null, "live", { icon: "users" })}
          ${kpiButton("New users", k.newUsers?.value ?? 0, k.newUsers, "live", { icon: "users" })}
          ${kpiButton("Online now", k.online?.value ?? 0, null, "live", { icon: "pulse" })}
          ${kpiButton("Active today", k.activeToday?.value ?? 0, null, "live", { icon: "pulse" })}
          ${kpiButton("Live sessions", k.sessions?.value ?? 0, null, "live", { icon: "pulse" })}
          ${kpiButton("Active plans", k.activeSubscriptions?.value ?? t.active, null, "plans", { icon: "plan" })}
          ${kpiButton("Expired plans", k.expiredSubscriptions?.value ?? t.expired, null, "biz", { icon: "plan" })}
          ${kpiButton("Trial plans", k.trial?.value ?? t.trial, null, "plans", { icon: "plan" })}
          ${kpiButton("Yearly fees", money(k.arr?.value ?? t.subscriptionRevenue), null, "plans", { icon: "bill" })}
          ${kpiButton("Fee / month", money(k.mrr?.value ?? 0), null, "plans", { icon: "bill" })}
          ${kpiButton("Today's sales", money(k.todaySales?.value ?? t.todaySales), k.todaySales, "dsa-sales", { icon: "sales" })}
          ${kpiButton("Range sales", money(k.rangeSales?.value ?? 0), k.rangeSales, "dsa-sales", { icon: "sales", series: insight?.series, key: "sales" })}
          ${kpiButton("This month", money(k.monthSales?.value ?? 0), k.monthSales, "dsa-sales", { icon: "sales" })}
          ${kpiButton("Invoices", k.invoices?.value ?? t.transactions, k.invoices, "dsa-sales", { icon: "bill", series: insight?.series, key: "bills" })}
          ${kpiButton("Application load", applicationLoadText(health), null, "health", { icon: "pulse" })}
          ${kpiButton("Website traffic", "Map", null, "ipmap", { icon: "pulse" })}
          ${kpiButton("Business map", "Live", null, "bizmap", { icon: "pulse" })}
        </div>
        <div class="master-insight-grid">
          <section class="master-panel ma-span-2">
            <div class="ma-section-head"><h3>${attr(insight?.range?.label || "Sales")}</h3></div>
            ${revenueChart(insight?.series || [])}
          </section>
          <section class="master-panel">
            <h3>Business types</h3>
            ${categoryDonut(insight?.categories || [])}
          </section>
          <section class="master-panel">
            <h3>Subscription mix</h3>
            ${subscriptionMix(subs)}
            <h3>Renewals in 14 days</h3>
            ${(insight?.renewals || []).length ? `<ul class="master-renewals">${insight.renewals.map((row) => `<li><strong>${attr(row.name)}</strong><span>${attr(row.expires)}</span></li>`).join("")}</ul>` : `<p class="hint">No plan expires in the next 14 days.</p>`}
            <p class="hint">${attr(insight?.failedPaymentsNote || "")}</p>
          </section>
          <section class="master-panel">
            <div class="ma-section-head"><h3>System health</h3><button class="btn" type="button" data-open-tab="health">View details</button></div>
            ${healthLines(health)}
          </section>
          <section class="master-panel">
            <div class="ma-section-head"><h3>Recent activity</h3><button class="btn" type="button" data-open-tab="audit">View all</button></div>
            ${auditRows.length ? `<ul class="master-renewals">${auditRows.map((row) => `<li><strong>${attr(row.action || "Action")}</strong><span>${attr(row.actor_name || "")} · ${attr(String(row.created_at || "").replace("T", " ").slice(0, 16))}</span></li>`).join("")}</ul>` : `<p class="hint">No audit rows yet.</p>`}
          </section>
        </div>
        <section class="master-panel">
          <div class="ma-section-head">
            <div><h3>Live users</h3><p class="hint">${Number(live?.counts?.online ?? k.online?.value ?? 0)} online after a click or keypress in the last 5 minutes</p></div>
            <button class="btn" type="button" data-open-tab="live">View all</button>
          </div>
          ${livePreviewTable(live)}
        </section>`,
      );
      body.querySelectorAll("[data-dash-range]").forEach((btn) => {
        btn.onclick = () => {
          dashRange = btn.dataset.dashRange || "30";
          render();
        };
      });
      body.querySelectorAll("[data-open-tab]").forEach((btn) => {
        btn.onclick = () => {
          const next = btn.dataset.openTab;
          if (next) setMasterTab(next);
        };
      });
    } else if (tab === "live") {
      const whenText = (value) => (value ? String(value).replace("T", " ").slice(0, 16) : "—");
      const loadLive = () => {
        const params = new URLSearchParams();
        if (liveState.q) params.set("q", liveState.q);
        if (liveState.presence !== "all") params.set("presence", liveState.presence);
        if (liveState.category) params.set("category", liveState.category);
        if (liveState.plan) params.set("plan", liveState.plan);
        params.set("sort", liveState.sort);
        params.set("page", String(liveState.page));
        params.set("pageSize", "20");
        return api(`/api/master/live-users?${params.toString()}`);
      };
      const data = await loadLive();
      const counts = data.counts || {};
      const paintRows = (payload) => {
        const rows = payload.rows || [];
        $("live-list").innerHTML = rows.length
          ? `<div class="table-wrap"><table class="master-live-table"><thead><tr>
              <th>User</th><th>Business</th><th>Owner</th><th>Mobile</th><th>Email</th><th>Category</th>
              <th>Status</th><th>Last login</th><th>Last activity</th><th>Device</th><th>Plan</th><th></th>
            </tr></thead><tbody>${rows
              .map(
                (row) => `<tr>
              <td><strong>${attr(row.name)}</strong><span>${attr(row.role || "")}</span></td>
              <td>${attr(row.businessName)}</td>
              <td>${attr(row.ownerName)}</td>
              <td>${attr(row.mobile || "—")}</td>
              <td>${attr(row.email || "—")}</td>
              <td>${attr(row.category)}</td>
              <td><span class="master-presence${row.online ? " is-on" : ""}">${row.online ? "Online" : "Offline"}</span><span>${attr(row.accountStatus)}</span></td>
              <td>${attr(whenText(row.lastLogin))}</td>
              <td>${attr(whenText(row.lastActivity))}</td>
              <td>${attr(row.device)} · ${attr(row.browser)}</td>
              <td>${attr(row.plan)}<span>${attr(row.businessStatus || "")}</span></td>
              <td>
                <button class="btn" type="button" data-live-user="${attr(row.id)}">History</button>
                ${row.sessionId ? `<button class="btn" type="button" data-end-session="${attr(row.sessionId)}">End session</button>` : ""}
              </td>
            </tr>`,
              )
              .join("")}</tbody></table></div>`
          : `<div class="item-empty-card"><strong>No users match</strong><p>Try another name, mobile, or filter.</p></div>`;
        $("live-page").textContent = `Page ${payload.page} of ${payload.pages} · ${payload.total} users`;
        $("live-prev").disabled = payload.page <= 1;
        $("live-next").disabled = payload.page >= payload.pages;
      };
      body.innerHTML = masterDesk(
        "People",
        "Live active users",
        "Online means a click or keypress in the last 5 minutes. An open tab with no activity stays offline.",
        [
          { label: "Registered", value: counts.registered || 0 },
          { label: "Active accounts", value: counts.activeAccounts || 0 },
          { label: "Online", value: counts.online || 0 },
          { label: "Offline", value: counts.offline || 0 },
          { label: "Active today", value: counts.activeToday || 0 },
          { label: "New today", value: counts.newToday || 0 },
          { label: "Sessions", value: counts.sessions || 0 },
          { label: "Active shops", value: counts.activeBusinesses || 0 },
        ],
        `<div class="master-live-filters">
          <label>Search <input id="live-q" type="search" value="${attr(liveState.q)}" placeholder="Business, mobile, or email" /></label>
          <label>Presence <select id="live-presence">
            <option value="all">All</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </select></label>
          <label>Category <select id="live-category"><option value="">All categories</option>${(data.filters?.categories || []).map((name) => `<option value="${attr(name)}">${attr(name)}</option>`).join("")}</select></label>
          <label>Plan <select id="live-plan"><option value="">All plans</option>${(data.filters?.plans || []).map((plan) => `<option value="${attr(plan.id)}">${attr(plan.name)}</option>`).join("")}</select></label>
          <label>Sort <select id="live-sort"><option value="activity">Last activity</option><option value="name">Business name</option></select></label>
        </div>
        <div id="live-list"></div>
        <div class="master-live-pager">
          <button class="btn" type="button" id="live-prev">Previous</button>
          <p class="hint" id="live-page"></p>
          <button class="btn" type="button" id="live-next">Next</button>
        </div>
        <div id="live-detail"></div>`,
      );
      $("live-presence").value = liveState.presence;
      $("live-category").value = liveState.category;
      $("live-plan").value = liveState.plan;
      $("live-sort").value = liveState.sort;
      paintRows(data);
      let liveGen = 0;
      let liveWait = 0;
      const reload = async () => {
        const gen = ++liveGen;
        const next = await loadLive();
        if (gen !== liveGen) return;
        paintRows(next);
      };
      const queue = () => {
        liveState.page = 1;
        reload().catch((err) => {
          $("live-page").textContent = err.message;
        });
      };
      $("live-q").addEventListener("input", () => {
        liveState.q = $("live-q").value.trim();
        clearTimeout(liveWait);
        liveWait = setTimeout(queue, 250);
      });
      ["live-presence", "live-category", "live-plan", "live-sort"].forEach((id) => {
        $(id).onchange = () => {
          liveState.presence = $("live-presence").value;
          liveState.category = $("live-category").value;
          liveState.plan = $("live-plan").value;
          liveState.sort = $("live-sort").value;
          queue();
        };
      });
      $("live-prev").onclick = () => {
        liveState.page = Math.max(1, liveState.page - 1);
        reload();
      };
      $("live-next").onclick = () => {
        liveState.page += 1;
        reload();
      };
      $("live-list").addEventListener("click", async (event) => {
        const history = event.target.closest("[data-live-user]");
        const end = event.target.closest("[data-end-session]");
        if (history) {
          const detail = await api(`/api/master/live-users/${encodeURIComponent(history.dataset.liveUser)}`);
          $("live-detail").innerHTML = `<section class="master-panel">
            <h3>${attr(detail.user?.name || "Sessions")} · ${attr(detail.user?.businessName || "")}</h3>
            ${(detail.sessions || []).length ? `<ul class="master-renewals">${detail.sessions.map((row) => `<li><strong>${row.online ? "Online" : "Closed"} · ${attr(row.device)} · ${attr(row.browser)}</strong><span>${attr(whenText(row.started))} → ${attr(whenText(row.lastActivity))}${row.ip ? ` · ${attr(row.ip)}` : ""}</span></li>`).join("")}</ul>` : `<p class="hint">No sessions stored.</p>`}
          </section>`;
        }
        if (!end) return;
        if (!window.confirm("End this login? The person will need to sign in again.")) return;
        end.disabled = true;
        try {
          await api(`/api/master/sessions/${encodeURIComponent(end.dataset.endSession)}/revoke`, { method: "POST" });
          panelFlash = "Session ended.";
          render();
        } catch (err) {
          end.disabled = false;
          $("live-page").textContent = err.message;
        }
      });
      stopLivePoll();
      liveTimer = setInterval(() => {
        if (tab !== "live" || document.hidden) return;
        reload().catch(() => {});
      }, 20000);
    } else if (tab === "fees") {
      const rows = await api("/api/master/businesses");
      const list = Array.isArray(rows) ? rows : [];
      const activeFee = list.reduce((sum, row) => {
        const status = String(row.computed_status || row.status || "").toLowerCase();
        return status === "active" ? sum + (Number(row.fee_monthly) || 0) : sum;
      }, 0);
      const paintFees = (q) => {
        const query = String(q || "").trim().toLowerCase();
        const shown = list.filter((row) => {
          const hay = `${row.name || ""} ${row.plan_name || ""} ${row.plan_id || ""} ${row.computed_status || row.status || ""}`.toLowerCase();
          return !query || hay.includes(query);
        });
        $("fees-body").innerHTML = shown.length
          ? shown
              .map(
                (row) => `<tr>
              <td><strong>${attr(row.name)}</strong></td>
              <td>${attr(row.plan_name || row.plan_id || "—")}</td>
              <td>${money(row.fee_monthly)}</td>
              <td>${statusChip(row.computed_status || row.status)}</td>
              <td>${attr(row.subscription_expires_at ? String(row.subscription_expires_at).slice(0, 10) : "—")}</td>
            </tr>`,
              )
              .join("")
          : `<tr><td colspan="5">No shops match.</td></tr>`;
        $("fees-count").textContent = `${shown.length} of ${list.length} shops`;
      };
      body.innerHTML = masterDesk(
        "Billing",
        "Plan fees",
        "Yearly plan fee stored on each shop. Card payments and gateway failures are not stored.",
        [
          { label: "Shops", value: list.length },
          { label: "Active yearly fees", value: money(activeFee) },
        ],
        `<div class="master-live-filters">
          <label>Search <input id="fees-q" type="search" placeholder="Shop, plan, or status" /></label>
          <p class="hint" id="fees-count"></p>
        </div>
        <div class="table-wrap"><table class="master-data data"><thead><tr>
          <th>Business</th><th>Plan</th><th>Yearly fee</th><th>Status</th><th>Expires</th>
        </tr></thead><tbody id="fees-body"></tbody></table></div>`,
      );
      paintFees("");
      $("fees-q")?.addEventListener("input", () => paintFees($("fees-q").value));
    } else if (tab === "ipmap") {
      const data = await api("/api/master/ip-map");
      const geo = globalThis.POSIpMap;
      body.innerHTML = masterDesk(
        "Website",
        "Global IP geolocation",
        data?.note || "Website visitors on a live world map. Locations are approximate.",
        [],
        geo ? geo.render(data) : `<p class="hint">The map could not be drawn.</p>`,
      );
      geo?.bind(body, data, () => render());
    } else if (tab === "bizmap") {
      const data = await api("/api/master/biz-traffic");
      if (tab !== "bizmap") return;
      const map = globalThis.POSBizTraffic;
      body.innerHTML = masterDesk(
        "Businesses",
        "Live business admin map",
        "Green is online, orange was active in the last 30 minutes, and grey is offline.",
        [],
        map ? map.render(data) : `<p class="hint">The map could not be drawn.</p>`,
      );
      bizMapView = map?.bind(body, data) || null;
      bizTimer = setInterval(() => {
        if (tab !== "bizmap" || document.hidden) return;
        api("/api/master/biz-traffic").then((next) => bizMapView?.update(next)).catch(() => {});
      }, 30000);
    } else if (tab === "sync") {
      const cell = (value) => attr(value).replaceAll(">", "&gt;");
      const paintSync = (data) => {
        if (tab !== "sync") return;
        const rows = Array.isArray(data?.businesses) ? data.businesses : [];
        const pending = rows.reduce((sum, row) => sum + (Number(row.pending) || 0), 0);
        const conflicts = rows.reduce((sum, row) => sum + (Number(row.conflicts) || 0), 0);
        const bodyRows = rows.map((row) => {
          const when = row.reportedAt ? cell(String(row.reportedAt).replace("T", " ").slice(0, 16)) : "Not reported";
          const trouble = row.lastError ? ` title="${attr(row.lastError)}"` : "";
          return `<tr>
            <td>${cell(row.name)}</td>
            <td>${Number(row.devices) || 0}</td>
            <td>${Number(row.pending) || 0}</td>
            <td${trouble}>${Number(row.conflicts) || 0}</td>
            <td>${when}</td>
          </tr>`;
        }).join("");
        body.innerHTML = masterDesk(
          "Businesses",
          "Offline sync",
          data?.note || "Bills, payments, and stock stay on the device until the cloud accepts them.",
          [
            { label: "Waiting", value: pending },
            { label: "Conflicts", value: conflicts },
          ],
          `<div class="table-wrap"><table class="master-data data"><thead><tr>
            <th>Business</th><th>Devices</th><th>Waiting</th><th>Conflicts</th><th>Last report</th>
          </tr></thead><tbody>${bodyRows || `<tr><td colspan="5">No shops yet.</td></tr>`}</tbody></table></div>`,
        );
      };
      paintSync(await api("/api/master/sync-status"));
      syncTimer = setInterval(() => {
        if (tab !== "sync" || document.hidden) return;
        api("/api/master/sync-status").then(paintSync).catch(() => {});
      }, 30000);
    } else if (tab === "api-doc") {
      let payload = null;
      try {
        payload = await api("/api/v1");
      } catch {
        payload = null;
      }
      if (tab !== "api-doc") return;
      const catalog = apiDocCatalog(payload);
      const base = catalog.public_base || `${location.origin}/api/v1`;
      const rows = catalog.routes
        .map((route) => {
          const url = route.url || `${base}${route.path}`;
          return `<tr>
            <td>${attr(route.module)}</td>
            <td>${attr(route.method || "GET")}</td>
            <td class="api-doc-url">${attr(route.path)}</td>
            <td class="api-doc-url">${attr(url)}</td>
            <td><button type="button" class="btn" data-copy-api="${attr(url)}">Copy</button></td>
          </tr>`;
        })
        .join("");
      body.innerHTML = masterDesk(
        "Platform",
        "API document",
        "Read-only JSON for this desk. Stay signed in as Master Admin, then open any URL. The module payload is inside data.",
        [
          { label: "Version", value: "v1" },
          { label: "Endpoints", value: catalog.routes.length },
        ],
        `<p class="hint">${attr(catalog.auth || "Master admin session (pos_master cookie)")}. Every call is GET.</p>
        <div class="api-doc-bar">
          <code class="api-doc-base" id="api-doc-base">${attr(base)}</code>
          <button type="button" class="btn primary" data-copy-api="${attr(base)}">Copy base URL</button>
        </div>
        <div class="table-wrap"><table class="master-data data">
          <thead><tr><th>Module</th><th>Method</th><th>Endpoint</th><th>URL</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        ${apiDocPage(base)}`,
      );
      bindApiDocCopy(body);
    } else if (tab === "health") {
      const [health, auditRows] = await Promise.all([
        api("/api/master/health"),
        api("/api/master/audit").catch(() => []),
      ]);
      paintSystemStatus(health);
      const recent = (Array.isArray(auditRows) ? auditRows : []).slice(0, 12);
      body.innerHTML = masterDesk(
        "Platform",
        "System monitoring",
        health?.note || "Database and process figures returned by this server.",
        [
          { label: "Database", value: health?.database || "—" },
          { label: "Query", value: `${Number(health?.dbMs) || 0} ms` },
          { label: "Application load", value: applicationLoadText(health) },
        ],
        `<div class="master-insight-grid">
          <section class="master-panel">${healthLines(health)}</section>
          <section class="master-panel">
            <h3>Recent activity</h3>
            ${recent.length ? `<ul class="master-renewals">${recent.map((row) => `<li><strong>${attr(row.action || "Action")}</strong><span>${attr(row.actor_name || "")} · ${attr(String(row.created_at || "").replace("T", " ").slice(0, 16))}</span></li>`).join("")}</ul>` : `<p class="hint">No audit rows yet.</p>`}
          </section>
        </div>`,
      );
    } else if (tab === "biz") {
      const [rows, plans, managers, storePerm, ecomPerm] = await Promise.all([
        api("/api/master/businesses"),
        api("/api/master/plans"),
        api("/api/master/account-managers").catch(() => []),
        api("/api/master/online-store").catch(() => ({ forAll: 0, businesses: [] })),
        api("/api/master/ecommerce").catch(() => ({ businesses: [] })),
      ]);
      window.__storeForAll = Number(storePerm?.forAll) === 1 ? 1 : 0;
      const ecomById = new Map((Array.isArray(ecomPerm?.businesses) ? ecomPerm.businesses : []).map((b) => [b.id, b]));
      const storeRows = (Array.isArray(storePerm?.businesses) && storePerm.businesses.length ? storePerm.businesses : rows).map((b) => ({
        ...b,
        ecommerce_store: ecomById.get(b.id)?.ecommerce_store ?? b.ecommerce_store ?? 0,
      }));
      rows.forEach((b) => {
        if (ecomById.has(b.id)) b.ecommerce_store = ecomById.get(b.id).ecommerce_store;
      });
      const planOptions = plans
        .map((p) => `<option value="${p.id}">${p.name} · ${money(p.fee_monthly)} / year</option>`)
        .join("");
      const managerOptions = (Array.isArray(managers) ? managers : [])
        .filter((m) => m.status !== "inactive" || rows.some((b) => b.account_manager_id === m.id))
        .map((m) => `<option value="${attr(m.id)}">${attr(m.name)} · ${attr(m.mobile || "")}${m.status === "inactive" ? " (inactive)" : ""}</option>`)
        .join("");
      const activeN = rows.filter((b) => String(b.computed_status || b.status).toLowerCase() === "active").length;
      const expiredN = rows.filter((b) => /expir/.test(String(b.computed_status || "").toLowerCase())).length;
      const trialN = rows.filter((b) => /trial/.test(String(b.computed_status || b.plan_name || "").toLowerCase())).length;
      const storeOnN = storeRows.filter((b) => Number(b.online_store) === 1).length;
      body.innerHTML = `<div class="items-desk master-desk">
        ${masterHero("Platform", "Business management", "Create a shop, open its POS, and allow Online Store from Module Permissions.", [
          { label: "Shops", value: rows.length },
          { label: "Active", value: activeN },
          { label: "Expired", value: expiredN, warn: expiredN > 0 },
          { label: "Store on", value: storeOnN },
        ])}
        <div class="biz-pane-bar">
          <div class="settings-tabs" role="tablist" aria-label="Business management">
            <button class="btn primary" type="button" data-biz-pane="shops" aria-selected="true">Shops</button>
            <button class="btn" type="button" data-biz-pane="modules" aria-selected="false">Module Permissions</button>
          </div>
          <a class="btn" href="/api/master/businesses/export">Export CSV</a>
        </div>
        <div id="biz-pane-shops" class="biz-shops">
          <section class="biz-shop-board">
            <div class="biz-shop-toolbar">
              <div>
                <h3>Shops</h3>
                <p class="hint">${rows.length} businesses</p>
              </div>
              <label>Search
                <input id="biz-search" type="search" placeholder="Name, city, or owner" autocomplete="off" />
              </label>
              <button class="btn primary" type="button" id="biz-add">Add business</button>
            </div>
            <div class="biz-shop-list" id="biz-library">${rows
              .map((b) => {
                const hay = `${b.name || ""} ${b.owner_name || ""} ${b.city || ""} ${b.category || ""} ${b.plan_name || ""} ${b.account_manager_name || ""} ${b.dsa_code || ""}`.toLowerCase();
                const src = String(b.logo_url || "").trim();
                const mark = src
                  ? `<img class="biz-shop-logo" src="${attr(src)}" alt="">`
                  : `<div class="biz-shop-mark" aria-hidden="true">${attr(letterMark(b.name))}</div>`;
                return `<article class="biz-shop-row" data-biz-card data-biz-search="${attr(hay)}">
                  ${mark}
                  <div class="biz-shop-main">
                    <div class="biz-shop-title">
                      <strong>${attr(b.name)}</strong>
                      ${statusChip(b.computed_status || b.status)}
                    </div>
                    <p class="biz-shop-sub">${attr(b.owner_name || "—")} · ${attr(b.city || "—")}</p>
                    <div class="biz-shop-meta">
                      <span class="item-chip">${attr(b.category || b.business_type || "—")}</span>
                      <span class="item-chip">${attr(b.plan_name || b.plan_id || "—")}</span>
                      <span class="item-chip">${money(b.fee_monthly)} / year</span>
                      <span class="item-chip">Exp ${attr(ymd(b.subscription_expires_at) || "—")}</span>
                      <span class="item-chip">${attr(b.account_manager_name || "No account manager")}</span>
                      ${b.dsa_code ? `<span class="item-chip">DSA ${attr(b.dsa_code)}</span>` : ""}
                      ${Number(b.bar_enabled) === 1 || String(b.business_type || "").toLowerCase() === "bar" ? `<span class="item-chip">Bar model</span>` : ""}
                      ${Number(b.resort_enabled) === 1 || String(b.business_type || "").toLowerCase().includes("resort") ? `<span class="item-chip">Resort model</span>` : ""}
                      ${Number(b.zomato_allowed) === 1 ? `<span class="item-chip">Zomato allowed</span>` : ""}
                      ${Number(b.swiggy_allowed) === 1 ? `<span class="item-chip">Swiggy allowed</span>` : ""}
                      ${Number(b.qr_module) === 1 ? `<span class="item-chip is-ok">QR module</span>` : ""}
                      <span class="item-chip${Number(b.online_store) === 1 ? " is-ok" : " is-muted"}" data-store-chip="${attr(b.id)}">${Number(b.online_store) === 1 ? "Online store" : "Store off"}</span>
                      <span class="item-chip${Number(b.ecommerce_store) === 1 ? " is-ok" : " is-muted"}" data-ecom-chip="${attr(b.id)}">${Number(b.ecommerce_store) === 1 ? "E-Commerce" : "E-Commerce off"}</span>
                    </div>
                  </div>
                  <div class="biz-shop-actions">
                    <button class="btn primary" type="button" data-enter="${attr(b.id)}">Open POS</button>
                    <button class="btn" type="button" data-edit="${attr(b.id)}">Edit</button>
                    <details class="biz-more">
                      <summary>More</summary>
                      <div class="biz-more-actions">
                        <button class="btn" type="button" data-renew="${attr(b.id)}">Renew 1 year</button>
                        <button class="btn" type="button" data-reset-biz="${attr(b.id)}">Password</button>
                        <button class="btn" type="button" data-send-expiry="${attr(b.id)}">Expiry alert</button>
                        <button class="btn" type="button" data-history="${attr(b.id)}">History</button>
                        ${/suspend|inactiv|lock/.test(String(b.computed_status || b.status || "").toLowerCase())
                          ? `<button class="btn" type="button" data-act="activate" data-id="${attr(b.id)}">Activate</button>`
                          : `<button class="btn" type="button" data-act="suspend" data-id="${attr(b.id)}">Suspend</button>`}
                        <button class="btn danger" type="button" data-clean-biz="${attr(b.id)}">Clean data</button>
                        <button class="btn danger" type="button" data-delete-biz="${attr(b.id)}">Delete account</button>
                      </div>
                    </details>
                  </div>
                </article>`;
              })
              .join("") || `<div class="item-empty-card"><strong>No shops yet</strong><p>Create the first business in the form below.</p></div>`}
            </div>
          </section>
          <div class="master-compose" id="biz-editor">
            <form class="settings item-composer" id="biz-pw-form" hidden>
              <div class="item-composer-top">
                <p class="item-mode">Set login password</p>
                <p class="item-composer-note" id="biz-pw-who"></p>
              </div>
              <input type="hidden" name="business_id" />
              <fieldset class="item-block">
                <legend>Password</legend>
                <label>New password <input name="password" type="password" required minlength="8" autocomplete="new-password" /></label>
                <label>Confirm password <input name="confirm" type="password" required minlength="8" autocomplete="new-password" /></label>
              </fieldset>
              <div class="item-composer-actions">
                <button class="btn primary" type="submit">Save password</button>
                <button class="btn" type="button" id="biz-pw-cancel">Cancel</button>
                <p class="hint" id="biz-pw-hint"></p>
              </div>
            </form>
            <form class="settings item-composer" id="biz-clean-form" hidden>
              <div class="item-composer-top">
                <p class="item-mode">Clean all shop data</p>
                <p class="item-composer-note" id="biz-clean-who"></p>
              </div>
              <input type="hidden" name="business_id" />
              <fieldset class="item-block">
                <legend>Master Admin password</legend>
                <p class="item-composer-note">Enter your Master Admin password to confirm. This cannot be undone. Login, branches, devices, and shop settings stay.</p>
                <label>Password <input name="password" type="password" required autocomplete="current-password" /></label>
                <label>Confirm password <input name="confirm" type="password" required autocomplete="current-password" /></label>
              </fieldset>
              <div class="item-composer-actions">
                <button class="btn danger" type="submit">Clean all data</button>
                <button class="btn" type="button" id="biz-clean-cancel">Cancel</button>
                <p class="hint" id="biz-clean-hint"></p>
              </div>
            </form>
            <form class="settings item-composer" id="biz-delete-form" hidden>
              <div class="item-composer-top">
                <p class="item-mode">Delete business and all data</p>
                <p class="item-composer-note" id="biz-delete-who"></p>
              </div>
              <input type="hidden" name="business_id" />
              <fieldset class="item-block">
                <legend>Master Admin password</legend>
                <p class="item-composer-note">Any shop can be removed at any time. Items, customers, stock, branches, devices, and settings are deleted. Invoices, sales, payments, and audit records are kept. Every user on this shop is signed out and removed from active staff. This cannot be undone.</p>
                <label>Password <input name="password" type="password" required autocomplete="current-password" /></label>
                <label>Confirm password <input name="confirm" type="password" required autocomplete="current-password" /></label>
              </fieldset>
              <div class="item-composer-actions">
                <button class="btn danger" type="submit">Delete account and data</button>
                <button class="btn" type="button" id="biz-delete-cancel">Cancel</button>
                <p class="hint" id="biz-delete-hint"></p>
              </div>
            </form>
            <form class="settings item-composer biz-create" id="biz-form">
              <div class="item-composer-top">
                <p class="item-mode" id="biz-title">Add business</p>
                <p class="item-composer-note">Shop profile, owner contact, login, and subscription plan.</p>
              </div>
              <input type="hidden" name="business_id" />
              <fieldset class="item-block">
                <legend>Shop</legend>
                <label class="full">Business name *
                  <input name="businessName" required maxlength="180" />
                </label>
                <label>Type *
                  <select name="businessType" required>${options(BIZ_TYPES, "Select type")}</select>
                </label>
                <label>Category *
                  <select name="businessCategory" required>${options(BIZ_CATEGORIES, "Select category")}</select>
                </label>
                <label>Logo
                  <input name="logo" type="file" accept="image/*" />
                </label>
                <label>Status
                  <select name="status">
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
                <div id="biz-food-flags" hidden>
                  <label class="full">
                    <input type="checkbox" name="barEnabled" />
                    Enable Bar Business Model — bottle/peg billing, bar inventory, and bar tables for this shop
                  </label>
                  <label class="full">
                    <input type="checkbox" name="resortEnabled" />
                    Enable Resort Business Model — room booking, front desk, housekeeping, and room folio for this shop
                  </label>
                  <label class="full">
                    <input type="checkbox" name="zomatoAllowed" />
                    Allow Zomato integration — Business Admin can activate it only after Master Admin checks this
                  </label>
                  <label class="full">
                    <input type="checkbox" name="swiggyAllowed" />
                    Allow Swiggy integration — Business Admin can activate it only after Master Admin checks this
                  </label>
                </div>
              </fieldset>
              <fieldset class="item-block" id="biz-module-flags">
                <legend>Module Settings</legend>
                <label class="full biz-check">
                  <input type="checkbox" name="qrModule" />
                  <span><strong>QR Module</strong><small>Show QR ordering on this owner's dashboard. Turning it off hides the module. Saved QR codes and orders stay.</small></span>
                </label>
                <p class="hint" id="biz-qr-module-note" hidden>Pharmacy, printing, and gym shops do not use the QR module.</p>
                <label class="full biz-check">
                  <input type="checkbox" name="onlineStore" />
                  <span><strong>Online Store</strong><small>Let this business publish a store URL and sell from the owner dashboard.</small></span>
                </label>
                <label class="full biz-check">
                  <input type="checkbox" name="storeBannerAllowed" checked />
                  <span><strong>Login banner</strong><small>Let this business upload the banner on its own Online Store login page.</small></span>
                </label>
                <label class="full biz-check">
                  <input type="checkbox" name="ecommerceStore" />
                  <span><strong>E-Commerce Store</strong><small>Let this business publish a public shop. Visitors browse products and pay cash on delivery.</small></span>
                </label>
              </fieldset>
              <fieldset class="item-block">
                <legend>Owner</legend>
                <label>Owner name *
                  <input name="ownerName" required maxlength="120" />
                </label>
                <label>Mobile *
                  <input name="mobile" type="tel" required inputmode="numeric" maxlength="15" placeholder="10-digit mobile" />
                </label>
                <label class="full">Email *
                  <input name="email" type="email" required maxlength="160" />
                </label>
                <label>GSTIN
                  <input name="gstNumber" maxlength="20" placeholder="Optional" />
                </label>
                <label>PAN
                  <input name="panNumber" maxlength="12" placeholder="Optional" />
                </label>
                <label class="full">DSA Code
                  <input name="dsaCode" maxlength="32" autocomplete="off" placeholder="e.g. 0001" />
                </label>
              </fieldset>
              <fieldset class="item-block">
                <legend>Address</legend>
                <label class="full">Street *
                  <textarea name="address" required rows="2" maxlength="500"></textarea>
                </label>
                <label>City *
                  <input name="city" required maxlength="80" />
                </label>
                <label>State *
                  <select name="state" required>${options(IN_STATES, "Select state")}</select>
                </label>
                <label>PIN code *
                  <input name="pinCode" required inputmode="numeric" maxlength="6" placeholder="6-digit PIN" />
                </label>
              </fieldset>
              <fieldset class="item-block">
                <legend>Login</legend>
                <label>Admin username *
                  <input name="adminUsername" required maxlength="32" autocomplete="off" />
                </label>
                <label>Password *
                  <input name="password" type="password" required minlength="8" autocomplete="new-password" />
                </label>
                <label class="full">Confirm password *
                  <input name="confirmPassword" type="password" required minlength="8" autocomplete="new-password" />
                </label>
              </fieldset>
              <fieldset class="item-block">
                <legend>Plan</legend>
                <label>Plan
                  <select name="plan_id">${planOptions}</select>
                </label>
                <label>Expiry
                  <input name="subscription_expires_at" type="date" value="${attr(yearlyStartYmd())}" />
                </label>
                <p class="item-composer-note full">Every plan starts yearly. Changing the plan sets expiry to one year from today.</p>
                <label class="full">Account manager
                  <select name="account_manager_id">
                    <option value="">None — platform helpline</option>
                    ${managerOptions}
                  </select>
                </label>
              </fieldset>
              <div class="item-composer-actions">
                <button class="btn primary" type="submit" id="biz-save">Create business</button>
                <button class="btn" type="button" id="biz-cancel" hidden>Cancel edit</button>
                <p class="hint" id="biz-hint"></p>
              </div>
            </form>
          </div>
        </div>
        <section class="master-panel biz-perm-card" id="biz-pane-modules" hidden>
          <div class="ma-section-head">
            <div>
              <h3>Online Store</h3>
              <p class="hint"><span id="store-perm-count">${storeOnN} of ${storeRows.length} businesses enabled.</span> Each business keeps its own store, URL, products, orders, and login banner.</p>
            </div>
          </div>
          <div class="biz-perm-global">
            <label class="biz-switch">
              <input type="checkbox" id="store-for-all" ${Number(storePerm?.forAll) === 1 ? "checked" : ""} />
              <span><strong>Enable Online Store for All Existing and New Businesses</strong><small>New shops get the store while this is on. You can still turn one shop off.</small></span>
            </label>
          </div>
          <div class="biz-perm-toolbar">
            <label>Search businesses
              <input id="store-perm-q" type="search" placeholder="Name or type" autocomplete="off" />
            </label>
            <button class="btn primary" type="button" id="store-enable-all">Enable for All Businesses</button>
            <button class="btn" type="button" id="store-disable-all">Disable for All Businesses</button>
            <p class="hint" id="store-perm-hint"></p>
          </div>
          <div class="biz-perm-list" id="store-perm-body">
            ${storeRows.length ? storeRows.map((b) => {
              const on = Number(b.online_store) === 1;
              const hay = `${b.name || ""} ${b.business_type || ""} ${b.category || ""}`.toLowerCase();
              return `<article class="biz-perm-row" data-store-row data-store-search="${attr(hay)}">
                <div class="biz-perm-who">
                  <strong>${attr(b.name)}</strong>
                  <span>${attr(b.business_type || b.category || "—")}</span>
                </div>
                <span class="item-chip${on ? " is-ok" : " is-muted"}" data-store-status="${attr(b.id)}">${on ? "Enabled" : "Disabled"}</span>
                <label class="biz-switch">
                  <input type="checkbox" data-store-toggle="${attr(b.id)}" ${on ? "checked" : ""} aria-label="Online Store for ${attr(b.name)}" />
                  <span>Online Store</span>
                </label>
                <label class="biz-switch">
                  <input type="checkbox" data-banner-toggle="${attr(b.id)}" ${Number(b.store_banner_allowed) === 1 ? "checked" : ""} aria-label="Login banner for ${attr(b.name)}" />
                  <span>Login banner</span>
                </label>
              </article>`;
            }).join("") : `<div class="item-empty-card"><strong>No businesses yet</strong><p>Create a shop on the Shops tab, then allow its Online Store here.</p></div>`}
          </div>
          <div class="ma-section-head">
            <div>
              <h3>E-Commerce Store</h3>
              <p class="hint"><span id="ecom-perm-count">${storeRows.filter((b) => Number(b.ecommerce_store) === 1).length} of ${storeRows.length} businesses enabled.</span> A public shop with a cart and cash on delivery. New businesses stay off until you enable them.</p>
            </div>
          </div>
          <div class="biz-perm-toolbar">
            <button class="btn primary" type="button" id="ecom-enable-all">Enable E-Commerce for All Businesses</button>
            <button class="btn" type="button" id="ecom-disable-all">Disable E-Commerce for All Businesses</button>
            <p class="hint" id="ecom-perm-hint"></p>
          </div>
          <div class="biz-perm-list" id="ecom-perm-body">
            ${storeRows.length ? storeRows.map((b) => {
              const on = Number(b.ecommerce_store) === 1;
              return `<article class="biz-perm-row">
                <div class="biz-perm-who"><strong>${attr(b.name)}</strong><span>${attr(b.business_type || b.category || "—")}</span></div>
                <span class="item-chip${on ? " is-ok" : " is-muted"}" data-ecom-status="${attr(b.id)}">${on ? "Enabled" : "Disabled"}</span>
                <label class="biz-switch">
                  <input type="checkbox" data-ecom-toggle="${attr(b.id)}" ${on ? "checked" : ""} aria-label="E-Commerce Store for ${attr(b.name)}" />
                  <span>E-Commerce Store</span>
                </label>
              </article>`;
            }).join("") : ""}
          </div>
        </section>
        <section class="item-composer" id="biz-sub-history" hidden>
          <div class="item-composer-top">
            <p class="item-mode" id="biz-sub-history-title">Subscription history</p>
          </div>
          <div id="biz-sub-history-body"></div>
        </section>
      </div>`;
      bindEnterPosButtons(body);
      $("biz-search")?.addEventListener("input", () => {
        const q = String($("biz-search").value || "").trim().toLowerCase();
        body.querySelectorAll("[data-biz-card]").forEach((el) => {
          el.hidden = Boolean(q) && !String(el.dataset.bizSearch || "").includes(q);
        });
      });
      body.querySelectorAll("[data-biz-pane]").forEach((btn) => {
        btn.onclick = () => {
          const pane = btn.dataset.bizPane;
          body.querySelectorAll("[data-biz-pane]").forEach((el) => {
            const on = el.dataset.bizPane === pane;
            el.classList.toggle("primary", on);
            el.setAttribute("aria-selected", on ? "true" : "false");
          });
          const shops = $("biz-pane-shops");
          const modules = $("biz-pane-modules");
          if (shops) shops.hidden = pane !== "shops";
          if (modules) modules.hidden = pane !== "modules";
        };
      });
      $("store-perm-q")?.addEventListener("input", () => {
        const q = String($("store-perm-q").value || "").trim().toLowerCase();
        body.querySelectorAll("[data-store-row]").forEach((el) => {
          el.hidden = Boolean(q) && !String(el.dataset.storeSearch || "").includes(q);
        });
      });
      const form = $("biz-form");
      const permHint = $("store-perm-hint");
      function paintStoreStatus(id, on) {
        const cell = body.querySelector(`[data-store-status="${CSS.escape(id)}"]`);
        if (cell) {
          cell.textContent = on ? "Enabled" : "Disabled";
          cell.classList.toggle("is-ok", on);
          cell.classList.toggle("is-muted", !on);
        }
        const chip = body.querySelector(`[data-store-chip="${CSS.escape(id)}"]`);
        if (chip) {
          chip.textContent = on ? "Online store" : "Store off";
          chip.classList.toggle("is-ok", on);
          chip.classList.toggle("is-muted", !on);
        }
        const row = rows.find((r) => r.id === id);
        if (row) row.online_store = on ? 1 : 0;
        const listed = storeRows.find((r) => r.id === id);
        if (listed) listed.online_store = on ? 1 : 0;
        const count = $("store-perm-count");
        if (count) count.textContent = `${storeRows.filter((r) => Number(r.online_store) === 1).length} of ${storeRows.length} businesses enabled.`;
      }
      async function saveStorePerm(id, patch) {
        permHint.textContent = "Saving…";
        const saved = await api(`/api/master/online-store/businesses/${id}`, { method: "PUT", body: JSON.stringify(patch) });
        if (Object.prototype.hasOwnProperty.call(patch, "online_store")) paintStoreStatus(id, Number(saved.online_store) === 1);
        permHint.textContent = "Saved";
      }
      body.querySelectorAll("[data-store-toggle]").forEach((box) => {
        box.onchange = async () => {
          const on = box.checked;
          try {
            await saveStorePerm(box.dataset.storeToggle, { online_store: on ? 1 : 0 });
          } catch (err) {
            box.checked = !on;
            permHint.textContent = err.message;
          }
        };
      });
      body.querySelectorAll("[data-banner-toggle]").forEach((box) => {
        box.onchange = async () => {
          const on = box.checked;
          try {
            await saveStorePerm(box.dataset.bannerToggle, { store_banner_allowed: on ? 1 : 0 });
          } catch (err) {
            box.checked = !on;
            permHint.textContent = err.message;
          }
        };
      });
      $("store-for-all")?.addEventListener("change", async () => {
        const box = $("store-for-all");
        const on = box.checked;
        if (on && !confirm("Enable Online Store for every existing business, and for businesses registered after this?")) {
          box.checked = false;
          return;
        }
        try {
          permHint.textContent = "Saving…";
          await api("/api/master/online-store/for-all", { method: "PUT", body: JSON.stringify({ enabled: on ? 1 : 0 }) });
          window.__storeForAll = on ? 1 : 0;
          if (on) {
            body.querySelectorAll("[data-store-toggle]").forEach((el) => { el.checked = true; });
            storeRows.forEach((r) => paintStoreStatus(r.id, true));
          }
          permHint.textContent = on ? "Online Store is on for every business, including new ones." : "New businesses stay off until you enable them.";
        } catch (err) {
          box.checked = !on;
          permHint.textContent = err.message;
        }
      });
      $("store-enable-all")?.addEventListener("click", async () => {
        if (!confirm("Enable Online Store for every existing business?")) return;
        try {
          permHint.textContent = "Saving…";
          await api("/api/master/online-store/enable-all", { method: "POST", body: "{}" });
          body.querySelectorAll("[data-store-toggle]").forEach((el) => { el.checked = true; });
          storeRows.forEach((r) => paintStoreStatus(r.id, true));
          permHint.textContent = "Online Store enabled for every business.";
        } catch (err) {
          permHint.textContent = err.message;
        }
      });
      function paintEcomStatus(id, on) {
        const chip = body.querySelector(`[data-ecom-status="${id}"]`);
        const listed = body.querySelector(`[data-ecom-chip="${id}"]`);
        if (chip) {
          chip.className = `item-chip${on ? " is-ok" : " is-muted"}`;
          chip.textContent = on ? "Enabled" : "Disabled";
        }
        if (listed) {
          listed.className = `item-chip${on ? " is-ok" : " is-muted"}`;
          listed.textContent = on ? "E-Commerce" : "E-Commerce off";
        }
        const row = storeRows.find((r) => r.id === id);
        if (row) row.ecommerce_store = on ? 1 : 0;
        const count = $("ecom-perm-count");
        if (count) count.textContent = `${storeRows.filter((r) => Number(r.ecommerce_store) === 1).length} of ${storeRows.length} businesses enabled.`;
      }
      body.querySelectorAll("[data-ecom-toggle]").forEach((box) => {
        box.onchange = async () => {
          const on = box.checked;
          const hintBox = $("ecom-perm-hint");
          try {
            if (hintBox) hintBox.textContent = "Saving…";
            const saved = await api(`/api/master/ecommerce/businesses/${box.dataset.ecomToggle}`, { method: "PUT", body: JSON.stringify({ ecommerce_store: on ? 1 : 0 }) });
            paintEcomStatus(box.dataset.ecomToggle, Number(saved.ecommerce_store) === 1);
            if (hintBox) hintBox.textContent = "Saved.";
          } catch (err) {
            box.checked = !on;
            if (hintBox) hintBox.textContent = err.message;
          }
        };
      });
      $("ecom-enable-all")?.addEventListener("click", async () => {
        if (!confirm("Enable E-Commerce Store for every existing business?")) return;
        const hintBox = $("ecom-perm-hint");
        try {
          if (hintBox) hintBox.textContent = "Saving…";
          await api("/api/master/ecommerce/enable-all", { method: "POST", body: "{}" });
          body.querySelectorAll("[data-ecom-toggle]").forEach((el) => { el.checked = true; });
          storeRows.forEach((r) => paintEcomStatus(r.id, true));
          if (hintBox) hintBox.textContent = "E-Commerce Store enabled for every business.";
        } catch (err) {
          if (hintBox) hintBox.textContent = err.message;
        }
      });
      $("ecom-disable-all")?.addEventListener("click", async () => {
        if (!confirm("Disable E-Commerce Store for every existing business? Saved shops and orders stay on file.")) return;
        const hintBox = $("ecom-perm-hint");
        try {
          if (hintBox) hintBox.textContent = "Saving…";
          await api("/api/master/ecommerce/disable-all", { method: "POST", body: "{}" });
          body.querySelectorAll("[data-ecom-toggle]").forEach((el) => { el.checked = false; });
          storeRows.forEach((r) => paintEcomStatus(r.id, false));
          if (hintBox) hintBox.textContent = "E-Commerce Store disabled for every business. Saved shop data is still kept.";
        } catch (err) {
          if (hintBox) hintBox.textContent = err.message;
        }
      });
      $("store-disable-all")?.addEventListener("click", async () => {
        if (!confirm("Disable Online Store for every existing business? Saved stores and orders stay on file.")) return;
        try {
          permHint.textContent = "Saving…";
          await api("/api/master/online-store/disable-all", { method: "POST", body: "{}" });
          body.querySelectorAll("[data-store-toggle]").forEach((el) => { el.checked = false; });
          storeRows.forEach((r) => paintStoreStatus(r.id, false));
          permHint.textContent = "Online Store disabled for every business. Saved store data is still kept.";
        } catch (err) {
          permHint.textContent = err.message;
        }
      });
      const hint = $("biz-hint");
      function setAdminRequired(on) {
        form.adminUsername.required = on;
        form.password.required = on;
        form.confirmPassword.required = on;
        form.password.minLength = on ? 8 : 0;
        form.confirmPassword.minLength = on ? 8 : 0;
      }
      function fillBusiness(b) {
        form.business_id.value = b?.id || "";
        form.businessName.value = b?.name || "";
        setSelect(form.businessType, b?.business_type || "");
        fillCategorySelect(form.businessCategory, form.businessType.value, b?.category || "");
        form.ownerName.value = b?.owner_name || "";
        form.mobile.value = b?.mobile || "";
        form.email.value = b?.email || "";
        form.gstNumber.value = b?.gstin || "";
        form.panNumber.value = b?.pan || "";
        form.address.value = b ? streetAddress(b) : "";
        form.city.value = b?.city || "";
        setSelect(form.state, b?.state || "");
        form.pinCode.value = b?.pin_code || "";
        form.logo.value = "";
        form.status.value = b?.status === "suspended" || b?.status === "inactive" ? b.status : "active";
        form.adminUsername.value = b?.admin_username || "";
        form.password.value = "";
        form.confirmPassword.value = "";
        setSelect(form.plan_id, b?.plan_id || "");
        form.subscription_expires_at.value = b ? ymd(b.subscription_expires_at) : yearlyStartYmd();
        setSelect(form.account_manager_id, b?.account_manager_id || "");
        if (form.dsaCode) form.dsaCode.value = b?.dsa_code || "";
        if (form.barEnabled) {
          const type = String(b?.business_type || "").toLowerCase();
          const cat = String(b?.category || "").toLowerCase();
          form.barEnabled.checked = Number(b?.bar_enabled) === 1 || type === "bar" || type === "pub" || type === "bar & lounge" || cat === "bar & lounge";
        }
        if (form.resortEnabled) {
          const type = String(b?.business_type || "").toLowerCase();
          const cat = String(b?.category || "").toLowerCase();
          form.resortEnabled.checked = Number(b?.resort_enabled) === 1 || type === "resort" || type.includes("resort") || cat.includes("resort");
        }
        if (form.zomatoAllowed) form.zomatoAllowed.checked = Number(b?.zomato_allowed) === 1;
        if (form.swiggyAllowed) form.swiggyAllowed.checked = Number(b?.swiggy_allowed) === 1;
        if (form.qrModule) form.qrModule.checked = Number(b?.qr_module) === 1;
        if (form.onlineStore) form.onlineStore.checked = b ? Number(b.online_store) === 1 : Number(window.__storeForAll) === 1;
        if (form.ecommerceStore) form.ecommerceStore.checked = b ? Number(b.ecommerce_store) === 1 : false;
        if (form.storeBannerAllowed) form.storeBannerAllowed.checked = b ? Number(b.store_banner_allowed) === 1 : true;
        const editing = Boolean(b);
        setAdminRequired(!editing);
        $("biz-title").textContent = editing ? "Edit business" : "Add business";
        $("biz-save").textContent = editing ? "Update business" : "Create business";
        $("biz-cancel").hidden = !editing;
        body.querySelectorAll("[data-biz-card]").forEach((el) => el.classList.remove("is-editing"));
        if (editing) body.querySelector(`[data-edit="${CSS.escape(b.id)}"]`)?.closest("[data-biz-card]")?.classList.add("is-editing");
        hint.className = "hint";
        hint.textContent = editing
          ? `Editing ${b.name}. Leave password blank to keep the current login.`
          : "";
        syncBizFoodFlags();
        syncBizModuleFlags();
        form.scrollIntoView({ block: "start" });
      }
      function syncBizFoodFlags() {
        const box = $("biz-food-flags");
        if (box) box.hidden = !isRestaurantCafeModule(form.businessType.value);
      }
      function syncBizModuleFlags() {
        const ok = qrModuleTypeAllowed(form.businessType.value, form.businessCategory.value);
        const note = $("biz-qr-module-note");
        if (note) note.hidden = ok;
        if (form.qrModule) {
          form.qrModule.disabled = !ok;
          if (!ok) form.qrModule.checked = false;
        }
      }
      $("biz-cancel").onclick = () => fillBusiness(null);
      $("biz-add")?.addEventListener("click", () => fillBusiness(null));
      form.businessType.addEventListener("change", () => {
        fillCategorySelect(form.businessCategory, form.businessType.value, form.businessCategory.value);
        syncBizFoodFlags();
        syncBizModuleFlags();
      });
      form.businessType.addEventListener("input", () => {
        fillCategorySelect(form.businessCategory, form.businessType.value, form.businessCategory.value);
        syncBizFoodFlags();
        syncBizModuleFlags();
      });
      form.businessCategory.addEventListener("change", () => syncBizModuleFlags());
      syncBizFoodFlags();
      syncBizModuleFlags();
      form.businessCategory.addEventListener("focus", () => {
        fillCategorySelect(form.businessCategory, form.businessType.value, form.businessCategory.value);
      });
      form.plan_id.addEventListener("change", () => {
        form.subscription_expires_at.value = yearlyStartYmd();
      });
      body.querySelectorAll("[data-edit]").forEach((btn) => {
        btn.onclick = () => {
          const b = rows.find((r) => r.id === btn.dataset.edit);
          if (b) fillBusiness(b);
        };
      });
      form.onsubmit = async (e) => {
        e.preventDefault();
        hint.className = "hint";
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd);
        const foodModule = isRestaurantCafeModule(form.businessType.value);
        payload.barEnabled = foodModule && form.barEnabled?.checked ? 1 : 0;
        payload.resortEnabled = foodModule && form.resortEnabled?.checked ? 1 : 0;
        payload.zomatoAllowed = foodModule && form.zomatoAllowed?.checked ? 1 : 0;
        payload.swiggyAllowed = foodModule && form.swiggyAllowed?.checked ? 1 : 0;
        payload.qrModule = qrModuleTypeAllowed(form.businessType.value, form.businessCategory.value) && form.qrModule?.checked ? 1 : 0;
        payload.onlineStore = form.onlineStore?.checked ? 1 : 0;
        payload.ecommerceStore = form.ecommerceStore?.checked ? 1 : 0;
        payload.storeBannerAllowed = form.storeBannerAllowed?.checked ? 1 : 0;
        const id = payload.business_id;
        delete payload.business_id;
        delete payload.logo;
        if (id && !String(payload.password || "").trim()) {
          delete payload.password;
          delete payload.confirmPassword;
        }
        const passwordChanged = Boolean(String(fd.get("password") || "").trim());
        const btn = $("biz-save");
        btn.disabled = true;
        hint.textContent = id ? "Updating business…" : "Creating business…";
        try {
          payload.logoDataUrl = await readLogo(fd.get("logo"));
          if (id) await api(`/api/master/businesses/${id}`, { method: "PUT", body: JSON.stringify(payload) });
          else await api("/api/master/businesses", { method: "POST", body: JSON.stringify(payload) });
          panelFlash = id && passwordChanged ? "Business updated. Login password changed." : "Saved";
          render();
        } catch (err) {
          hint.textContent = err.message;
          hint.className = "hint error";
        } finally {
          btn.disabled = false;
        }
      };
      body.querySelectorAll("[data-renew]").forEach((btn) => {
        btn.onclick = async () => {
          const shop = rows.find((r) => r.id === btn.dataset.renew);
          if (!confirm(`Renew ${shop?.name || "this shop"} for 1 year and mark the subscription active? The same login stays.`)) return;
          btn.disabled = true;
          try {
            await api(`/api/master/businesses/${btn.dataset.renew}/renew`, { method: "POST", body: "{}" });
            panelFlash = `${shop?.name || "Shop"} renewed for 1 year. The same account can sign in.`;
            render();
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
          }
        };
      });
      body.querySelectorAll("[data-history]").forEach((btn) => {
        btn.onclick = async () => {
          const shop = rows.find((r) => r.id === btn.dataset.history);
          const box = $("biz-sub-history");
          const title = $("biz-sub-history-title");
          const slot = $("biz-sub-history-body");
          if (!box || !slot) return;
          box.hidden = false;
          if (title) title.textContent = `Subscription history · ${shop?.name || ""}`;
          slot.textContent = "Loading…";
          box.scrollIntoView({ block: "nearest" });
          try {
            const data = await api(`/api/master/businesses/${btn.dataset.history}/subscription`);
            const events = Array.isArray(data.events) ? data.events : [];
            const exp = ymd(data.business?.subscription_expires_at) || "—";
            const planName = data.plan?.name || "No plan";
            const fee = data.plan?.fee_monthly != null ? `${money(data.plan.fee_monthly)} / year` : "";
            const head = `<p class="item-composer-note">Status ${attr(data.computed_status || "")} · Exp ${attr(exp)} · ${attr(planName)}${fee ? ` · ${attr(fee)}` : ""}</p>`;
            const table = events.length
              ? `<div class="table-wrap"><table><thead><tr><th>When</th><th>Action</th><th>Status</th><th>Expiry</th><th>Note</th><th>By</th></tr></thead><tbody>${events
                  .map((ev) => `<tr><td>${attr(String(ev.created_at || "").replace("T", " ").slice(0, 16))}</td><td>${attr(ev.action || "")}</td><td>${attr(ev.status || "")}</td><td>${attr(ymd(ev.expires_at) || "—")}</td><td>${attr(ev.note || "")}</td><td>${attr(ev.actor_email || "")}</td></tr>`)
                  .join("")}</tbody></table></div>`
              : `<p class="item-composer-note">No renewal history yet.</p>`;
            slot.innerHTML = head + table;
          } catch (err) {
            slot.textContent = err.message;
          }
        };
      });
      body.querySelectorAll("[data-act]").forEach((btn) => {
        btn.onclick = async () => {
          await api(`/api/master/businesses/${btn.dataset.id}/status`, {
            method: "POST",
            body: JSON.stringify({ status: btn.dataset.act === "activate" ? "active" : "suspended" }),
          });
          render();
        };
      });
      body.querySelectorAll("[data-send-expiry]").forEach((btn) => {
        btn.onclick = async () => {
          const shop = rows.find((r) => r.id === btn.dataset.sendExpiry);
          if (!confirm(`Send expiry alert (WhatsApp + email) to ${shop?.name || "this shop"}?`)) return;
          btn.disabled = true;
          try {
            const out = await api(`/api/master/businesses/${btn.dataset.sendExpiry}/send-expiry-alert`, {
              method: "POST",
              body: "{}",
            });
            openWaEmailLog(out);
          } catch (err) {
            alert(err.message);
          } finally {
            btn.disabled = false;
          }
        };
      });
      const bizPw = bindPasswordForm($("biz-pw-form"), $("biz-pw-hint"), $("biz-pw-who"), $("biz-pw-cancel"), async (fd, password) => {
        const businessId = fd.get("business_id");
        await api(`/api/master/businesses/${businessId}/reset-password`, {
          method: "POST",
          body: JSON.stringify({ password }),
        });
      });
      const bizCleanForm = $("biz-clean-form");
      const bizCleanHint = $("biz-clean-hint");
      const bizCleanWho = $("biz-clean-who");
      const bizDeleteForm = $("biz-delete-form");
      const bizDeleteHint = $("biz-delete-hint");
      const bizDeleteWho = $("biz-delete-who");
      $("biz-clean-cancel").onclick = () => {
        bizCleanForm.hidden = true;
        bizCleanForm.reset();
        bizCleanHint.textContent = "";
        bizCleanHint.className = "hint";
      };
      $("biz-delete-cancel").onclick = () => {
        bizDeleteForm.hidden = true;
        bizDeleteForm.reset();
        bizDeleteHint.textContent = "";
        bizDeleteHint.className = "hint";
      };
      bizCleanForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(bizCleanForm);
        const password = String(fd.get("password") || "");
        const confirm = String(fd.get("confirm") || "");
        if (password !== confirm) {
          bizCleanHint.textContent = "Password and confirm password do not match";
          bizCleanHint.className = "hint error";
          return;
        }
        const businessId = fd.get("business_id");
        const shop = rows.find((r) => r.id === businessId);
        try {
          bizCleanHint.className = "hint";
          bizCleanHint.textContent = "Checking password and cleaning data…";
          await api(`/api/master/businesses/${businessId}/clean`, {
            method: "POST",
            body: JSON.stringify({ password }),
          });
          panelFlash = `Cleaned all data for ${shop?.name || "this shop"}. Login and shop settings were kept.`;
          render();
        } catch (err) {
          bizCleanHint.textContent = err.message;
          bizCleanHint.className = "hint error";
        }
      };
      bizDeleteForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(bizDeleteForm);
        const password = String(fd.get("password") || "");
        const confirm = String(fd.get("confirm") || "");
        if (password !== confirm) {
          bizDeleteHint.textContent = "Password and confirm password do not match";
          bizDeleteHint.className = "hint error";
          return;
        }
        const businessId = fd.get("business_id");
        const shop = rows.find((r) => r.id === businessId);
        try {
          bizDeleteHint.className = "hint";
          bizDeleteHint.textContent = "Checking password and deleting the shop…";
          const out = await api(`/api/master/businesses/${businessId}/delete`, {
            method: "POST",
            body: JSON.stringify({ password }),
          });
          panelFlash = out.note || `${shop?.name || "This shop"} was deleted. Its staff were signed out.`;
          render();
        } catch (err) {
          bizDeleteHint.textContent = err.message;
          bizDeleteHint.className = "hint error";
        }
      };
      body.querySelectorAll("[data-reset-biz]").forEach((btn) => {
        btn.onclick = () => {
          bizCleanForm.hidden = true;
          bizDeleteForm.hidden = true;
          const b = rows.find((r) => r.id === btn.dataset.resetBiz);
          bizPw.open(btn.dataset.resetBiz, `New login password for ${b?.name || "this shop"} (${b?.admin_username || b?.email || "business admin"}).`);
        };
      });
      body.querySelectorAll("[data-clean-biz]").forEach((btn) => {
        btn.onclick = () => {
          $("biz-pw-form").hidden = true;
          bizDeleteForm.hidden = true;
          const b = rows.find((r) => r.id === btn.dataset.cleanBiz);
          bizCleanForm.hidden = false;
          bizCleanForm.business_id.value = btn.dataset.cleanBiz;
          bizCleanWho.textContent = `Delete sales, purchases, stock, items, customers, and bills for ${b?.name || "this shop"}.`;
          bizCleanForm.password.value = "";
          bizCleanForm.confirm.value = "";
          bizCleanHint.textContent = "";
          bizCleanHint.className = "hint";
          bizCleanForm.scrollIntoView({ block: "start" });
          bizCleanForm.password.focus();
        };
      });
      body.querySelectorAll("[data-delete-biz]").forEach((btn) => {
        btn.onclick = () => {
          $("biz-pw-form").hidden = true;
          bizCleanForm.hidden = true;
          const b = rows.find((r) => r.id === btn.dataset.deleteBiz);
          bizDeleteForm.hidden = false;
          bizDeleteForm.business_id.value = btn.dataset.deleteBiz;
          bizDeleteWho.textContent = `Delete ${b?.name || "this shop"} and every bill, item, customer, branch, and device. Its users will be inactivated.`;
          bizDeleteForm.password.value = "";
          bizDeleteForm.confirm.value = "";
          bizDeleteHint.textContent = "";
          bizDeleteHint.className = "hint";
          bizDeleteForm.scrollIntoView({ block: "start" });
          bizDeleteForm.password.focus();
        };
      });
      if (panelFlash) {
        hint.textContent = panelFlash;
        hint.className = "hint ok";
        panelFlash = "";
      }
    } else if (tab === "expiry") {
      const shops = await api("/api/master/businesses");
      body.innerHTML = expiryAlertsPageHtml(shops);
      bindExpiryAlertsPage(shops);
    } else if (tab === "staff") {
      const STAFF_ROLES = [
        ["business_admin", "Business admin"],
        ["branch_manager", "Branch manager"],
        ["manager", "Manager"],
        ["cashier", "Cashier"],
        ["captain", "Captain"],
        ["kitchen", "Kitchen"],
        ["stock_manager", "Stock manager"],
        ["accountant", "Accountant"],
        ["staff", "Staff"],
        ["bartender", "Bartender"],
        ["receptionist", "Receptionist"],
        ["reservation_executive", "Reservation"],
        ["housekeeping", "Housekeeping"],
        ["maintenance", "Maintenance"],
        ["property_manager", "Property manager"],
        ["resort_owner", "Resort owner"],
        ["restaurant_manager", "Restaurant manager"],
        ["restaurant_staff", "Restaurant staff"],
      ];
      const roleLabel = (role) => STAFF_ROLES.find(([value]) => value === role)?.[1] || role || "Staff";
      const [rows, shops] = await Promise.all([api("/api/master/users"), api("/api/master/businesses")]);
      const q = "";
      const activeN = rows.filter((u) => u.status !== "inactive").length;
      const lockedN = rows.filter((u) => /lock/i.test(accountStatusLabel(u))).length;
      const shopOptions = [`<option value="">Choose shop</option>`]
        .concat((shops || []).map((b) => `<option value="${attr(b.id)}">${attr(b.name)}</option>`))
        .join("");
      const roleOptions = STAFF_ROLES.map(([value, label]) => `<option value="${attr(value)}"${value === "staff" ? " selected" : ""}>${attr(label)}</option>`).join("");
      body.innerHTML = masterDesk(
        "People",
        "Staff master",
        "Add a shop login, then set the role, mobile, and password. The same person can be opened in that shop’s POS.",
        [
          { label: "Staff", value: rows.length },
          { label: "Active", value: activeN },
          { label: "Locked", value: lockedN, warn: lockedN > 0 },
          { label: "Shops", value: (shops || []).length },
        ],
        `<div class="items-split master-staff-desk">
          <form class="settings item-composer master-staff-form" id="staff-form" autocomplete="off">
            <input type="hidden" name="staff_id" />
            <div class="item-composer-top">
              <p class="item-mode" id="staff-mode">Add staff</p>
              <p class="item-composer-note">Password is required for a new login. Leave it blank when you only change the name, role, or shop.</p>
            </div>
            <fieldset class="item-block">
              <legend>Login</legend>
              <label class="full">Shop
                <select name="business_id" required>${shopOptions}</select>
              </label>
              <label>Name <input name="name" required maxlength="120" placeholder="Staff name" /></label>
              <label>Mobile <input name="mobile" type="tel" inputmode="numeric" maxlength="15" placeholder="10-digit mobile" /></label>
              <label>Email <input name="email" type="email" required maxlength="160" autocomplete="off" /></label>
              <label>Username <input name="username" maxlength="32" placeholder="Till login" autocomplete="off" /></label>
              <label>Role
                <select name="role">${roleOptions}</select>
              </label>
              <label>Status
                <select name="status">
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
              <label class="full">Password <input name="password" type="password" minlength="8" autocomplete="new-password" placeholder="At least 8 characters" /></label>
            </fieldset>
            <div class="item-composer-actions">
              <button class="btn primary" type="submit">Save staff</button>
              <button class="btn" type="button" id="staff-clear">Clear</button>
              <p class="hint" id="staff-hint" role="status"></p>
            </div>
          </form>
          <div class="items-library">
            <label class="master-shop-search">Search staff
              <input id="staff-q" type="search" placeholder="Name, shop, role, or mobile" autocomplete="off" />
            </label>
            <div class="master-staff-list" id="staff-list"></div>
          </div>
        </div>`,
      );
      const form = $("staff-form");
      const hint = $("staff-hint");
      const paintList = () => {
        const query = String($("staff-q")?.value || "").trim().toLowerCase();
        const editing = form.staff_id.value;
        const visible = rows.filter((u) => {
          if (u.status === "deleted") return false;
          if (!query) return true;
          const name = `${u.first_name || ""} ${u.last_name || ""}`.trim();
          return `${name} ${u.email || ""} ${u.username || ""} ${u.mobile || ""} ${u.role || ""} ${u.business_name || ""}`.toLowerCase().includes(query);
        });
        $("staff-list").innerHTML = visible.length
          ? visible
              .map((u) => {
                const name = `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email || "Staff";
                const off = u.status === "inactive";
                return `<article class="master-staff-card${editing === u.id ? " is-editing" : ""}${off ? " is-off" : ""}">
                  <div class="master-staff-copy">
                    <strong>${attr(name)}</strong>
                    <span>${attr(roleLabel(u.role))} · ${attr(u.business_name || "No shop")}</span>
                    <span>${attr(u.email || "—")}${u.mobile ? ` · ${attr(u.mobile)}` : ""}${u.username ? ` · ${attr(u.username)}` : ""}</span>
                    <span>${off ? "Inactive" : "Active"}${/lock/i.test(accountStatusLabel(u)) ? ` · ${attr(accountStatusLabel(u))}` : ""}</span>
                  </div>
                  <div class="master-staff-actions">
                    <button class="btn" type="button" data-edit-staff="${attr(u.id)}">Edit</button>
                    <button class="btn" type="button" data-staff-status="${off ? "active" : "inactive"}" data-staff-id="${attr(u.id)}">${off ? "Activate" : "Inactivate"}</button>
                    <button class="btn" type="button" data-unlock="${attr(u.id)}">Unlock</button>
                    ${u.status === "active" ? `<button class="btn primary" type="button" data-enter-user="${attr(u.id)}">Open POS</button>` : ""}
                  </div>
                </article>`;
              })
              .join("")
          : `<div class="item-empty-card"><strong>${query ? "No staff matches that search" : "No staff yet"}</strong><p>${query ? "Try a name, shop, or mobile." : "Add a login for a shop."}</p></div>`;
      };
      const fillStaff = (u) => {
        form.staff_id.value = u?.id || "";
        form.business_id.value = u?.business_id || "";
        form.name.value = `${u?.first_name || ""} ${u?.last_name || ""}`.trim();
        form.mobile.value = u?.mobile || "";
        form.email.value = u?.email || "";
        form.username.value = u?.username || "";
        form.role.value = STAFF_ROLES.some(([value]) => value === u?.role) ? u.role : "staff";
        form.status.value = u?.status === "inactive" ? "inactive" : "active";
        form.password.value = "";
        form.password.required = !u;
        $("staff-mode").textContent = u ? `Editing ${form.name.value || u.email}` : "Add staff";
        paintList();
        form.name.focus();
      };
      paintList();
      $("staff-q").addEventListener("input", paintList);
      $("staff-clear").onclick = () => fillStaff(null);
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(form).entries());
        const id = fields.staff_id;
        delete fields.staff_id;
        if (!id && String(fields.password || "").length < 8) {
          hint.textContent = "Password must be 8+ characters";
          hint.className = "hint error";
          return;
        }
        hint.className = "hint";
        hint.textContent = "Saving…";
        try {
          const saved = id
            ? await api(`/api/master/staff/${id}`, { method: "PUT", body: JSON.stringify(fields) })
            : await api("/api/master/staff", { method: "POST", body: JSON.stringify(fields) });
          hint.textContent = saved.message || "Saved";
          hint.className = "hint ok";
          panelFlash = saved.message || "Staff saved.";
          render();
        } catch (err) {
          hint.textContent = err.message;
          hint.className = "hint error";
        }
      };
      $("staff-list").addEventListener("click", async (e) => {
        const edit = e.target.closest("[data-edit-staff]");
        const unlock = e.target.closest("[data-unlock]");
        const statusBtn = e.target.closest("[data-staff-status]");
        if (statusBtn) {
          const staff = rows.find((u) => u.id === statusBtn.dataset.staffId);
          const next = statusBtn.dataset.staffStatus === "inactive" ? "inactive" : "active";
          const name = `${staff?.first_name || ""} ${staff?.last_name || ""}`.trim() || staff?.email || "this user";
          if (next === "inactive" && !confirm(`Inactivate ${name}? They are signed out and cannot sign in until you activate them.`)) return;
          statusBtn.disabled = true;
          try {
            await api(`/api/master/users/${statusBtn.dataset.staffId}/status`, {
              method: "POST",
              body: JSON.stringify({ status: next }),
            });
            panelFlash = next === "inactive" ? `${name} is inactive and signed out.` : `${name} is active again.`;
            render();
          } catch (err) {
            hint.textContent = err.message;
            hint.className = "hint error";
            statusBtn.disabled = false;
          }
          return;
        }
        if (edit) {
          const staff = rows.find((u) => u.id === edit.dataset.editStaff);
          if (staff) fillStaff(staff);
          return;
        }
        if (!unlock) return;
        unlock.disabled = true;
        try {
          await api(`/api/master/users/${unlock.dataset.unlock}/unlock`, { method: "POST" });
          panelFlash = "Account unlocked. The user can sign in again.";
          render();
        } catch (err) {
          hint.textContent = err.message;
          hint.className = "hint error";
          unlock.disabled = false;
        }
      });
      bindEnterPosButtons(body);
      if (panelFlash) {
        hint.textContent = panelFlash;
        hint.className = "hint ok";
        panelFlash = "";
      }
    } else if (tab === "users") {
      const rows = (await api("/api/master/users")).filter((u) => u.status !== "deleted");
      const lockedN = rows.filter((u) => /lock/i.test(accountStatusLabel(u))).length;
      body.innerHTML = masterDesk(
        "Platform",
        "User management",
        "Set a login password for any shop user, or unlock an account after too many failed sign-ins.",
        [
          { label: "Users", value: rows.length },
          { label: "Locked", value: lockedN, warn: lockedN > 0 },
        ],
        `<form class="settings wide" id="user-pw-form" hidden>
          <h3 class="full">Set user password</h3>
          <input type="hidden" name="user_id" />
          <p class="section-note" id="user-pw-who"></p>
          <label>New password <input name="password" type="password" required minlength="8" autocomplete="new-password" /></label>
          <label>Confirm password <input name="confirm" type="password" required minlength="8" autocomplete="new-password" /></label>
          <button class="btn primary" type="submit">Save password</button>
          <button class="btn" type="button" id="user-pw-cancel">Cancel</button>
          <p class="hint" id="user-pw-hint"></p>
        </form>
        <p class="hint" id="users-hint"></p>
        ${masterListToolbar("Search email, name, or shop…", rows.length)}
        <div class="table-wrap">${table(
        ["Email", "Name", "Role", "Business", "Status", ""],
        rows.map((u) => [
          u.email,
          `${u.first_name || ""} ${u.last_name || ""}`.trim() || "—",
          u.role,
          u.business_name || "—",
          accountStatusLabel(u),
          `${u.status === "active" ? `<button class="btn primary" type="button" data-enter-user="${u.id}">Open POS</button>` : ""}
           <button class="btn" type="button" data-user-status="${u.status === "inactive" ? "active" : "inactive"}" data-user-id="${u.id}">${u.status === "inactive" ? "Activate" : "Inactivate"}</button>
           <button class="btn" type="button" data-reset-user="${u.id}">Set password</button>
           <button class="btn" type="button" data-unlock="${u.id}">Unlock</button>`,
        ]),
      )}</div>`,
      );
      bindEnterPosButtons(body);
      bindMasterListFilter(body);
      const usersHint = $("users-hint");
      const userPw = bindPasswordForm($("user-pw-form"), $("user-pw-hint"), $("user-pw-who"), $("user-pw-cancel"), async (fd, password) => {
        await api(`/api/master/users/${fd.get("user_id")}/reset-password`, {
          method: "POST",
          body: JSON.stringify({ password }),
        });
      });
      body.querySelectorAll("[data-reset-user]").forEach((btn) => {
        btn.onclick = () => {
          const u = rows.find((r) => r.id === btn.dataset.resetUser);
          const name = `${u?.first_name || ""} ${u?.last_name || ""}`.trim() || u?.email || "this user";
          userPw.open(btn.dataset.resetUser, `New login password for ${name} (${u?.email || ""}).`);
        };
      });
      body.querySelectorAll("[data-unlock]").forEach((btn) => {
        btn.onclick = async () => {
          btn.disabled = true;
          try {
            await api(`/api/master/users/${btn.dataset.unlock}/unlock`, { method: "POST" });
            panelFlash = "Account unlocked. The user can sign in again.";
            render();
          } catch (err) {
            usersHint.textContent = err.message;
            usersHint.className = "hint error";
            btn.disabled = false;
          }
        };
      });
      body.querySelectorAll("[data-user-status]").forEach((btn) => {
        btn.onclick = async () => {
          const u = rows.find((r) => r.id === btn.dataset.userId);
          const next = btn.dataset.userStatus === "inactive" ? "inactive" : "active";
          const name = `${u?.first_name || ""} ${u?.last_name || ""}`.trim() || u?.email || "this user";
          if (next === "inactive" && !confirm(`Inactivate ${name}? They are signed out and cannot sign in until you activate them.`)) return;
          btn.disabled = true;
          try {
            await api(`/api/master/users/${btn.dataset.userId}/status`, {
              method: "POST",
              body: JSON.stringify({ status: next }),
            });
            panelFlash = next === "inactive" ? `${name} is inactive and signed out.` : `${name} is active again.`;
            render();
          } catch (err) {
            usersHint.textContent = err.message;
            usersHint.className = "hint error";
            btn.disabled = false;
          }
        };
      });
      if (panelFlash) {
        usersHint.textContent = panelFlash;
        usersHint.className = "hint ok";
        panelFlash = "";
      }
    } else if (tab === "plans") {
      const rows = await api("/api/master/plans");
      body.innerHTML = masterDesk(
        "Platform",
        "Subscription plans",
        "Fees are yearly. Use Edit to change an existing plan. A new code creates a plan.",
        [{ label: "Plans", value: rows.length }],
        `<form class="settings wide" id="plan-form">
        <input type="hidden" name="plan_id" />
        <label>Code <input name="code" required placeholder="BASIC" /></label>
        <label>Name <input name="name" required placeholder="Basic" /></label>
        <label>Fee ₹ / year <input name="fee_monthly" type="number" min="0" step="0.01" required value="0" /></label>
        <label>Max branches <input name="max_branches" type="number" min="1" value="1" /></label>
        <label>Max users <input name="max_users" type="number" min="1" value="3" /></label>
        <label>Max devices <input name="max_devices" type="number" min="1" value="2" /></label>
        <label>Max products <input name="max_products" type="number" min="1" value="500" /></label>
        <label>Active <input name="active" type="checkbox" checked /></label>
        <button class="btn primary" type="submit" id="plan-save">Save plan</button>
        <button class="btn" type="button" id="plan-cancel" hidden>Cancel edit</button>
        <p class="hint" id="plan-hint"></p>
      </form>
      ${masterListToolbar("Search plan code or name…", rows.length)}
      <div class="table-wrap">${table(
        ["Code", "Name", "Fee / year", "Branches", "Users", "Devices", "Products", "Active", ""],
        rows.map((p) => [
          p.code,
          p.name,
          money(p.fee_monthly),
          p.max_branches,
          p.max_users,
          p.max_devices,
          p.max_products,
          p.active ? "yes" : "no",
          `<button class="btn" type="button" data-edit="${p.id}">Edit</button>`,
        ]),
      )}</div>`,
      );
      bindMasterListFilter(body);
      const form = $("plan-form");
      const saveBtn = $("plan-save");
      const cancelBtn = $("plan-cancel");
      const hint = $("plan-hint");
      function fillPlan(p) {
        form.plan_id.value = p?.id || "";
        form.code.value = p?.code || "";
        form.code.readOnly = Boolean(p);
        form.name.value = p?.name || "";
        form.fee_monthly.value = p ? Number(p.fee_monthly) || 0 : 0;
        form.max_branches.value = p?.max_branches || 1;
        form.max_users.value = p?.max_users || 3;
        form.max_devices.value = p?.max_devices || 2;
        form.max_products.value = p?.max_products || 500;
        form.active.checked = p ? Boolean(Number(p.active)) : true;
        saveBtn.textContent = p ? "Update plan" : "Save plan";
        cancelBtn.hidden = !p;
        hint.textContent = p ? `Editing ${p.code}` : "";
        hint.className = "hint";
        form.scrollIntoView({ block: "start" });
      }
      cancelBtn.onclick = () => fillPlan(null);
      body.querySelectorAll("[data-edit]").forEach((btn) => {
        btn.onclick = () => {
          const p = rows.find((r) => r.id === btn.dataset.edit);
          if (p) fillPlan(p);
        };
      });
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(form).entries());
        const id = fd.plan_id;
        delete fd.plan_id;
        fd.active = form.active.checked;
        try {
          hint.className = "hint";
          hint.textContent = "Saving…";
          if (id) await api(`/api/master/plans/${id}`, { method: "PUT", body: JSON.stringify(fd) });
          else await api("/api/master/plans", { method: "POST", body: JSON.stringify(fd) });
          render();
        } catch (err) {
          hint.textContent = err.message;
          hint.className = "hint error";
        }
      };
    } else if (tab === "dsa-sales") {
      if (!dsaFrom || !dsaTo) {
        dsaFrom = todayYmdIst();
        dsaTo = dsaFrom;
      }
      if (!dsaCode) dsaCode = "0001";
      const data = await api(
        `/api/master/dsa-sales?code=${encodeURIComponent(dsaCode)}&from=${encodeURIComponent(dsaFrom)}&to=${encodeURIComponent(dsaTo)}`,
      );
      const t = data.totals || {};
      const codes = data.codes || [];
      body.innerHTML = masterDesk(
        "Platform",
        "DSA Sales",
        "Invoice-wise sales for shops tagged with a DSA code. Totals use invoice amounts, skip cancelled bills, and net returns.",
        [
          { label: "Total sales", value: money(t.net) },
          { label: "Shops", value: t.shops || 0 },
          { label: "Invoices", value: t.bills || 0 },
          { label: "Cash", value: money(t.cash) },
          { label: "UPI", value: money(t.upi) },
          { label: "Card", value: money(t.card) },
          { label: "Credit", value: money(t.credit) },
        ],
        `<form class="dsa-sales-toolbar" id="dsa-sales-form">
          <label>DSA code
            <input id="dsa-code" name="code" maxlength="32" value="${attr(dsaCode)}" placeholder="e.g. 0001" autocomplete="off" />
          </label>
          <label>From <input id="dsa-from" name="from" type="date" value="${attr(dsaFrom)}" required /></label>
          <label>To <input id="dsa-to" name="to" type="date" value="${attr(dsaTo)}" required /></label>
          <button class="btn primary" type="submit">Show</button>
          <button class="btn" type="button" id="dsa-today">Today</button>
          <button class="btn" type="button" id="dsa-print">Print</button>
          <a class="btn" id="dsa-excel" href="${attr(dsaExcelHref())}">Excel</a>
        </form>
        <div class="dsa-code-chips">${
          codes
            .map(
              (c) =>
                `<button type="button" class="dsa-code-chip${c.code === dsaCode ? " is-on" : ""}" data-dsa-code="${attr(c.code)}"><strong>${attr(c.code)}</strong><span>${Number(c.shops) || 0} shops · ${money(c.net)}</span></button>`,
            )
            .join("") || `<p class="hint">No DSA-tagged shops yet. Code 0001 is ready to use.</p>`
        }</div>
        <div class="master-shop-board dsa-shop-board">${
          (data.shops || []).length
            ? data.shops
                .map(
                  (s) => `<article class="master-shop-card">
              <div class="master-shop-mark" aria-hidden="true">${letterMark(s.name)}</div>
              <div class="master-shop-copy">
                <strong>${attr(s.name)}</strong>
                <span class="master-shop-meta">${attr(s.city || "—")} · DSA ${attr(s.dsa_code || dsaCode)}</span>
                <span class="master-shop-meta">${Number(s.bills) || 0} invoices · ${money(s.net)}</span>
              </div>
              <button class="btn primary" type="button" data-enter="${attr(s.id)}">Open POS</button>
            </article>`,
                )
                .join("")
            : `<div class="item-empty-card"><strong>No shops for DSA ${attr(dsaCode)}</strong><p>Tag a business with this code, then invoices for the selected dates will list here.</p></div>`
        }</div>
        ${masterListToolbar("Invoice, shop, customer…", (data.invoices || []).length)}
        <div class="table-wrap">${
          (data.invoices || []).length
            ? `<table class="master-data data dsa-sales-table">
          <thead><tr>
            <th>Invoice</th><th>Date &amp; Time</th><th>Shop</th><th>Customer</th>
            <th>Payment</th><th>Status</th><th>Subtotal</th><th>Discount</th><th>GST</th><th>Returned</th><th>Amount</th>
          </tr></thead>
          <tbody>${(data.invoices || [])
            .map((o) => {
              const hay = `${o.order_number} ${o.shop_name} ${o.customer_name} ${o.payment_method} ${o.payment_status}`.toLowerCase();
              return `<tr data-row-search="${attr(hay)}">
              <td><strong>${attr(o.order_number || "—")}</strong></td>
              <td>${attr(formatMasterWhen(o.created_at))}</td>
              <td>${attr(o.shop_name || "—")}</td>
              <td>${attr(o.customer_name || "Walk-in")}</td>
              <td>${attr(String(o.payment_method || o.payment_mode || "—").toUpperCase())}</td>
              <td>${dsaPayChip(o.payment_status)}</td>
              <td>${money(o.subtotal)}</td>
              <td>${money(o.discount)}</td>
              <td>${money(o.gst)}</td>
              <td>${Number(o.returned) > 0 ? money(o.returned) : "—"}</td>
              <td><strong>${money(o.net)}</strong></td>
            </tr>`;
            })
            .join("")}</tbody></table>`
            : `<div class="item-empty-card"><strong>No invoices</strong><p>No invoice-wise sales for this DSA code in the selected dates.</p></div>`
        }</div>`,
      );
      bindEnterPosButtons(body);
      bindMasterListFilter(body);
      $("dsa-sales-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        dsaCode = String($("dsa-code")?.value || "0001").trim().toUpperCase() || "0001";
        dsaFrom = $("dsa-from")?.value || todayYmdIst();
        dsaTo = $("dsa-to")?.value || dsaFrom;
        render();
      });
      $("dsa-today")?.addEventListener("click", () => {
        dsaFrom = todayYmdIst();
        dsaTo = dsaFrom;
        render();
      });
      body.querySelectorAll("[data-dsa-code]").forEach((btn) => {
        btn.onclick = () => {
          dsaCode = btn.dataset.dsaCode || "0001";
          render();
        };
      });
      $("dsa-print")?.addEventListener("click", () => window.print());
    } else if (tab === "offer-profit") {
      if (!window.POSOfferProfit?.masterPageHtml) {
        body.innerHTML = `<p class="hint error">Offer profit report did not load. Upload js/offer-profit.js.</p>`;
      } else {
        if (!opFrom || !opTo) {
          const range = window.POSOfferProfit.presetRange(opPreset || "month", todayYmdIst());
          opFrom = range.from;
          opTo = range.to;
        }
        const q = new URLSearchParams({ from: opFrom, to: opTo, preset: opPreset || "custom" });
        if (opBusiness) q.set("business", opBusiness);
        if (opBranch) q.set("branch", opBranch);
        if (opOffer) q.set("offer", opOffer);
        if (opProduct) q.set("product", opProduct);
        if (opCategory) q.set("category", opCategory);
        const data = await api(`/api/master/offer-profit?${q}`);
        body.innerHTML = window.POSOfferProfit.masterPageHtml(data, {
          excel: `/api/master/offer-profit/excel?${q}`,
          pdf: `/api/master/offer-profit/pdf?${q}`,
          product: opProduct,
          category: opCategory,
        });
        const offerSel = $("op-offer");
        if (offerSel && opOffer) offerSel.value = opOffer;
        const readFilters = () => {
          opFrom = $("op-from")?.value || opFrom;
          opTo = $("op-to")?.value || opTo;
          opBusiness = $("op-business")?.value || "";
          opBranch = $("op-branch")?.value || "";
          opOffer = $("op-offer")?.value || "";
          opProduct = $("op-product")?.value || "";
          opCategory = $("op-category")?.value || "";
        };
        $("offer-profit-form")?.addEventListener("submit", (e) => {
          e.preventDefault();
          opPreset = "custom";
          readFilters();
          render();
        });
        body.querySelectorAll("[data-op-preset]").forEach((btn) => {
          btn.onclick = () => {
            opPreset = btn.dataset.opPreset || "custom";
            if (opPreset === "custom") {
              $("op-from")?.focus();
              return;
            }
            const range = window.POSOfferProfit.presetRange(opPreset, todayYmdIst());
            opFrom = range.from;
            opTo = range.to;
            render();
          };
        });
        $("op-print")?.addEventListener("click", () => window.print());
        body.querySelectorAll("[data-print-report]").forEach((btn) => {
          btn.onclick = () => window.print();
        });
      }
    } else if (tab === "analytics") {
      if (!window.POSMasterAnalytics?.render) {
        body.innerHTML = `<p class="hint error">Analytics UI did not load. Upload js/master-analytics.js.</p>`;
      } else {
        await window.POSMasterAnalytics.render(body, analyticsPane, api, {
          setPane: (p) => setMasterTab("analytics", p),
        });
        body.querySelectorAll("[data-open-tab]").forEach((btn) => {
          btn.onclick = () => {
            const next = btn.dataset.openTab;
            if (next) setMasterTab(next);
          };
        });
      }
    } else if (tab === "seo") {
      if (!window.POSMasterSeo?.render) {
        body.innerHTML = `<p class="hint error">SEO UI did not load. Upload js/master-seo.js.</p>`;
      } else {
        await window.POSMasterSeo.render(body, seoPane, api, {
          setPane: (p) => setMasterTab("seo", p),
        });
      }
    } else if (tab === "website") {
      websitePane = resolveWebsitePane(websitePane);
      if (!window.POSMasterLoginPage?.render) await waitMasterUi("POSMasterLoginPage");
      if (!window.POSMasterLoginPage?.render) {
        body.innerHTML = `<p class="hint error">Login Page UI did not load. Upload js/master-login-page.js and js/login-page.js.</p>`;
      } else {
        await window.POSMasterLoginPage.render(body, websitePane, api, {
          setPane: (p) => setMasterTab("website", p),
        });
      }
    } else if (tab === "advance") {
      body.innerHTML = advanceHubHtml();
      bindAdvanceCards(body);
    } else if (tab === "languages") {
      const I = window.POSI18n;
      const remote = await api("/api/master/languages").catch(() => ({ overrides: {} }));
      if (I && remote.overrides) I.setOverrides(remote.overrides);
      const rows = I ? I.coverage() : [];
      const missing = rows.flatMap((r) => (r.percent < 100 ? r.missing.slice(0, 8).map((k) => [r.name, k]) : []));
      body.innerHTML = masterDesk(
        "Platform",
        "Languages",
        "Translation coverage for the India language pack. Missing keys fall back to English — never to the raw key.",
        rows.slice(0, 4).map((r) => ({ label: r.name, value: `${r.percent}%` })),
        `${masterListToolbar("Search language…", rows.length)}
        <div class="table-wrap">${table(
          ["Language", "Native", "Coverage", "Missing"],
          rows.map((r) => [r.name, r.native, `${r.percent}%`, String(r.missing.length)]),
        )}</div>
        <div class="item-composer-actions" style="margin-top:12px">
          <button class="btn" type="button" id="i18n-export">Export catalog</button>
          <label class="btn">Import overrides
            <input id="i18n-import" type="file" accept="application/json,.json" hidden />
          </label>
          <p class="hint" id="i18n-hint"></p>
        </div>
        ${missing.length ? `<h3>Missing sample</h3><div class="table-wrap">${table(["Language", "Key"], missing)}</div>` : ""}`,
      );
      bindMasterListFilter(body);
      $("i18n-export")?.addEventListener("click", () => {
        const blob = new Blob([JSON.stringify({ strings: I?.STRINGS || {}, overrides: remote.overrides || {} }, null, 2)], {
          type: "application/json",
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "atav-i18n.json";
        a.click();
      });
      $("i18n-import")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        const hint = $("i18n-hint");
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          const overrides = parsed.overrides || parsed;
          await api("/api/master/languages", { method: "POST", body: JSON.stringify({ overrides }) });
          if (hint) {
            hint.textContent = "Overrides saved";
            hint.className = "hint ok";
          }
          setMasterTab("languages");
        } catch (err) {
          if (hint) {
            hint.textContent = err.message;
            hint.className = "hint error";
          }
        }
      });
    } else if (tab === "branches") {
      const rows = await api("/api/master/branches");
      body.innerHTML = masterDesk(
        "Advance",
        "Branches",
        "Every shop branch on the platform.",
        [{ label: "Branches", value: rows.length }],
        `${masterListToolbar("Search business or branch…", rows.length)}
        <div class="table-wrap">${table(
          ["Business", "Branch", "Status"],
          rows.map((r) => [r.business_name, r.name, statusChip(r.status)]),
        )}</div>`,
      );
      bindMasterListFilter(body);
    } else if (tab === "devices") {
      const rows = await api("/api/master/devices");
      body.innerHTML = masterDesk(
        "Advance",
        "POS devices",
        "Registered tills and device codes.",
        [{ label: "Devices", value: rows.length }],
        `${masterListToolbar("Search device, shop, or code…", rows.length)}
        <div class="table-wrap">${table(
          ["Business", "Branch", "Device", "Code", "Status"],
          rows.map((r) => [r.business_name, r.branch_name, r.name, r.code, statusChip(r.status)]),
        )}</div>`,
      );
      bindMasterListFilter(body);
    } else if (tab === "alert-log") {
      const data = await api("/api/master/alert-log");
      const rows = Array.isArray(data) ? data : data?.rows || [];
      const recipients = Array.isArray(data?.recipients) && data.recipients.length ? data.recipients : rows;
      body.innerHTML = alertLogPageHtml(rows, recipients);
      bindAlertLogPage(rows);
    } else if (tab === "customers") {
      const data = await api("/api/master/customer-duplicates");
      const shops = data.shops || [];
      const shareOn = Boolean(data.share_enabled);
      body.innerHTML = masterDesk(
        "Advance",
        "Customer duplicates",
        "Review matches inside each shop. Merge keeps invoices, payments, and dues on the primary record. Duplicates are archived, never deleted.",
        [
          { label: "Shops", value: data.summary?.shops || shops.length },
          { label: "Groups", value: data.summary?.groups || 0, warn: Number(data.summary?.groups) > 0 },
          { label: "Extra records", value: data.summary?.extra || 0, warn: Number(data.summary?.extra) > 0 },
        ],
        `<label class="check">Allow cross-shop identity report
          <input id="customer-share" type="checkbox" ${shareOn ? "checked" : ""} />
        </label>
        <p class="hint">Financial data stays per shop. Cross-shop sharing only shows the same mobile / email / GSTIN in more than one business.</p>
        ${shops
          .map((shop) => {
            const groups = shop.groups || [];
            return `<section class="master-customer-shop">
              <h4>${attr(shop.business_name)} · ${attr(shop.business_type || "shop")} · ${groups.length} group${groups.length === 1 ? "" : "s"}</h4>
              ${
                groups.length
                  ? groups
                      .map((g) => {
                        const primary = g.primary_id || g.members?.[0]?.id || "";
                        const losers = (g.members || []).filter((m) => m.id !== primary).map((m) => m.id);
                        return `<article class="customer-dupe-card">
                          <p>${attr((g.reasons || []).join(", ") || "match")} · ${attr(shop.business_name)}</p>
                          <ul>${(g.members || [])
                            .map((m) => `<li>${attr(m.business_name || m.name)} · ${attr(m.mobile || "—")} · ${attr(m.code || "")}${m.id === primary ? " · keep" : ""}</li>`)
                            .join("")}</ul>
                          <button class="btn primary" type="button" data-master-merge-biz="${attr(shop.business_id)}" data-master-merge-primary="${attr(primary)}" data-master-merge-losers="${attr(losers.join(","))}">Authorize merge</button>
                        </article>`;
                      })
                      .join("")
                  : `<p class="hint">No duplicates in this shop.</p>`
              }
            </section>`;
          })
          .join("")}
        ${
          (data.cross_shop || []).length
            ? `<h4>Same identity in more than one shop</h4>${(data.cross_shop || [])
                .map(
                  (g) => `<article class="customer-dupe-card"><p>Shared across ${g.shops} shops</p><ul>${(g.members || [])
                    .map((m) => `<li>${attr(m.business_name)} · ${attr(m.name)} · ${attr(m.mobile || m.email || m.gstin || "")}</li>`)
                    .join("")}</ul></article>`,
                )
                .join("")}`
            : ""
        }`,
      );
      $("customer-share")?.addEventListener("change", async (e) => {
        await api("/api/master/customer-share", { method: "POST", body: JSON.stringify({ enabled: e.target.checked }) });
        render();
      });
      body.querySelectorAll("[data-master-merge-primary]").forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm("Authorize this shop merge? Invoices and dues move to the primary customer. Duplicates are archived, not deleted.")) return;
          await api("/api/master/customer-duplicates/merge", {
            method: "POST",
            body: JSON.stringify({
              business_id: btn.dataset.masterMergeBiz,
              primary_id: btn.dataset.masterMergePrimary,
              loser_ids: String(btn.dataset.masterMergeLosers || "").split(",").filter(Boolean),
            }),
          });
          render();
        };
      });
    } else if (tab === "audit") {
      const rows = await api("/api/master/audit");
      body.innerHTML = masterDesk(
        "Advance",
        "Activity logs",
        "Who changed what across the platform.",
        [{ label: "Rows", value: rows.length }],
        `${masterListToolbar("Search actor, action, or shop…", rows.length)}
        <div class="table-wrap">${table(
          ["When", "Actor", "Action", "Module", "Business", "Order / details"],
          rows.map((r) => [
            formatPlatformTime(r.created_at),
            r.actor_name,
            r.action,
            r.module,
            businessLabel(r),
            auditDetails(r),
          ]),
        )}</div>`,
      );
      bindMasterListFilter(body);
    } else if (tab === "backup" || tab === "alerts") {
      if (tab === "alerts") backupPane = "settings";
      const shops = await api("/api/master/businesses");
      let alerts = {};
      let emailCfg = {
        enabled: "1",
        to: "",
        fallback_to: "pos@atavtelecom.in",
        hours: [6, 10, 14, 18, 22],
        last_slot: "",
        last_error: "",
      };
      if (backupPane === "settings") {
        try {
          alerts = (await api("/api/master/alerts")) || {};
        } catch {
          alerts = {
            from: "pos@atavtelecom.in",
            mail_from: "pos@atavtelecom.in",
            smtp_user: "pos@atavtelecom.in",
            smtp_host: "smtp.hostinger.com",
            smtp_port: "465",
            smtp_enabled: "1",
            mail_from_name: "ATAV POS",
          };
        }
      } else {
        try {
          emailCfg = (await api("/api/master/backup/email")) || emailCfg;
        } catch {
          /* keep defaults */
        }
      }
      const pane = backupPane === "settings" ? "settings" : "backup";
      const activeMsgs = pane === "settings" ? ALERT_DEFS.filter((d) => alerts?.[d.flag] === "1").length : 0;
      body.innerHTML = `<div class="items-desk settings-desk master-desk">
        ${masterHero(
          "Platform",
          pane === "settings" ? "Settings" : "Backup",
          pane === "settings"
            ? "Connect WhatsApp and Hostinger SMTP, then turn each auto-message Active or Inactive. Shops receive WhatsApp on their mobile and email from pos@atavtelecom.in."
            : "Download or restore one shop, or the full platform. A gzipped backup is emailed five times a day at 06:00, 10:00, 14:00, 18:00, and 22:00 IST.",
          pane === "backup"
            ? [
                { label: "Shops", value: shops.length },
                { label: "Email backup", value: emailCfg.enabled === "0" ? "Off" : "5× / day" },
              ]
            : [
                { label: "WhatsApp", value: alerts?.wa_enabled === "1" ? "On" : "Off" },
                { label: "From", value: alerts?.from || alerts?.mail_from || "pos@atavtelecom.in" },
                { label: "Active", value: `${activeMsgs}/${ALERT_DEFS.length}` },
              ],
        )}
        ${backupFamilyTabs(pane)}
        <div class="settings-pane" id="master-pane-backup" ${pane === "backup" ? "" : "hidden"}>
          <div class="master-backup-grid">
            <div class="settings" id="master-backup-card">
              <div class="settings-section backup-panel">
                <h3>Shop backup</h3>
                <p class="section-note">Includes that shop’s items, stock, customers, invoices, purchases, and accounts. Restore replaces current data for the selected shop only.</p>
                <label>Shop
                  <select id="master-backup-shop">
                    <option value="">Select shop</option>
                    ${shops.map((b) => `<option value="${attr(b.id)}">${attr(b.name)}</option>`).join("")}
                  </select>
                </label>
                <div class="backup-actions">
                  <a class="btn primary" id="btn-master-shop-download" href="#">Download shop backup</a>
                  <label class="backup-file-lab">Restore file
                    <input id="master-shop-backup-file" type="file" accept="application/json,.json" />
                  </label>
                  <button class="btn" type="button" id="btn-master-shop-restore">Restore into selected shop</button>
                </div>
                <p class="hint" id="master-shop-backup-hint"></p>
              </div>
            </div>
            <div class="settings">
              <div class="settings-section backup-panel">
                <h3>Platform backup</h3>
                <p class="backup-warn">Full restore overwrites every shop, subscription plan, and master admin. Keep the file private. Sessions are not included, so you stay signed in.</p>
                <div class="backup-actions">
                  <a class="btn primary" id="btn-master-platform-download" href="#">Download platform backup</a>
                  <label class="backup-file-lab">Restore file
                    <input id="master-platform-backup-file" type="file" accept="application/json,.json" />
                  </label>
                  <button class="btn" type="button" id="btn-master-platform-restore">Restore platform backup</button>
                </div>
                <p class="hint" id="master-platform-backup-hint"></p>
              </div>
            </div>
          </div>
          <div class="settings">
            <div class="settings-section backup-panel">
              <h3>Auto backup email</h3>
              <p class="section-note">Emails a gzipped platform backup five times every day (06:00, 10:00, 14:00, 18:00, 22:00 IST). Uses the Hostinger mailbox from Settings.</p>
              <label class="alert-switch">
                <input id="master-backup-email-enabled" type="checkbox" ${emailCfg.enabled === "0" ? "" : "checked"} />
                <span class="alert-switch-ui" aria-hidden="true"></span>
                <span class="alert-switch-label">${emailCfg.enabled === "0" ? "Inactive" : "Active"}</span>
              </label>
              <label>Send to
                <input id="master-backup-email-to" type="email" value="${attr(emailCfg.to || "")}" placeholder="${attr(emailCfg.fallback_to || "pos@atavtelecom.in")}" autocomplete="off" />
              </label>
              <p class="hint" id="master-backup-email-meta">${backupEmailStatusHint(emailCfg)}</p>
              <div class="backup-actions">
                <button class="btn" type="button" id="btn-master-backup-email-save">Save email backup</button>
                <button class="btn primary" type="button" id="btn-master-backup-email-now">Send backup email now</button>
              </div>
              <p class="hint" id="master-backup-email-hint"></p>
            </div>
          </div>
        </div>
        <div class="settings-pane" id="master-pane-settings" ${pane === "settings" ? "" : "hidden"}>
          ${pane === "settings" ? alertsFormHtml(alerts) : ""}
        </div>
      </div>`;
      bindBackupFamilyTabs(body);
      if (pane === "backup") bindMasterBackup(body, shops, emailCfg);
      else {
        bindAlertsForm(alerts);
        if (panelFlash) {
          const alertHint = $("alert-hint");
          if (alertHint) {
            alertHint.textContent = panelFlash;
            alertHint.className = "hint ok";
          }
          panelFlash = "";
        }
      }
    } else if (tab === "automation") {
      const data = await api("/api/master/automation");
      const businesses = await api("/api/master/businesses");
      body.innerHTML = automationDeskHtml(data, businesses);
      bindAutomationDesk(businesses);
    } else if (tab === "notes") {
      const [businesses, settings, campaignPack, contactPack] = await Promise.all([
        api("/api/master/businesses"),
        api("/api/master/settings").catch(() => ({ notifications: [] })),
        api("/api/master/notify-campaigns").catch(() => ({ campaigns: [] })),
        api("/api/master/notify-campaigns/contacts").catch(() => ({ rows: [] })),
      ]);
      const notes = settings.notifications || [];
      const campaigns = campaignPack.campaigns || [];
      const contacts = contactPack.rows || [];
      body.innerHTML = `<div class="items-desk master-desk">
        ${masterHero("Platform", "Messages", "Post a dashboard notice, or send one campaign through the in-app bell, browser push, and WhatsApp. WhatsApp uses the connection saved in Settings.", [
          { label: "Notices", value: notes.length },
          { label: "Campaigns", value: campaigns.length },
          { label: "Contact issues", value: contacts.length, warn: contacts.length > 0 },
        ])}
        ${backupFamilyTabs("notes")}
        <div class="items-split">
          <form class="settings item-composer" id="note-form">
            <div class="item-composer-top">
              <p class="item-mode">New notification</p>
              <p class="item-composer-note">Choose one shop or all businesses. Optional image prints on the dashboard card.</p>
            </div>
            <fieldset class="item-block">
              <legend>Message</legend>
              <label class="full">Send to
                <select name="business_id">
                  <option value="">All businesses</option>
                  ${businesses.map((b) => `<option value="${attr(b.id)}">${attr(b.name)}</option>`).join("")}
                </select>
              </label>
              <label class="full">Title <input name="title" required maxlength="180" placeholder="Holiday hours" /></label>
              <label class="full">Language
                <select name="locale">
                  <option value="">All languages</option>
                  ${
                    window.POSI18n
                      ? window.POSI18n.LOCALES.map((l) => `<option value="${attr(l.code)}">${attr(l.native === l.name ? l.name : `${l.native} ${l.name}`)}</option>`).join("")
                      : `<option value="en">English</option>`
                  }
                </select>
              </label>
              <label class="full">Body <textarea name="body" rows="4" maxlength="2000" placeholder="What shops should see…"></textarea></label>
            </fieldset>
            <fieldset class="item-block">
              <legend>Image</legend>
              <div class="logo-row full">
                <div class="logo-preview-frame item-image-frame">
                  <img id="note-image-preview" class="logo-preview" alt="Notification image" hidden />
                </div>
                <div class="logo-controls">
                  <div class="logo-pick-row">
                    <input id="note-image" name="note-image" class="logo-file-input" type="file" accept="image/png,image/jpeg" />
                    <label class="btn logo-pick" for="note-image">Choose image</label>
                    <button class="btn" type="button" id="note-image-clear" hidden>Remove</button>
                  </div>
                </div>
              </div>
            </fieldset>
            <div class="item-composer-actions">
              <button class="btn primary" type="submit">Send notification</button>
              <p class="hint" id="note-hint"></p>
            </div>
          </form>
          <aside class="items-library">
            <div class="items-library-head">
              <h4>Recent</h4>
            </div>
            <div class="items-library-list">${
              notes.length
                ? notes
                    .map(
                      (n) =>
                        `<article class="report-card item-card platform-notice">
                          <div class="item-card-copy">
                            <strong>${attr(n.title || "Notice")}</strong>
                            <span>${attr(n.body || "")}</span>
                            <em class="notice-when">${attr(n.created_at ? new Date(n.created_at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "")}</em>
                          </div>
                          ${n.image_url ? `<img class="notice-thumb" src="${attr(n.image_url)}" alt="" />` : ""}
                        </article>`,
                    )
                    .join("")
                : `<div class="item-empty-card"><strong>No notifications yet</strong><p>Send the first update from the left.</p></div>`
            }</div>
          </aside>
        </div>
        ${notifyCampaignHtml(businesses, campaigns, contacts)}
      </div>`;
      bindBackupFamilyTabs(body);
      bindNotifyCampaigns();
      let noteImage = "";
      const preview = $("note-image-preview");
      const clearBtn = $("note-image-clear");
      const paintNoteImage = () => {
        if (preview) {
          preview.src = noteImage || "";
          preview.hidden = !noteImage;
        }
        if (clearBtn) clearBtn.hidden = !noteImage;
      };
      $("note-image")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          noteImage = await readLogo(file, 640);
          paintNoteImage();
        } catch (err) {
          $("note-hint").textContent = err.message;
          $("note-hint").className = "hint error";
        }
      });
      clearBtn?.addEventListener("click", () => {
        noteImage = "";
        if ($("note-image")) $("note-image").value = "";
        paintNoteImage();
      });
      $("note-form").onsubmit = async (e) => {
        e.preventDefault();
        const hint = $("note-hint");
        const fd = Object.fromEntries(new FormData(e.target).entries());
        if (!fd.business_id) delete fd.business_id;
        delete fd["note-image"];
        if (noteImage) fd.image_url = noteImage;
        hint.className = "hint";
        hint.textContent = "Sending…";
        try {
          const out = await api("/api/master/notifications", { method: "POST", body: JSON.stringify(fd) });
          panelFlash = summarizeNoticeDelivery(out.delivery);
          render();
        } catch (err) {
          hint.textContent = err.message;
          hint.className = "hint error";
        }
      };
      if (panelFlash) {
        const noteHint = $("note-hint");
        if (noteHint) {
          noteHint.textContent = panelFlash;
          noteHint.className = "hint ok";
        }
        panelFlash = "";
      }
    } else if (tab === "managers") {
      const [managers, shops] = await Promise.all([
        api("/api/master/account-managers"),
        api("/api/master/businesses"),
      ]);
      const activeN = managers.filter((m) => m.status !== "inactive").length;
      const assignedN = shops.filter((b) => b.account_manager_id).length;
      body.innerHTML = `<div class="items-desk master-desk">
        ${masterHero("Platform", "Account managers", "Add support staff, then assign each shop. That person is who the shop sees on Support.", [
          { label: "Managers", value: managers.length },
          { label: "Active", value: activeN },
          { label: "Shops assigned", value: assignedN },
          { label: "Unassigned shops", value: shops.length - assignedN, warn: shops.length - assignedN > 0 },
        ])}
        <div class="items-split">
          <div class="master-compose">
            <form class="settings item-composer" id="am-form">
              <div class="item-composer-top">
                <p class="item-mode" id="am-title">Add account manager</p>
                <p class="item-composer-note">Name and mobile are shown to assigned shops for support.</p>
              </div>
              <input type="hidden" name="manager_id" />
              <fieldset class="item-block">
                <legend>Contact</legend>
                <label class="full">Name *
                  <input name="name" required maxlength="120" />
                </label>
                <label>Mobile *
                  <input name="mobile" type="tel" required inputmode="numeric" maxlength="15" placeholder="10-digit mobile" />
                </label>
                <label>Email
                  <input name="email" type="email" maxlength="160" />
                </label>
                <label>Status
                  <select name="status">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
                <label class="full">Notes
                  <input name="notes" maxlength="200" placeholder="Optional" />
                </label>
              </fieldset>
              <div class="item-composer-actions">
                <button class="btn primary" type="submit" id="am-save">Save manager</button>
                <button class="btn" type="button" id="am-cancel" hidden>Cancel edit</button>
                <p class="hint" id="am-hint"></p>
              </div>
            </form>
          </div>
          <aside class="items-library">
            <div class="items-library-head">
              <h4>Managers</h4>
              <input id="am-search" type="search" placeholder="Search name or mobile…" autocomplete="off" />
            </div>
            <div class="items-library-list">${managers
              .map((m) => {
                const hay = `${m.name || ""} ${m.mobile || ""} ${m.email || ""}`.toLowerCase();
                const assigned = m.businesses || [];
                const assignOpts = shops
                  .filter((b) => b.account_manager_id !== m.id)
                  .map((b) => `<option value="${attr(b.id)}">${attr(b.name)}</option>`)
                  .join("");
                return `<article class="report-card item-card" data-am-card data-am-search="${attr(hay)}">
                  <div class="item-card-head">
                    <span class="item-thumb-empty" aria-hidden="true">${attr(letterMark(m.name))}</span>
                    <div class="item-card-copy">
                      <strong>${attr(m.name)}</strong>
                      <span>${attr(m.mobile || "—")}${m.email ? ` · ${attr(m.email)}` : ""}</span>
                    </div>
                    ${statusChip(m.status)}
                  </div>
                  <div class="item-card-meta">
                    <span class="item-chip">${assigned.length} shop${assigned.length === 1 ? "" : "s"}</span>
                    ${assigned.map((b) => `<span class="item-chip">${attr(b.name)}</span>`).join("")}
                  </div>
                  <div class="item-card-foot">
                    <div class="item-card-actions">
                      <button class="btn" type="button" data-edit-am="${attr(m.id)}">Edit</button>
                      ${m.status !== "inactive" && assignOpts ? `<label class="item-chip">Assign
                        <select data-assign-am="${attr(m.id)}"><option value="">Select shop…</option>${assignOpts}</select>
                      </label>` : ""}
                      ${assigned
                        .map(
                          (b) =>
                            `<button class="btn" type="button" data-unassign-shop="${attr(b.id)}">Remove ${attr(b.name)}</button>`,
                        )
                        .join("")}
                      <button class="btn danger" type="button" data-del-am="${attr(m.id)}">Delete</button>
                    </div>
                  </div>
                </article>`;
              })
              .join("") || `<div class="item-empty-card"><strong>No account managers yet</strong><p>Add the first support person on the left.</p></div>`}
            </div>
          </aside>
        </div>
      </div>`;
      $("am-search")?.addEventListener("input", () => {
        const q = String($("am-search").value || "").trim().toLowerCase();
        body.querySelectorAll("[data-am-card]").forEach((el) => {
          el.hidden = Boolean(q) && !String(el.dataset.amSearch || "").includes(q);
        });
      });
      const form = $("am-form");
      const hint = $("am-hint");
      function fillManager(m) {
        form.manager_id.value = m?.id || "";
        form.name.value = m?.name || "";
        form.mobile.value = m?.mobile || "";
        form.email.value = m?.email || "";
        form.notes.value = m?.notes || "";
        form.status.value = m?.status === "inactive" ? "inactive" : "active";
        $("am-title").textContent = m ? "Edit account manager" : "Add account manager";
        $("am-save").textContent = m ? "Update manager" : "Save manager";
        $("am-cancel").hidden = !m;
        hint.className = "hint";
        hint.textContent = m ? `Editing ${m.name}` : "";
        form.scrollIntoView({ block: "start" });
      }
      $("am-cancel").onclick = () => fillManager(null);
      body.querySelectorAll("[data-edit-am]").forEach((btn) => {
        btn.onclick = () => fillManager(managers.find((m) => m.id === btn.dataset.editAm));
      });
      body.querySelectorAll("[data-del-am]").forEach((btn) => {
        btn.onclick = async () => {
          const m = managers.find((row) => row.id === btn.dataset.delAm);
          if (!confirm(`Delete ${m?.name || "this account manager"}? Assigned shops will use the platform helpline.`)) return;
          await api(`/api/master/account-managers/${btn.dataset.delAm}`, { method: "DELETE" });
          panelFlash = "Account manager removed";
          render();
        };
      });
      body.querySelectorAll("[data-assign-am]").forEach((sel) => {
        sel.onchange = async () => {
          const shopId = sel.value;
          if (!shopId) return;
          await api(`/api/master/businesses/${shopId}/account-manager`, {
            method: "POST",
            body: JSON.stringify({ account_manager_id: sel.dataset.assignAm }),
          });
          panelFlash = "Shop assigned";
          render();
        };
      });
      body.querySelectorAll("[data-unassign-shop]").forEach((btn) => {
        btn.onclick = async () => {
          await api(`/api/master/businesses/${btn.dataset.unassignShop}/account-manager`, {
            method: "POST",
            body: JSON.stringify({ account_manager_id: "" }),
          });
          panelFlash = "Shop unassigned";
          render();
        };
      });
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(form).entries());
        const id = fd.manager_id;
        delete fd.manager_id;
        hint.className = "hint";
        hint.textContent = "Saving…";
        try {
          if (id) await api(`/api/master/account-managers/${id}`, { method: "PUT", body: JSON.stringify(fd) });
          else await api("/api/master/account-managers", { method: "POST", body: JSON.stringify(fd) });
          panelFlash = "Account manager saved";
          render();
        } catch (err) {
          hint.textContent = err.message;
          hint.className = "hint error";
        }
      };
      if (panelFlash) {
        hint.textContent = panelFlash;
        hint.className = "hint ok";
        panelFlash = "";
      }
    } else if (tab === "profile") {
      const data = await api("/api/master/profile");
      const profile = data.profile || {};
      paintMasterIdentity(profile);
      const place = masterProfilePlace(profile);
      body.innerHTML = masterDesk(
        "Account",
        "My profile",
        "This is the Master Admin account. Save your name and address, change the password, and set the clock and language for this desk.",
        [
          { label: "Name", value: attr(profile.name || "—") },
          { label: "Email", value: attr(profile.email || "—") },
          { label: "Mobile", value: attr(profile.mobile || "—") },
        ],
        `<form class="settings item-composer master-profile-form" id="master-profile-form" autocomplete="off">
          <div class="item-composer-top">
            <p class="item-mode">${attr(profile.company || "ATAV POS")}</p>
            <p class="item-composer-note">${place ? attr(place) : "Add a full address so support and bills know where this account sits."}</p>
          </div>
          <fieldset class="item-block">
            <legend>Profile</legend>
            <label>Name <input name="name" required maxlength="120" value="${attr(profile.name)}" autocomplete="name" /></label>
            <label>Designation <input name="designation" maxlength="80" value="${attr(profile.designation)}" placeholder="Platform owner" /></label>
            <label>Email <input name="email" type="email" required maxlength="160" value="${attr(profile.email)}" autocomplete="username" /></label>
            <label>Mobile <input name="mobile" type="tel" inputmode="numeric" maxlength="15" value="${attr(profile.mobile)}" placeholder="10-digit mobile" /></label>
            <label class="full">Company <input name="company" maxlength="120" value="${attr(profile.company)}" placeholder="ATAV Telecom" autocomplete="organization" /></label>
          </fieldset>
          <fieldset class="item-block">
            <legend>Address</legend>
            <label class="full">Full address <textarea name="address" rows="2" maxlength="500" placeholder="Street, area, PIN">${attr(profile.address)}</textarea></label>
            <label>City <input name="city" maxlength="80" value="${attr(profile.city)}" autocomplete="address-level2" /></label>
            <label>District <input name="district" maxlength="80" value="${attr(profile.district)}" /></label>
            <label>State <select name="state">${selectOptions(IN_STATES, profile.state, "Select state")}</select></label>
          </fieldset>
          <fieldset class="item-block">
            <legend>More settings</legend>
            <label>Timezone <select name="timezone">${selectOptions(MASTER_ZONES, profile.timezone || "Asia/Kolkata")}</select></label>
            <label>Language <select name="locale">${selectOptions(MASTER_LOCALES, profile.locale || "en")}</select></label>
          </fieldset>
          <div class="item-composer-actions">
            <button class="btn primary" type="submit">Save profile</button>
            <p class="hint" id="master-profile-hint" role="status"></p>
          </div>
        </form>
        <form class="settings item-composer master-profile-form" id="master-password-form" autocomplete="off">
          <div class="item-composer-top">
            <p class="item-mode">Change password</p>
            <p class="item-composer-note">Use the password you sign in with. The new one must be at least 8 characters.</p>
          </div>
          <fieldset class="item-block">
            <legend>Password</legend>
            <label class="full">Current password <input name="current" type="password" autocomplete="current-password" required /></label>
            <label>New password <input name="next" type="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters" /></label>
            <label>Confirm new password <input name="confirm" type="password" autocomplete="new-password" minlength="8" required /></label>
          </fieldset>
          <div class="item-composer-actions">
            <button class="btn primary" type="submit">Save password</button>
            <p class="hint" id="master-password-hint" role="status"></p>
          </div>
        </form>`,
      );
      const profileForm = $("master-profile-form");
      profileForm.onsubmit = async (e) => {
        e.preventDefault();
        const hint = $("master-profile-hint");
        const fields = Object.fromEntries(new FormData(profileForm).entries());
        if (hint) {
          hint.className = "hint";
          hint.textContent = "Saving…";
        }
        try {
          const saved = await api("/api/master/profile", { method: "PUT", body: JSON.stringify(fields) });
          paintMasterIdentity(saved.profile);
          const remembered = localStorage.getItem("pos_remember_master");
          if (remembered && profile.email && remembered.toLowerCase() === String(profile.email).toLowerCase()) {
            localStorage.setItem("pos_remember_master", saved.profile?.email || fields.email);
          }
          if (hint) {
            hint.textContent = saved.message || "Profile saved.";
            hint.className = "hint ok";
          }
        } catch (err) {
          if (hint) {
            hint.textContent = err.message;
            hint.className = "hint error";
          }
        }
      };
      const passwordForm = $("master-password-form");
      passwordForm.onsubmit = async (e) => {
        e.preventDefault();
        const hint = $("master-password-hint");
        const fields = Object.fromEntries(new FormData(passwordForm).entries());
        if (String(fields.next || "").length < 8) {
          if (hint) {
            hint.textContent = "Password must be 8+ characters";
            hint.className = "hint error";
          }
          return;
        }
        if (fields.next !== fields.confirm) {
          if (hint) {
            hint.textContent = "New password and confirm password do not match.";
            hint.className = "hint error";
          }
          return;
        }
        if (hint) {
          hint.className = "hint";
          hint.textContent = "Saving password…";
        }
        try {
          const saved = await api("/api/master/profile/password", { method: "POST", body: JSON.stringify(fields) });
          passwordForm.reset();
          if (hint) {
            hint.textContent = saved.message || "Password saved.";
            hint.className = "hint ok";
          }
        } catch (err) {
          if (hint) {
            hint.textContent = err.message;
            hint.className = "hint error";
          }
        }
      };
    } else if (tab === "tickets") {
      await renderMasterTickets(body);
    } else if (tab === "chat") {
      await renderMasterChat(body);
    } else if (tab === "support") {
      const s = await api("/api/master/support");
      body.innerHTML = masterDesk(
        "People",
        "Support helpline",
        "The sign-in screen always uses this platform helpline. Assigned shops see their account manager on Support instead; shops without one see this number.",
        [],
        `<div class="support-admin">
        <div>
          <form class="settings settings-page" id="support-form">
            <div class="settings-section">
              <h3>Helpline</h3>
              <p class="section-note">Fallback contact when a shop has no account manager, or the manager is inactive.</p>
              <div class="settings-grid">
                <label>Support phone <input name="support_phone" required value="${attr(s.support_phone)}" placeholder="9876543210" /></label>
                <label>Support email <input name="support_email" type="email" value="${attr(s.support_email)}" placeholder="support@example.com" /></label>
              </div>
            </div>
            <div class="settings-actions">
              <button class="btn primary" type="submit">Save helpline</button>
              <p class="hint" id="support-save-hint"></p>
            </div>
          </form>
        </div>
        <aside>
          <p class="support-preview-label">Shop preview</p>
          <div class="support-page" id="support-preview"></div>
        </aside>
      </div>`,
      );
      const form = $("support-form");
      const paintPreview = () => {
        const preview = $("support-preview");
        if (!preview || !window.SupportPage?.pageHtml) return;
        const fd = Object.fromEntries(new FormData(form).entries());
        preview.innerHTML = SupportPage.pageHtml(fd, {}, { compact: true });
      };
      paintPreview();
      form.addEventListener("input", paintPreview);
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target).entries());
        await api("/api/master/support", { method: "POST", body: JSON.stringify(fd) });
        document.getElementById("support-save-hint").textContent = "Saved. All shops will see this helpline.";
        document.getElementById("support-save-hint").className = "hint ok";
        paintPreview();
      };
    }
  } catch (err) {
    body.innerHTML = `<p class="hint error">${err.message}</p>`;
  }
}

const NOTIFY_TEMPLATES = {
  feature:
    "Hello {{owner_name}},\n\nGreetings from ATAV POS!\n\nWe have introduced exciting new features to improve your business operations.\n\nLogin to your ATAV POS account and explore the latest updates.\n\nThank you,\nTeam ATAV Telecom.",
  renewal:
    "Hello {{owner_name}},\n\nYour ATAV POS plan {{subscription_plan}} for {{business_name}} is due on {{expiry_date}}.\n\nRenew from your account so billing stays uninterrupted.\n\nThank you,\nTeam ATAV Telecom.",
};

const NOTIFY_AUDIENCES = [
  ["all", "All registered business owners"],
  ["selected", "Selected businesses"],
  ["one", "One business owner"],
  ["restaurant", "Restaurant owners"],
  ["retail", "Retail business owners"],
  ["garment", "Garment business owners"],
  ["pharmacy", "Pharmacy owners"],
  ["cafe", "Cafe owners"],
  ["salon", "Salon owners"],
  ["active", "Active subscription users"],
  ["expired", "Expired subscription users"],
  ["category", "Selected business category"],
];

function notifyWhen(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function notifyNum(counts, channel, key) {
  return Number(counts?.[channel]?.[key] || 0);
}

function notifyCampaignCard(row) {
  const counts = row.counts || {};
  const id = String(row.id || "");
  const total = Number(counts.total || 0);
  const open = row.status === "sending" || row.status === "scheduled";
  return `<article class="report-card item-card">
    <div class="item-card-copy">
      <strong>${attr(row.name || row.title || "Campaign")}</strong>
      <span>${attr(String(row.body || "").replace(/\s+/g, " ").slice(0, 180))}</span>
      <em class="notice-when">${attr(id.slice(0, 8))} · ${attr(row.status || "")} · ${attr(notifyWhen(row.created_at))}</em>
      <span>Recipients ${total}. WhatsApp sent ${notifyNum(counts, "whatsapp", "sent")}, delivered ${notifyNum(counts, "whatsapp", "delivered")}, read ${notifyNum(counts, "whatsapp", "read")}, failed ${notifyNum(counts, "whatsapp", "failed")}, pending ${notifyNum(counts, "whatsapp", "pending")}. In-app sent ${notifyNum(counts, "in_app", "sent")} / read ${notifyNum(counts, "in_app", "read")}. Browser push sent ${notifyNum(counts, "push", "sent")} / failed ${notifyNum(counts, "push", "failed")}.</span>
    </div>
    <div class="backup-actions">
      <button class="btn" type="button" data-wa-act="view" data-wa-id="${attr(id)}">View campaign</button>
      <button class="btn" type="button" data-wa-act="recipients" data-wa-id="${attr(id)}">View recipients</button>
      <button class="btn" type="button" data-wa-act="retry" data-wa-id="${attr(id)}">Retry failed</button>
      <a class="btn" href="${attr(typeof posUrl === "function" ? posUrl(`/api/master/notify-campaigns/${encodeURIComponent(id)}/export`) : `/api/master/notify-campaigns/${encodeURIComponent(id)}/export`)}">Export report</a>
      ${open ? `<button class="btn" type="button" data-wa-act="cancel" data-wa-id="${attr(id)}">Cancel pending</button>` : ""}
    </div>
  </article>`;
}

function automationDeskHtml(data, businesses) {
  const counts = data?.counts || {};
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  const queue = Array.isArray(data?.queue) ? data.queue : [];
  const shopOptions = (Array.isArray(businesses) ? businesses : [])
    .map((biz) => `<option value="${attr(biz.id)}">${attr(biz.name || biz.id)}</option>`)
    .join("");
  const rows = jobs
    .map((job) => {
      const on = Number(job.enabled) === 1;
      const next = job.job_key === "low_stock"
        ? "Every 30 minutes"
        : job.job_key === "overdue"
          ? "11:00 IST"
          : job.job_key === "collections"
            ? "21:15 IST"
            : job.job_key === "eod"
              ? "Shop closing time"
              : job.schedule || "21:00 IST";
      return `<tr>
        <td>${attr(job.name || job.job_key)}</td>
        <td>${attr(job.schedule || "")}</td>
        <td>${attr(job.last_run_at || "—")}</td>
        <td>${attr(next)}</td>
        <td>${attr(job.last_status || "pending")}</td>
        <td>
          <button class="btn" type="button" data-auto-toggle="${attr(job.job_key)}" data-enabled="${on ? "0" : "1"}">${on ? "Disable" : "Enable"}</button>
          <button class="btn" type="button" data-auto-run="${attr(job.job_key)}">Run now</button>
        </td>
      </tr>`;
    })
    .join("");
  const logs = queue
    .map(
      (row) =>
        `<article class="report-card item-card"><strong>${attr(row.title || row.job_key)}</strong><span>${attr(row.business_id)} · ${attr(row.channel)} · ${attr(row.status)}</span><span>${attr(row.last_error || row.provider_note || "")}</span></article>`,
    )
    .join("");
  return `<div class="items-desk master-desk" id="automation-desk">
    ${masterHero("Platform", "Automation", "Scheduled reports run from PHP. WhatsApp uses the connection already saved in Settings. Each shop report goes only to that business owner's WhatsApp.", [
      { label: "Scheduled", value: counts.scheduled || jobs.length },
      { label: "Enabled", value: counts.enabled || 0 },
      { label: "Pending", value: counts.pending || 0 },
      { label: "Sent", value: counts.sent || 0 },
      { label: "Failed", value: counts.failed || 0 },
    ])}
    <p class="section-note">Low stock every 30 minutes. Overdue reminders at 11:00 IST. Daily sales at 21:00 or the shop report time. Collections at 21:15 IST. Day-end at each shop's closing time. A report is queued only for shops that turned it on. Run now with a shop selected sends that one shop. Shop reports go to the business owner's WhatsApp, not the platform number. Shops with a report on: ${Number(data?.shopsOn) || 0}.</p>
    <form id="auto-test-form" class="item-composer">
      <label><input type="checkbox" name="test_mode" ${data?.testMode !== false ? "checked" : ""} /> Test mode</label>
      <label>Test WhatsApp number <input name="test_number" value="${attr(data?.testNumber || "")}" placeholder="10-digit mobile" /></label>
      <label>Shop
        <select name="business_id"><option value="">Shops that turned this report on</option>${shopOptions}</select>
      </label>
      <button class="btn primary" type="submit">Save test settings</button>
      <button class="btn" type="button" id="auto-retry">Retry failed</button>
    </form>
    <p id="auto-hint" class="hint${window.__autoFlash ? (window.__autoFlashKind === "error" ? " error" : " ok") : ""}">${attr(window.__autoFlash || "")}</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Job</th><th>Schedule</th><th>Last run</th><th>Next run</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6">No jobs yet. Open this page again after the first cron tick.</td></tr>`}</tbody>
    </table></div>
    <h3>Recent queue</h3>
    <div class="item-list">${logs || `<p class="hint">No messages queued.</p>`}</div>
    <p class="hint">Cron URL: /api/cron/ every 5 minutes. Shop traffic to /api/health also ticks the queue. Last run ${attr(counts.lastRun || "—")}.</p>
  </div>`;
}

function bindAutomationDesk() {
  const root = $("automation-desk");
  if (!root) return;
  const hint = $("auto-hint");
  window.__autoFlash = "";
  window.__autoFlashKind = "";
  const say = (text, kind) => {
    window.__autoFlash = text || "";
    window.__autoFlashKind = kind || "";
    if (!hint) return;
    hint.textContent = text;
    hint.className = kind ? `hint ${kind}` : "hint";
  };
  const form = $("auto-test-form");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    try {
      await api("/api/master/automation", {
        method: "POST",
        body: JSON.stringify({
          test_mode: data.get("test_mode") ? 1 : 0,
          test_number: String(data.get("test_number") || ""),
          business_id: String(data.get("business_id") || ""),
        }),
      });
      say("Test settings saved.", "ok");
      setMasterTab("automation");
    } catch (err) {
      say(err.message, "error");
    }
  });
  root.addEventListener("click", async (event) => {
    const toggle = event.target.closest("[data-auto-toggle]");
    const run = event.target.closest("[data-auto-run]");
    const biz = String(new FormData(form || undefined).get("business_id") || "");
    try {
      if (toggle) {
        await api("/api/master/automation", {
          method: "POST",
          body: JSON.stringify({ job: toggle.dataset.autoToggle, enabled: toggle.dataset.enabled === "1" ? 1 : 0, business_id: biz }),
        });
        say(toggle.dataset.enabled === "1" ? "Job enabled." : "Job disabled.", "ok");
        setMasterTab("automation");
      } else if (run) {
        say("Running one batch…");
        const out = await api("/api/master/automation/run", {
          method: "POST",
          body: JSON.stringify({ job: run.dataset.autoRun, business_id: biz }),
        });
        if (out.scope === "owner") {
          say(
            out.sent
              ? `WhatsApp sent to the business owner. Sent ${out.sent}.`
              : `WhatsApp was not delivered to the business owner. ${out.lastError || "Sent 0."}`,
            out.sent ? "ok" : "error",
          );
        } else {
          const scope = out.scope === "one-shop" ? "the selected shop" : "shops that turned this report on";
          const why = out.lastError ? ` ${out.lastError}` : "";
          say(`Queued ${out.enqueued || 0} for ${scope}. Sent ${out.sent || 0}. Removed ${out.dropped || 0} from shops that had it off. Test mode ${out.testMode ? "on" : "off"}.${why}`, out.sent || !out.lastError ? "ok" : "error");
        }
        setMasterTab("automation");
      }
    } catch (err) {
      say(err.message, "error");
    }
  });
  $("auto-retry")?.addEventListener("click", async () => {
    try {
      const out = await api("/api/master/automation/retry", { method: "POST", body: "{}" });
      say(`Retry sent ${out.sent || 0}, failed ${out.failed || 0}.`, "ok");
      setMasterTab("automation");
    } catch (err) {
      say(err.message, "error");
    }
  });
}

function notifyCampaignHtml(businesses, campaigns, contacts) {
  const shops = Array.isArray(businesses) ? businesses : [];
  const history = Array.isArray(campaigns) ? campaigns : [];
  const issues = Array.isArray(contacts) ? contacts : [];
  return `<div class="settings" id="wa-campaign-desk">
    <div class="settings-section">
      <h3>WhatsApp campaign</h3>
      <p class="section-note">Send through the WhatsApp connection already saved in Settings. Marketing messages go only to owners with consent. An accepted API reply is recorded as Sent, not Delivered.</p>
      <form class="item-composer" id="wa-campaign-form">
        <fieldset class="item-block">
          <legend>Message</legend>
          <label class="full">Campaign name <input name="name" maxlength="180" placeholder="October feature update" /></label>
          <label class="full">Message title <input name="title" required maxlength="180" placeholder="New ATAV POS features" /></label>
          <label class="full">Message template
            <select id="wa-template" name="template_key">
              <option value="">Custom message</option>
              <option value="feature">New features</option>
              <option value="renewal">Plan renewal</option>
            </select>
          </label>
          <label class="full">WhatsApp message
            <textarea id="wa-body" name="body" rows="8" maxlength="2000" required placeholder="Hello {{owner_name}}"></textarea>
          </label>
          <p class="hint">Variables: {{business_name}} {{owner_name}} {{mobile_number}} {{subscription_plan}} {{expiry_date}}</p>
        </fieldset>
        <fieldset class="item-block">
          <legend>Audience and channels</legend>
          <label class="full">Target audience
            <select id="wa-audience" name="audience">
              ${NOTIFY_AUDIENCES.map(([value, label]) => `<option value="${attr(value)}">${attr(label)}</option>`).join("")}
            </select>
          </label>
          <label class="full" id="wa-biz-pick" hidden>Businesses
            <select id="wa-biz-ids" multiple size="6">
              ${shops.map((b) => `<option value="${attr(b.id)}">${attr(b.name)} · ${attr(b.owner_name || "Owner")} · ${attr(b.mobile || "no mobile")}</option>`).join("")}
            </select>
          </label>
          <label class="full" id="wa-category-pick" hidden>Category
            <input id="wa-category" name="category" maxlength="80" placeholder="pharmacy" list="wa-cat-list" />
            <datalist id="wa-cat-list">
              ${[...new Set(shops.flatMap((b) => [b.category, b.business_type].filter(Boolean)))].map((c) => `<option value="${attr(c)}"></option>`).join("")}
            </datalist>
          </label>
          <label class="full">Channels
            <select id="wa-channel-mode" name="channel_mode">
              <option value="all">All channels</option>
              <option value="whatsapp">WhatsApp only</option>
              <option value="in_app">In-app only</option>
              <option value="push">Browser push only</option>
              <option value="custom">Choose channels</option>
            </select>
          </label>
          <div id="wa-channel-custom" hidden>
            <label><input type="checkbox" name="ch_in_app" checked /> In-app notification</label>
            <label><input type="checkbox" name="ch_push" checked /> Browser push</label>
            <label><input type="checkbox" name="ch_whatsapp" checked /> WhatsApp message</label>
          </div>
        </fieldset>
        <fieldset class="item-block">
          <legend>Optional extras</legend>
          <label class="full">Image
            <input id="wa-campaign-image" type="file" accept="image/png,image/jpeg" />
          </label>
          <label class="full">Document link <input name="document_url" type="url" placeholder="https://" /></label>
          <label class="full">Website link <input name="link_url" type="url" placeholder="https://pos.atavtelecom.in" /></label>
          <label><input type="radio" name="when" value="now" checked /> Send now</label>
          <label><input type="radio" name="when" value="later" /> Schedule message</label>
          <label class="full" id="wa-schedule-pick" hidden>Schedule (IST)
            <input id="wa-schedule" type="datetime-local" />
          </label>
        </fieldset>
        <div class="item-composer-actions">
          <button class="btn" type="button" id="wa-preview">Preview WhatsApp message</button>
          <button class="btn primary" type="button" id="wa-confirm" disabled>Confirm sending</button>
          <p class="hint" id="wa-campaign-hint"></p>
        </div>
        <pre id="wa-preview-text" class="section-note" hidden></pre>
      </form>
    </div>
    <div class="settings-section">
      <h3>Campaign history</h3>
      <p class="section-note">Delivered and read update only when the provider reports them. Pending browser push waits until the shop opens ATAV POS.</p>
      <div id="wa-history">${history.length ? history.map(notifyCampaignCard).join("") : `<div class="item-empty-card"><strong>No campaigns yet</strong><p>Preview a message, then confirm sending.</p></div>`}</div>
      <div id="wa-campaign-detail"></div>
    </div>
    <div class="settings-section">
      <h3>Owner mobile numbers</h3>
      <p class="section-note">Country code +91. Messages are not sent to missing, invalid, duplicate, or opted-out numbers. Consent starts off until you record it.</p>
      <label class="full">Find a shop <input id="wa-contact-search" type="search" placeholder="Name or mobile" /></label>
      <div id="wa-contacts">${issues.length ? issues.map(notifyContactCard).join("") : `<div class="item-empty-card"><strong>No contact issues</strong><p>Every listed owner has a valid mobile and WhatsApp consent.</p></div>`}</div>
    </div>
  </div>`;
}

function notifyContactCard(row) {
  return `<form class="report-card item-card" data-wa-contact="${attr(row.id)}" data-wa-find="${attr(`${row.name || ""} ${row.owner_name || ""} ${row.mobile || ""}`.toLowerCase())}">
    <div class="item-card-copy">
      <strong>${attr(row.name || "Business")}</strong>
      <span>${attr(row.issue || (row.whatsapp_opt_out ? "opted out" : "consent not recorded"))}${row.normalized ? ` · ${attr(row.normalized)}` : ""}</span>
    </div>
    <label>Owner name <input name="owner_name" maxlength="180" value="${attr(row.owner_name || "")}" /></label>
    <label>Mobile <input name="mobile" inputmode="numeric" maxlength="15" value="${attr(row.mobile || "")}" placeholder="10-digit mobile" /></label>
    <label><input type="checkbox" name="whatsapp_consent" ${row.whatsapp_consent ? "checked" : ""} /> WhatsApp consent</label>
    <label><input type="checkbox" name="whatsapp_opt_out" ${row.whatsapp_opt_out ? "checked" : ""} /> Opted out</label>
    <button class="btn" type="submit">Save contact</button>
  </form>`;
}

function readNotifyCampaign(image) {
  const form = $("wa-campaign-form");
  const fd = new FormData(form);
  const audience = String(fd.get("audience") || "all");
  const ids = [...($("wa-biz-ids")?.selectedOptions || [])].map((opt) => opt.value);
  const mode = String(fd.get("channel_mode") || "all");
  let channels = mode;
  if (mode === "custom") {
    channels = [];
    if (fd.get("ch_in_app")) channels.push("in_app");
    if (fd.get("ch_push")) channels.push("push");
    if (fd.get("ch_whatsapp")) channels.push("whatsapp");
  }
  const payload = {
    name: String(fd.get("name") || "").trim(),
    title: String(fd.get("title") || "").trim(),
    body: String(fd.get("body") || "").trim(),
    template_key: String(fd.get("template_key") || ""),
    audience,
    category: String(fd.get("category") || "").trim(),
    business_ids: ids,
    channels,
    document_url: String(fd.get("document_url") || "").trim(),
    link_url: String(fd.get("link_url") || "").trim(),
  };
  if (image) payload.image_url = image;
  if (fd.get("when") === "later") payload.scheduled_at = String($("wa-schedule")?.value || "");
  return payload;
}

async function drainNotifyCampaign(id) {
  let campaign = null;
  for (let i = 0; i < 40; i += 1) {
    const out = await api(`/api/master/notify-campaigns/${encodeURIComponent(id)}/continue`, { method: "POST", body: "{}" });
    campaign = out.campaign;
    const counts = campaign?.counts || {};
    const open = notifyNum(counts, "whatsapp", "pending") + notifyNum(counts, "in_app", "pending");
    if (!campaign || campaign.status === "cancelled" || campaign.status === "scheduled" || open === 0) break;
  }
  return campaign;
}

function bindNotifyCampaigns() {
  const form = $("wa-campaign-form");
  if (!form) return;
  form.addEventListener("submit", (e) => e.preventDefault());
  let image = "";
  let ready = null;
  const hint = $("wa-campaign-hint");
  const previewBox = $("wa-preview-text");
  const confirmBtn = $("wa-confirm");
  const markDirty = () => {
    ready = null;
    if (confirmBtn) confirmBtn.disabled = true;
  };
  const paintAudience = () => {
    const audience = $("wa-audience")?.value || "all";
    const biz = $("wa-biz-pick");
    const cat = $("wa-category-pick");
    if (biz) biz.hidden = audience !== "selected" && audience !== "one";
    if (cat) cat.hidden = audience !== "category";
  };
  $("wa-audience")?.addEventListener("change", () => {
    paintAudience();
    markDirty();
  });
  paintAudience();
  $("wa-channel-mode")?.addEventListener("change", () => {
    const custom = $("wa-channel-custom");
    if (custom) custom.hidden = $("wa-channel-mode").value !== "custom";
    markDirty();
  });
  form.querySelectorAll('input[name="when"]').forEach((input) => {
    input.addEventListener("change", () => {
      const pick = $("wa-schedule-pick");
      if (pick) pick.hidden = form.querySelector('input[name="when"]:checked')?.value !== "later";
      markDirty();
    });
  });
  $("wa-template")?.addEventListener("change", () => {
    const key = $("wa-template").value;
    if (NOTIFY_TEMPLATES[key] && $("wa-body")) $("wa-body").value = NOTIFY_TEMPLATES[key];
    markDirty();
  });
  form.addEventListener("input", markDirty);
  $("wa-campaign-image")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      image = await readLogo(file, 640);
      markDirty();
    } catch (err) {
      if (hint) {
        hint.textContent = err.message;
        hint.className = "hint error";
      }
    }
  });
  $("wa-preview")?.addEventListener("click", async () => {
    if (!hint) return;
    hint.className = "hint";
    hint.textContent = "Checking recipients…";
    try {
      const payload = readNotifyCampaign(image);
      const out = await api("/api/master/notify-campaigns/preview", { method: "POST", body: JSON.stringify(payload) });
      ready = payload;
      const sum = out.summary || {};
      if (previewBox) {
        previewBox.hidden = false;
        previewBox.textContent = out.preview || "";
      }
      if (confirmBtn) confirmBtn.disabled = false;
      hint.className = "hint ok";
      hint.textContent = `${sum.total || 0} matching businesses. WhatsApp queue ${sum.whatsapp || 0}. Skipped ${sum.skipped || 0} (no consent ${sum.no_consent || 0}, opted out ${sum.opt_out || 0}, missing ${sum.missing || 0}, invalid ${sum.invalid || 0}, duplicate ${sum.duplicate || 0}).`;
    } catch (err) {
      hint.textContent = err.message;
      hint.className = "hint error";
    }
  });
  confirmBtn?.addEventListener("click", async () => {
    if (!ready || !hint) return;
    hint.className = "hint";
    hint.textContent = "Sending in batches…";
    confirmBtn.disabled = true;
    try {
      const out = await api("/api/master/notify-campaigns", { method: "POST", body: JSON.stringify(ready) });
      let campaign = out.campaign;
      const counts = campaign?.counts || {};
      const open = notifyNum(counts, "whatsapp", "pending") + notifyNum(counts, "in_app", "pending");
      if (campaign?.id && campaign.status === "sending" && open > 0) campaign = await drainNotifyCampaign(campaign.id);
      const done = campaign?.counts || {};
      panelFlash = `Campaign saved. WhatsApp sent ${notifyNum(done, "whatsapp", "sent")}, delivered ${notifyNum(done, "whatsapp", "delivered")}, failed ${notifyNum(done, "whatsapp", "failed")}, pending ${notifyNum(done, "whatsapp", "pending")}. API acceptance is not delivery.`;
      render();
    } catch (err) {
      hint.textContent = err.message;
      hint.className = "hint error";
      confirmBtn.disabled = false;
    }
  });
  $("wa-history")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-wa-act]");
    if (!btn) return;
    const id = btn.getAttribute("data-wa-id");
    const act = btn.getAttribute("data-wa-act");
    const detail = $("wa-campaign-detail");
    if (!id || !detail) return;
    try {
      if (act === "view") {
        const out = await api(`/api/master/notify-campaigns/${encodeURIComponent(id)}`);
        const row = out.campaign || {};
        detail.innerHTML = `<article class="report-card item-card"><strong>${attr(row.name || "")}</strong><p>${attr(row.body || "")}</p><p class="hint">Status ${attr(row.status || "")}. ${attr(row.channels || "")}.</p></article>`;
      } else if (act === "recipients") {
        const out = await api(`/api/master/notify-campaigns/${encodeURIComponent(id)}/recipients`);
        const rows = out.recipients || [];
        detail.innerHTML = rows.length
          ? rows
              .map(
                (row) =>
                  `<article class="report-card item-card"><strong>${attr(row.business_name || "")}</strong><span>${attr(row.owner_name || "")} · ${attr(row.mobile || "no mobile")}</span><span>WhatsApp ${attr(row.wa_status || "")}${row.wa_error ? ` (${attr(row.wa_error)})` : ""} · In-app ${attr(row.app_status || "")} · Push ${attr(row.push_status || "")}</span></article>`,
              )
              .join("")
          : `<p class="hint">No recipients on this campaign.</p>`;
      } else if (act === "retry") {
        const out = await api(`/api/master/notify-campaigns/${encodeURIComponent(id)}/retry`, { method: "POST", body: "{}" });
        if (out.campaign?.status === "sending") await drainNotifyCampaign(id);
        panelFlash = "Failed WhatsApp messages were queued again.";
        render();
      } else if (act === "cancel") {
        await api(`/api/master/notify-campaigns/${encodeURIComponent(id)}/cancel`, { method: "POST", body: "{}" });
        panelFlash = "Pending campaign cancelled.";
        render();
      }
    } catch (err) {
      detail.innerHTML = `<p class="hint error">${attr(err.message)}</p>`;
    }
  });
  $("wa-contacts")?.addEventListener("submit", async (e) => {
    const card = e.target.closest("[data-wa-contact]");
    if (!card) return;
    e.preventDefault();
    const id = card.getAttribute("data-wa-contact");
    const data = new FormData(card);
    try {
      await api(`/api/master/businesses/${encodeURIComponent(id)}/whatsapp-contact`, {
        method: "POST",
        body: JSON.stringify({
          owner_name: String(data.get("owner_name") || ""),
          mobile: String(data.get("mobile") || ""),
          whatsapp_consent: data.get("whatsapp_consent") ? 1 : 0,
          whatsapp_opt_out: data.get("whatsapp_opt_out") ? 1 : 0,
        }),
      });
      panelFlash = "Owner contact saved.";
      render();
    } catch (err) {
      panelFlash = err.message;
      render();
    }
  });
  $("wa-contact-search")?.addEventListener("input", (e) => {
    const q = String(e.target.value || "").trim().toLowerCase();
    document.querySelectorAll("[data-wa-contact]").forEach((card) => {
      const hay = card.getAttribute("data-wa-find") || "";
      card.hidden = q !== "" && !hay.includes(q);
    });
  });
}

function summarizeNoticeDelivery(delivery) {
  if (delivery?.skipped) {
    return "Saved on the shop dashboard. New update WhatsApp/email is Inactive in Settings.";
  }
  const results = delivery?.results;
  if (!Array.isArray(results) || !results.length) {
    return "Saved on the shop dashboard. Add a shop mobile and email to also send WhatsApp and email.";
  }
  let wa = 0;
  let mail = 0;
  for (const row of results) {
    if (row?.wa?.ok) wa += 1;
    if ((row?.mail || []).some((m) => m?.ok)) mail += 1;
  }
  return `Saved on the shop dashboard. WhatsApp ${wa}/${results.length} · Email ${mail}/${results.length}.`;
}

function alertSkipReason(row) {
  return globalThis.POSAlertSummary.alertSkipReason(row);
}

function formatAlertWaTo(row) {
  return globalThis.POSAlertSummary.formatAlertWaTo(row);
}

function mailFailReason(row) {
  return globalThis.POSAlertSummary.mailFailReason(row);
}

function uniqueAlertBits(items, max, sep) {
  return globalThis.POSAlertSummary.uniqueAlertBits(items, max, sep);
}

function summarizeAlertDelivery(out) {
  return globalThis.POSAlertSummary.summarizeAlertDelivery(out);
}

function attr(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
}

function tableText(value) {
  return String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/\s+/g, " ")
    .trim();
}

function masterListToolbar(placeholder, count) {
  return `<div class="master-list-toolbar">
    <label class="master-shop-search">Filter list
      <input class="master-list-q" type="search" placeholder="${attr(placeholder)}" autocomplete="off" />
    </label>
    <p class="hint master-list-count">${count} rows</p>
  </div>`;
}

function bindMasterListFilter(root) {
  root?.querySelectorAll(".master-list-toolbar").forEach((bar) => {
    const input = bar.querySelector(".master-list-q");
    const wrap = bar.nextElementSibling;
    const tableEl = wrap?.matches?.("table.master-data") ? wrap : wrap?.querySelector?.("table.master-data");
    const countEl = bar.querySelector(".master-list-count");
    if (!input || !tableEl || input.dataset.bound) return;
    input.dataset.bound = "1";
    const rows = [...tableEl.querySelectorAll("tbody tr")];
    const paint = () => {
      const q = String(input.value || "").trim().toLowerCase();
      let n = 0;
      rows.forEach((tr) => {
        const hay = String(tr.dataset.rowSearch || tr.textContent || "").toLowerCase();
        const hide = Boolean(q) && !hay.includes(q);
        tr.hidden = hide;
        if (!hide) n += 1;
      });
      if (countEl) countEl.textContent = q ? `${n} of ${rows.length} rows` : `${rows.length} rows`;
    };
    input.addEventListener("input", paint);
  });
}

function table(headers, rows) {
  if (!rows?.length) {
    return `<div class="item-empty-card"><strong>No rows yet</strong><p>Nothing to show on this list.</p></div>`;
  }
  return `<table class="master-data data"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => {
      const hay = tableText(r.join(" ")).toLowerCase();
      return `<tr data-row-search="${attr(hay)}">${r.map((c) => `<td>${c}</td>`).join("")}</tr>`;
    })
    .join("")}</tbody></table>`;
}

boot();
