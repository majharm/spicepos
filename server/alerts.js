import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query } from "./db.js";
import { createdBetween } from "./sql-time.js";
import {
  sendMail,
  publicAppUrl,
  applySmtpSettings,
  DEFAULT_SMTP_HOST,
  DEFAULT_SMTP_USER,
  DEFAULT_SMTP_PASS,
  DEFAULT_SMTP_FROM,
  DEFAULT_FROM_NAME,
} from "./mail.js";
import { getPlatformSettings, setPlatformSetting } from "./settings.js";
import { normalizeLocale } from "./i18n.js";
import { CPASS_DEFAULT_KEY, WA_MASTER_KEYS, cpassApiKey, cpassQuery } from "./owner-otp-request.js";

export const WA_DEFAULT_URL = "https://cpass.atavtelecom.in/app/send-whatsapp-message";
export const WA_DEFAULT_COUNTRY = "91";
export const WA_DEFAULT_KEY = CPASS_DEFAULT_KEY;
export const WA_REVOKED_KEYS = WA_MASTER_KEYS;
export const WA_DEFAULT_PROFILE = "acc_1782484414096";
export const DUE_WA_PROFILE = "acc_1792638026073";

export const ALERT_KINDS = [
  "welcome",
  "credentials",
  "updates",
  "closing",
  "low_stock",
  "renewal_before",
  "renewal_expired",
];
export const RENEWAL_BEFORE_DAYS = 7;

const ALERT_KEYS = [
  "wa_enabled",
  "wa_api_url",
  "wa_api_key",
  "wa_profile_id",
  "wa_country_code",
  "cpass_api_key",
  "owner_otp_enabled",
  "alert_welcome",
  "alert_credentials",
  "alert_updates",
  "alert_closing",
  "alert_low_stock",
  "alert_renewal_before",
  "alert_renewal_expired",
  "alert_backup_email",
  "alert_closing_hour",
  "smtp_enabled",
  "smtp_host",
  "smtp_port",
  "smtp_secure",
  "smtp_user",
  "smtp_pass",
  "mail_from",
  "mail_from_name",
  "tpl_welcome",
  "tpl_credentials",
  "tpl_updates",
  "tpl_closing",
  "tpl_low_stock",
  "tpl_renewal_before",
  "tpl_renewal_expired",
  "wa_tpl_welcome",
  "wa_tpl_credentials",
  "wa_tpl_updates",
  "wa_tpl_closing",
  "wa_tpl_low_stock",
  "wa_tpl_renewal_before",
  "wa_tpl_renewal_expired",
  "backup_email_to",
  "signup_wa_to",
];

export const SMTP_KEYS = [
  "smtp_enabled",
  "smtp_host",
  "smtp_port",
  "smtp_secure",
  "smtp_user",
  "smtp_pass",
  "mail_from",
  "mail_from_name",
];

export function normalizeSmtpConnection(cfg = {}) {
  return {
    smtp_enabled: flagOn(cfg.smtp_enabled, true) ? "1" : "0",
    smtp_host: String(cfg.smtp_host || DEFAULT_SMTP_HOST).trim() || DEFAULT_SMTP_HOST,
    smtp_port: String(Number(cfg.smtp_port || 465) || 465),
    smtp_secure: flagOn(cfg.smtp_secure, Number(cfg.smtp_port || 465) === 465) ? "1" : "0",
    smtp_user: String(cfg.smtp_user || DEFAULT_SMTP_USER).trim() || DEFAULT_SMTP_USER,
    smtp_pass: cfg.smtp_pass == null || cfg.smtp_pass === "" ? DEFAULT_SMTP_PASS : String(cfg.smtp_pass),
    mail_from: String(cfg.mail_from || cfg.smtp_user || DEFAULT_SMTP_FROM).trim() || DEFAULT_SMTP_FROM,
    mail_from_name: String(cfg.mail_from_name || DEFAULT_FROM_NAME).trim() || DEFAULT_FROM_NAME,
  };
}

export async function persistSmtpConnection(cfg = {}) {
  const conn = normalizeSmtpConnection(cfg);
  for (const key of SMTP_KEYS) await setPlatformSetting(key, conn[key]);
  applySmtpSettings(conn);
  return conn;
}

export const DEFAULT_WA_TEMPLATES = {
  welcome: "pos_welcome",
  credentials: "pos_credentials",
  updates: "pos_update",
  closing: "pos_closing",
  low_stock: "atav_pos_low_stock_alert",
  renewal_before: "pos_renewal",
  renewal_expired: "pos_expired",
};

export const DEFAULT_TEMPLATES = {
  welcome: `Welcome to ATAV POS.

Hello {{name}}, shop "{{shop}}" is ready.

Sign in: {{signInUrl}}
Keep your login private.

— ATAV Telecom POS`,
  credentials: `ATAV POS login for "{{shop}}"
Role: {{role}}
User ID: {{username}}
Email: {{email}}
Password: {{password}}
Sign in: {{signInUrl}}

Do not share this message.
— ATAV Telecom POS`,
  updates: `ATAV POS update · {{shop}}

{{title}}

{{body}}

— ATAV Telecom POS`,
  closing: `{{shop}} — closing {{day}}
Bills: {{bills}}
Total: {{takings}}
Cash {{cash}} · UPI {{upi}} · Card {{card}} · Credit {{credit}}
GST: {{gst}}
{{lowStock}}

— ATAV Telecom POS`,
  low_stock: `Low Stock Alert – ATAV POS

Dear {{name}},

This is an inventory notification for your store. The following item(s) have reached the minimum stock level:

{{lowStock}}

Please review the inventory details and arrange stock replenishment if required.

Thank you for using ATAV TELECOM POS.`,
  renewal_before: `ATAV POS renewal reminder · {{shop}}

Hello {{name}}, your {{plan}} plan expires on {{expiry}} ({{days}} day(s) left).

Renew now so billing and login stay on.
Sign in: {{signInUrl}}
Help: {{supportPhone}}

— ATAV Telecom POS`,
  renewal_expired: `ATAV POS subscription expired · {{shop}}

Hello {{name}}, the {{plan}} plan expired on {{expiry}}.

Renew to restore billing and staff login.
Sign in: {{signInUrl}}
Help: {{supportPhone}}

— ATAV Telecom POS`,
};

export const SAMPLE_PAYLOAD = {
  shopName: "SWAMI MASALE SASWAD",
  ownerName: "Shop owner",
  username: "swami.admin",
  email: "admin@shop.local",
  password: "********",
  role: "business_admin",
  signInUrl: "https://pos.atavtelecom.in/login.html",
  title: "Holiday hours",
  body: "Closed this Sunday.",
  day: "2026-09-01",
  bills: 12,
  takings: 4500,
  cash: 2000,
  upi: 1500,
  card: 800,
  credit: 200,
  gst: 225,
  items: [{ name: "Turmeric powder", qtyLabel: "2 kg" }],
  expiry: "2026-09-12",
  days: "7",
  plan: "Yearly",
  supportPhone: "9876543210",
};

export function fillTemplate(tpl, vars = {}) {
  return String(tpl || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const value = vars[key];
    return value == null ? "" : String(value);
  });
}

const RETIRED_LOW_STOCK_TEMPLATE = "{{shop}} — low stock alert\n\n{{lowStock}}\n\n— ATAV Telecom POS";

export function effectiveTemplate(kind, stored) {
  let text = String(stored || "").trim();
  if (kind === "low_stock" && text.replace(/\s+/g, " ") === RETIRED_LOW_STOCK_TEMPLATE.replace(/\s+/g, " ")) text = "";
  return text || DEFAULT_TEMPLATES[kind] || "";
}

export function templateVarOrder(tpl) {
  const seen = [];
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match;
  while ((match = re.exec(String(tpl || "")))) {
    if (!seen.includes(match[1])) seen.push(match[1]);
  }
  return seen;
}

export function cleanWaTemplateName(value) {
  return String(value || "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 64);
}

export const WA_TEMPLATE_TEXT_MAX = 900;

export function waTemplateText(value, max = WA_TEMPLATE_TEXT_MAX) {
  const lines = String(value ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s•*·-]+/, "").replace(/[ \t]+/g, " ").trim().replace(/\.+$/, ""))
    .filter(Boolean);
  const limit = Math.max(1, Number(max) || WA_TEMPLATE_TEXT_MAX);
  return lines.join(". ").replace(/\s+/g, " ").trim().slice(0, limit);
}

export function lowStockWaParts(lines, max = WA_TEMPLATE_TEXT_MAX) {
  const phrases = (Array.isArray(lines) ? lines : [])
    .map((line) => {
      const name = String(line?.name || (typeof line === "string" ? line : "")).trim();
      const qty = String(line?.qtyLabel || "").trim();
      return waTemplateText(qty ? `${name} (${qty})` : name, 240);
    })
    .filter(Boolean);
  if (!phrases.length) return [""];
  const budget = Math.max(40, (Number(max) || WA_TEMPLATE_TEXT_MAX) - 12);
  const groups = [];
  let current = [];
  let len = 0;
  for (const phrase of phrases) {
    const add = (current.length ? 2 : 0) + phrase.length;
    if (current.length && len + add > budget) {
      groups.push(current);
      current = [phrase];
      len = phrase.length;
    } else {
      current.push(phrase);
      len += add;
    }
  }
  if (current.length) groups.push(current);
  if (groups.length === 1) return [groups[0].join(". ")];
  return groups.map((group, index) => `${group.join(". ")} (${index + 1}/${groups.length})`);
}

export function resolvedWaTemplateName(kind, stored) {
  const name = cleanWaTemplateName(stored || "");
  if (kind === "low_stock" && (!name || name === "pos_low_stock")) return DEFAULT_WA_TEMPLATES.low_stock;
  return name;
}

export function alertWaTemplate(kind, payload, settings = {}) {
  const name = resolvedWaTemplateName(kind, settings[`wa_tpl_${kind}`] || DEFAULT_WA_TEMPLATES[kind] || "");
  if (!name) return null;
  const tpl = effectiveTemplate(kind, settings[`tpl_${kind}`]);
  const vars = alertVars(payload || {});
  return {
    name,
    values: templateVarOrder(tpl).map((key) => waTemplateText(vars[key])),
  };
}

export function alertVars(payload = {}) {
  const items = payload.items || payload.lowStock || [];
  const bullets = items
    .map((item) => {
      const name = item?.name || (typeof item === "string" ? item : "");
      const qty = item?.qtyLabel ? ` (${item.qtyLabel})` : "";
      return name ? `• ${name}${qty}` : "";
    })
    .filter(Boolean)
    .join("\n");
  const money = (key) => {
    const value = payload[key];
    if (value == null || value === "") return "";
    if (typeof value === "string" && value.includes("₹")) return value;
    return formatInr(value);
  };
  return {
    shop: payload.shopName || payload.shop || "",
    name: payload.ownerName || payload.name || "",
    username: payload.username || "",
    email: payload.email || "",
    password: payload.password || "",
    role: String(payload.role || "").replaceAll("_", " "),
    signInUrl: payload.signInUrl || "",
    title: payload.title || "",
    body: payload.body || "",
    day: payload.day || "",
    bills: payload.bills == null || payload.bills === "" ? "" : String(Number(payload.bills) || 0),
    takings: money("takings"),
    cash: money("cash"),
    upi: money("upi"),
    card: money("card"),
    credit: money("credit"),
    gst: money("gst"),
    lowStock: payload.lowStockText || bullets,
    expiry: payload.expiry || "",
    days: payload.days == null || payload.days === "" ? "" : String(payload.days),
    plan: payload.plan || payload.planName || "",
    supportPhone: payload.supportPhone || payload.support_phone || "",
  };
}

export function expiryYmd(value) {
  const s = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = value instanceof Date ? value : new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function daysUntilExpiry(expiry, today) {
  const exp = expiryYmd(expiry);
  const day = expiryYmd(today);
  if (!exp || !day) return null;
  const a = Date.UTC(Number(exp.slice(0, 4)), Number(exp.slice(5, 7)) - 1, Number(exp.slice(8, 10)));
  const b = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return Math.round((a - b) / 86400000);
}

export function sampleAlertVars() {
  return alertVars(SAMPLE_PAYLOAD);
}

export function renderAlert(kind, payload = {}, settings = {}) {
  return fillTemplate(effectiveTemplate(kind, settings[`tpl_${kind}`]), alertVars(payload)).trim();
}

export function normalizeInMobile(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("91") && d.length >= 12) d = d.slice(d.length - 10);
  else if (d.startsWith("0") && d.length === 11) d = d.slice(1);
  else if (d.length > 10) d = d.slice(-10);
  return /^\d{10}$/.test(d) ? d : "";
}

export function waIntlNumber(raw, country = WA_DEFAULT_COUNTRY) {
  const local = normalizeInMobile(raw);
  const cc = String(country || WA_DEFAULT_COUNTRY).replace(/\D/g, "") || WA_DEFAULT_COUNTRY;
  return local ? `${cc}${local}` : "";
}

export function waApiNumber(raw, country = WA_DEFAULT_COUNTRY) {
  const intl = waIntlNumber(raw, country);
  if (intl) return intl;
  return String(raw || "").replace(/\D/g, "");
}

export const SIGNUP_WA_DEFAULT = "9112090347";
export const SIGNUP_WA_MAX_ATTEMPTS = 4;

export function signupWaRecipient(raw) {
  return normalizeInMobile(raw || SIGNUP_WA_DEFAULT) || SIGNUP_WA_DEFAULT;
}

export function formatSignupWaDisplay(raw, country = WA_DEFAULT_COUNTRY) {
  const local = signupWaRecipient(raw);
  const cc = String(country || WA_DEFAULT_COUNTRY).replace(/\D/g, "") || WA_DEFAULT_COUNTRY;
  return `+${cc}${local}`;
}

export function formatSignupWhen(value, timeZone = "Asia/Kolkata") {
  const d = value instanceof Date ? value : new Date(value || Date.now());
  if (Number.isNaN(d.getTime())) return "—";
  const text = new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
  return `${text} IST`;
}

function signupDash(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || "—";
}

export function signupAdminMessage(payload = {}) {
  return [
    "🎉 *New User Registered – ATAV POS*",
    "",
    "A new user has signed up on ATAV POS.",
    "",
    "👤 *User Details*",
    `- Name: ${signupDash(payload.name)}`,
    `- Mobile: ${signupDash(payload.mobile)}`,
    `- Email: ${signupDash(payload.email)}`,
    `- Business Name: ${signupDash(payload.businessName)}`,
    `- Business Category: ${signupDash(payload.category)}`,
    `- Registration Date: ${signupDash(payload.registeredAt)}`,
    `- Registration ID: ${signupDash(payload.registrationId)}`,
    "",
    "Please review the registration in the ATAV POS Admin Panel.",
    "",
    "*ATAV POS – Business Management Made Easy*",
  ].join("\n");
}

export function waProviderMessageId(wa) {
  const sources = [wa?.results?.[0]?.json, wa?.json, wa?.results?.[0], wa];
  for (const json of sources) {
    if (!json || typeof json !== "object") continue;
    const row = Array.isArray(json.results) ? json.results[0] : json;
    const id = row?.message_id || row?.messageId || row?.msg_id || json.message_id || json.messageId || "";
    if (id) return String(id).slice(0, 128);
  }
  return "";
}

export function signupWaTemporary(wa) {
  if (!wa) return true;
  if (wa.skipped && (wa.reason === "wa-off" || wa.reason === "no-number")) return false;
  const status = Number(wa.status || wa.http_status || wa.results?.[0]?.status) || 0;
  const reason = String(wa.reason || wa.error || wa.results?.[0]?.error || "");
  if (status === 429 || status >= 500 || status === 0) return true;
  return /timeout|network|econn|fetch failed|rate limit|temporar/i.test(reason);
}

async function ensureSignupWaTable() {
  await query(`CREATE TABLE IF NOT EXISTS signup_whatsapp_alerts (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    user_id VARCHAR(255) NOT NULL DEFAULT '',
    recipient VARCHAR(32) NOT NULL DEFAULT '',
    status VARCHAR(16) NOT NULL DEFAULT 'pending',
    provider_message_id VARCHAR(128) NULL,
    error VARCHAR(255) NULL,
    http_status INT NULL,
    attempts INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    sent_at TIMESTAMP(3) NULL,
    UNIQUE KEY uniq_signup_wa_biz (business_id)
  )`);
}

function signupRowAgeMs(row) {
  const raw = row?.updated_at || row?.created_at;
  const ms = raw instanceof Date ? raw.getTime() : Date.parse(String(raw || ""));
  if (!Number.isFinite(ms)) return Number.POSITIVE_INFINITY;
  return Date.now() - ms;
}

const sqlSignupStore = {
  async get(businessId) {
    await ensureSignupWaTable();
    const rows = await query("SELECT * FROM signup_whatsapp_alerts WHERE business_id = ? LIMIT 1", [businessId]);
    return rows[0] || null;
  },
  async insert(row) {
    await ensureSignupWaTable();
    await query(
      `INSERT INTO signup_whatsapp_alerts
       (id, business_id, user_id, recipient, status, attempts)
       VALUES (?,?,?,?, 'pending', ?)`,
      [row.id, row.business_id, row.user_id || "", row.recipient || "", row.attempts || 1],
    );
    return row;
  },
  async update(businessId, patch) {
    await ensureSignupWaTable();
    const result = await query(
      `UPDATE signup_whatsapp_alerts
       SET status=?, provider_message_id=?, error=?, http_status=?, attempts=?, recipient=?, sent_at=?
       WHERE business_id=? AND status NOT IN ('sent','queued')`,
      [
        patch.status,
        patch.provider_message_id || null,
        patch.error || null,
        patch.http_status || null,
        patch.attempts || 0,
        patch.recipient || "",
        patch.sent_at || null,
        businessId,
      ],
    );
    return Number(result?.affectedRows) || 0;
  },
};

export async function deliverSignupWhatsApp(payload = {}, options = {}) {
  const settings = options.settings || (await loadAlertSettings());
  const store = options.store || sqlSignupStore;
  const fetchImpl = options.fetchImpl || fetch;
  const businessId = String(payload.businessId || "").trim();
  if (!businessId) return { ok: false, skipped: true, reason: "no-business" };
  const recipient = signupWaRecipient(settings.signup_wa_to || SIGNUP_WA_DEFAULT);
  const existing = await store.get(businessId);
  if (existing && (existing.status === "sent" || existing.status === "queued")) {
    return {
      ok: true,
      duplicate: true,
      status: existing.status,
      providerMessageId: existing.provider_message_id || "",
      recipient: existing.recipient || formatSignupWaDisplay(recipient, settings.wa_country_code),
    };
  }
  if (existing && Number(existing.attempts) >= SIGNUP_WA_MAX_ATTEMPTS) {
    return { ok: false, duplicate: true, exhausted: true, status: existing.status };
  }
  if (existing?.status === "pending" && signupRowAgeMs(existing) < 60000) {
    return { ok: true, duplicate: true, inFlight: true, status: "pending" };
  }
  if (existing?.status === "failed" && !signupWaTemporary({ status: existing.http_status, error: existing.error })) {
    return { ok: false, duplicate: true, status: "failed", error: existing.error || "" };
  }
  const attempts = (Number(existing?.attempts) || 0) + 1;
  const id = existing?.id || crypto.randomUUID();
  if (!existing) {
    try {
      await store.insert({ id, business_id: businessId, user_id: payload.userId || "", recipient, attempts: 1 });
    } catch (err) {
      if (!/duplicate/i.test(String(err.message || err))) throw err;
      if ((options.hop || 0) > 0) return { ok: true, duplicate: true, status: "pending" };
      return deliverSignupWhatsApp(payload, { ...options, hop: 1 });
    }
  }
  const registeredAt = payload.registeredAt && !/IST$/.test(String(payload.registeredAt))
    ? formatSignupWhen(payload.registeredAt)
    : signupDash(payload.registeredAt || formatSignupWhen(new Date()));
  const message = signupAdminMessage({
    name: payload.name,
    mobile: payload.mobile,
    email: payload.email,
    businessName: payload.businessName,
    category: payload.category,
    registeredAt,
    registrationId: payload.registrationId,
  });
  let wa;
  try {
    wa = await sendWhatsApp(waCfg(settings), [recipient], message, fetchImpl);
  } catch (err) {
    wa = { ok: false, status: 0, error: String(err.message || err) };
  }
  const one = wa?.results?.[0] || wa || {};
  const ok = Boolean(wa?.ok);
  const status = ok ? (one.delivery || wa.delivery || "sent") : "failed";
  const providerMessageId = waProviderMessageId(wa);
  const httpStatus = Number(one.status || wa?.status) || 0;
  const error = ok ? "" : String(wa?.reason || wa?.error || one.error || "WhatsApp did not accept the signup alert").slice(0, 255);
  await store.update(businessId, {
    status,
    provider_message_id: providerMessageId,
    error,
    http_status: httpStatus || null,
    attempts,
    recipient,
    sent_at: ok ? new Date() : null,
  });
  if (!options.store) {
    try {
      await logAlertDeliveries({
        kind: "signup",
        businessId,
        shopName: payload.businessName || "",
        subject: "New user registered",
        text: message,
        wa: {
          ...wa,
          to: [formatSignupWaDisplay(recipient, settings.wa_country_code)],
          detail: providerMessageId ? `id ${providerMessageId}` : wa?.detail,
        },
      });
    } catch {
      /* the signup row already stores status */
    }
  }
  return {
    ok,
    duplicate: false,
    status,
    attempts,
    providerMessageId,
    recipient: formatSignupWaDisplay(recipient, settings.wa_country_code),
    temporary: !ok && signupWaTemporary({ ...wa, status: httpStatus, error }),
    error,
  };
}

export async function notifySignupAdmin(payload = {}, options = {}) {
  try {
    const first = await deliverSignupWhatsApp(payload, options);
    if (first?.temporary && !options.retrying) {
      const timer = setTimeout(() => {
        deliverSignupWhatsApp(payload, { ...options, retrying: true }).catch((err) => {
          console.error("signup whatsapp retry failed:", err.message);
        });
      }, 15000);
      timer.unref?.();
    }
    return first;
  } catch (err) {
    console.error("signup whatsapp failed:", err.message);
    return { ok: false, error: String(err.message || err) };
  }
}

export const WA_RATE_LIMIT_ERROR = "WhatsApp rate limited (HTTP 429). Wait a minute and send again.";
const WA_SEND_GAP_MS = 220;
let lastWaSendAt = 0;

export function waRetryWaitMs(status, headers, attempt = 0) {
  if (Number(status) !== 429) return 0;
  const raw = headers?.get?.("retry-after") || headers?.["retry-after"] || headers?.["Retry-After"] || "";
  const sec = Number(raw);
  if (Number.isFinite(sec) && sec > 0) return Math.min(60000, Math.round(sec * 1000));
  return Math.min(60000, 20000 * (attempt + 1));
}

async function waSleep(ms, fetchImpl) {
  if (!ms || fetchImpl !== fetch) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waPace(fetchImpl) {
  if (fetchImpl !== fetch) return;
  const wait = lastWaSendAt + WA_SEND_GAP_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastWaSendAt = Date.now();
}

export function waResponseOk(status, body) {
  const code = Number(status) || 0;
  if (code === 429) return { ok: false, error: WA_RATE_LIMIT_ERROR, status: 429 };
  if (code >= 400) {
    let detail = "";
    try {
      const json = JSON.parse(String(body || ""));
      detail = String(json?.message || json?.error || "").replace(/\s+/g, " ").trim();
    } catch {
      detail = "";
    }
    const error = detail ? `WhatsApp HTTP ${code}: ${detail}` : `WhatsApp HTTP ${code}`;
    return { ok: false, error: error.slice(0, 240), status: code };
  }
  const text = String(body || "").trim();
  if (!text) return { ok: false, error: "WhatsApp empty response" };
  if (text[0] === "<") return { ok: false, error: "WhatsApp API returned a web page, not JSON" };
  try {
    const json = JSON.parse(text);
    if (json && json.ok === false) return { ok: false, error: json.error || json.message || "WhatsApp rejected the send" };
    if (json && (json.ok === true || Number(json.sent) > 0)) {
      const to = json.results?.[0]?.number || json.number || "";
      return { ok: true, to, json };
    }
    if (json && (json.success === true || json.status === "success")) return { ok: true, json };
    return { ok: false, error: json?.error || json?.message || "WhatsApp did not confirm the send" };
  } catch {
    if (/sent|success|ok/i.test(text) && !/error|fail/i.test(text)) return { ok: true };
    return { ok: false, error: text.slice(0, 160) || "WhatsApp response was not JSON" };
  }
}

export function waDeliveryState(parsed, httpStatus) {
  const code = Number(httpStatus) || 200;
  const json = parsed?.json;
  const sent = Number(json?.sent) || 0;
  const resultOk = Array.isArray(json?.results) && json.results.some((row) => row && row.ok === true);
  if (!parsed?.ok) {
    return { status: "failed", detail: String(parsed?.error || `HTTP ${code}`).slice(0, 255) };
  }
  if (json?.status === "queued" || json?.queued === true) {
    return { status: "queued", detail: `HTTP ${code} · queued on WhatsApp` };
  }
  if (sent > 0) return { status: "sent", detail: `HTTP ${code} · sent ${sent}` };
  if (resultOk) return { status: "sent", detail: `HTTP ${code} · sent` };
  return { status: "sent", detail: `HTTP ${code}` };
}

export function addYmd(ymd, days) {
  const day = expiryYmd(ymd);
  if (!day) return "";
  const ms = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) + days * 86400000;
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export function closingAlertDay(hour, closeHour, todayYmd) {
  const today = expiryYmd(todayYmd);
  const h = Number(hour);
  const close = Number(closeHour);
  if (!today) return "";
  if (Number.isFinite(h) && Number.isFinite(close) && h < close) return addYmd(today, -1);
  return today;
}

export function flagOn(value, fallback = true) {
  if (value == null || value === "") return fallback;
  return !["0", "false", "no", "off"].includes(String(value).trim().toLowerCase());
}

export function maskSecret(value) {
  const s = String(value || "");
  if (!s) return "";
  if (s.length <= 4) return "••••";
  return `••••${s.slice(-4)}`;
}

export function looksMaskedSecret(value) {
  return !value || /^•+$/.test(String(value)) || String(value).startsWith("••••");
}

export function formatInr(n) {
  return `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildWaUrl(cfg, numbers, message, media) {
  const country = cfg.countryCode || cfg.wa_country_code || WA_DEFAULT_COUNTRY;
  const to = (numbers || []).map((n) => waApiNumber(n, country)).filter(Boolean)[0] || "";
  const tplName = cleanWaTemplateName(cfg.waTplName || "");
  const values = Array.isArray(cfg.waTplValues) ? cfg.waTplValues.map((value) => (value == null ? "" : String(value))) : null;
  if (tplName && values) {
    return `${WA_DEFAULT_URL}?${cpassQuery({
      key: cpassApiKey(cfg),
      to,
      tpl_name: tplName,
      "var_values[]": values,
    })}`;
  }
  let msg = String(message || "");
  if (media && /^https:\/\//i.test(media) && !msg.includes(media)) msg = `${msg}\n${media}`.trim();
  return `${WA_DEFAULT_URL}?${cpassQuery({ key: cpassApiKey(cfg), to, msg })}`;
}

export function welcomeText(payload = {}, settings = {}) {
  return renderAlert(
    "welcome",
    {
      ...payload,
      shopName: payload.shopName || "your shop",
      ownerName: payload.ownerName || "there",
    },
    settings,
  );
}

export function credentialsText(payload = {}, settings = {}) {
  return renderAlert(
    "credentials",
    {
      ...payload,
      shopName: payload.shopName || "your shop",
      password: payload.password || "the one you set. Keep it private.",
    },
    settings,
  );
}

export function updateText(payload = {}, settings = {}) {
  return renderAlert("updates", { ...payload, title: payload.title || "Update" }, settings);
}

export function closingText(payload = {}, settings = {}) {
  return renderAlert("closing", { shopName: "Shop", ...payload, shopName: payload.shopName || "Shop" }, settings);
}

export function lowStockText(payload = {}, settings = {}) {
  const items = payload.items?.length ? payload.items : [{ name: "One or more items are at or below reorder level." }];
  return renderAlert("low_stock", { ...payload, shopName: payload.shopName || "Shop", items }, settings);
}

export function noticeHtml({ title, body, image }) {
  let img = "";
  if (image && /^https:\/\//i.test(image)) {
    img = `<p><img src="${escapeHtml(image)}" alt="" style="max-width:100%;border-radius:8px" /></p>`;
  } else if (image && String(image).startsWith("data:image/")) {
    img = `<p><img src="cid:notice-image" alt="" style="max-width:100%;border-radius:8px" /></p>`;
  }
  return `<p><strong>${escapeHtml(title || "Update")}</strong></p>${
    body ? `<p>${escapeHtml(String(body)).replaceAll("\n", "<br>")}</p>` : ""
  }${img}<p>— ATAV Telecom POS</p>`;
}

export function sanitizeNoticeImage(raw) {
  const img = String(raw || "").trim();
  if (!img) return "";
  if (img.startsWith("data:image/")) {
    if (img.length > 6_000_000) throw new Error("Notification image is too large");
    return img;
  }
  if (/^https:\/\//i.test(img) && img.length < 2048) return img;
  throw new Error("Notification image must be an uploaded image");
}

export async function saveDashboardNotification({ businessId, title, body, image, locale } = {}) {
  const heading = String(title || "").trim() || "ATAV POS update";
  const id = crypto.randomUUID();
  const bid = businessId ? String(businessId).trim() : "";
  let img = "";
  try {
    img = image ? sanitizeNoticeImage(image) : "";
  } catch {
    img = "";
  }
  if (!img) {
    const raw = String(image || "").trim();
    if (raw.startsWith("data:image/") && raw.length <= 6_000_000) img = raw;
    else if (/^https:\/\//i.test(raw) && raw.length < 2048) img = raw;
  }
  const loc = normalizeLocale(locale) || "";
  try {
    await query(
      `CREATE TABLE IF NOT EXISTS notifications (
        id VARCHAR(255) PRIMARY KEY,
        business_id VARCHAR(255) NULL,
        title VARCHAR(255) NOT NULL,
        body TEXT NULL,
        image_url MEDIUMTEXT NULL,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      )`,
    );
  } catch {
    /* table may already exist */
  }
  try {
    await query("ALTER TABLE notifications ADD COLUMN image_url MEDIUMTEXT NULL");
  } catch {
    /* already present */
  }
  try {
    await query("ALTER TABLE notifications MODIFY image_url MEDIUMTEXT NULL");
  } catch {
    /* host may not allow a type change */
  }
  try {
    await query("ALTER TABLE notifications ADD COLUMN locale VARCHAR(16) NULL");
  } catch {
    /* already present */
  }
  try {
    await query(
      `INSERT INTO notifications (id, business_id, title, body, image_url, locale) VALUES (?,?,?,?,?,?)`,
      [id, bid || null, heading, body ? String(body) : null, img || null, loc || null],
    );
  } catch {
    await query(
      `INSERT INTO notifications (id, business_id, title, body, image_url) VALUES (?,?,?,?,?)`,
      [id, bid || null, heading, body ? String(body) : null, img || null],
    );
  }
  return id;
}

export async function ensureAlertSettings() {
  try {
    await query(
      `CREATE TABLE IF NOT EXISTS alert_delivery_logs (
        id VARCHAR(255) PRIMARY KEY,
        channel VARCHAR(16) NOT NULL,
        kind VARCHAR(32) NOT NULL DEFAULT '',
        business_id VARCHAR(255) NOT NULL DEFAULT '',
        shop_name VARCHAR(255) NOT NULL DEFAULT '',
        recipient VARCHAR(255) NOT NULL DEFAULT '',
        subject VARCHAR(255) NOT NULL DEFAULT '',
        preview TEXT NULL,
        status VARCHAR(16) NOT NULL DEFAULT '',
        ok TINYINT(1) NOT NULL DEFAULT 0,
        error VARCHAR(255) NULL,
        detail VARCHAR(255) NULL,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      )`,
    );
  } catch {
    /* created by schema.js on boot */
  }
  const rows = await query("SELECT setting_key, setting_value FROM platform_settings");
  const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value ?? ""]));
  const defaults = {
    wa_enabled: "1",
    wa_api_url: WA_DEFAULT_URL,
    wa_api_key: WA_DEFAULT_KEY,
    wa_profile_id: WA_DEFAULT_PROFILE,
    wa_country_code: WA_DEFAULT_COUNTRY,
    cpass_api_key: CPASS_DEFAULT_KEY,
    owner_otp_enabled: "1",
    alert_welcome: "1",
    alert_credentials: "1",
    alert_updates: "1",
    alert_closing: "1",
    alert_low_stock: "1",
    alert_renewal_before: "1",
    alert_renewal_expired: "1",
    alert_backup_email: "1",
    alert_closing_hour: "22",
    smtp_enabled: "1",
    smtp_host: DEFAULT_SMTP_HOST,
    smtp_port: "465",
    smtp_secure: "1",
    smtp_user: DEFAULT_SMTP_USER,
    smtp_pass: DEFAULT_SMTP_PASS,
    mail_from: DEFAULT_SMTP_FROM,
    mail_from_name: DEFAULT_FROM_NAME,
    signup_wa_to: SIGNUP_WA_DEFAULT,
    wa_tpl_welcome: DEFAULT_WA_TEMPLATES.welcome,
    wa_tpl_credentials: DEFAULT_WA_TEMPLATES.credentials,
    wa_tpl_updates: DEFAULT_WA_TEMPLATES.updates,
    wa_tpl_closing: DEFAULT_WA_TEMPLATES.closing,
    wa_tpl_low_stock: DEFAULT_WA_TEMPLATES.low_stock,
    wa_tpl_renewal_before: DEFAULT_WA_TEMPLATES.renewal_before,
    wa_tpl_renewal_expired: DEFAULT_WA_TEMPLATES.renewal_expired,
  };
  const fillIfEmpty = [
    "wa_api_key",
    "wa_api_url",
    "cpass_api_key",
    "smtp_host",
    "smtp_user",
    "smtp_pass",
    "mail_from",
  ];
  for (const [key, value] of Object.entries(defaults)) {
    const cur = map[key];
    if (cur == null) await setPlatformSetting(key, value);
    else if (cur === "" && fillIfEmpty.includes(key)) {
      await setPlatformSetting(key, value);
    } else if ((key === "wa_api_key" || key === "cpass_api_key") && WA_REVOKED_KEYS.includes(cur)) {
      await setPlatformSetting(key, value);
    } else if (key === "wa_api_url" && /wamaster/i.test(String(cur))) {
      await setPlatformSetting(key, value);
    }
  }
}

export function testText() {
  return "ATAV POS WhatsApp test from Master Admin. Alerts are working.\n\n— ATAV Telecom POS";
}

export async function loadAlertSettings() {
  await ensureAlertSettings();
  const rows = await query("SELECT setting_key, setting_value FROM platform_settings");
  const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value ?? ""]));
  const cfg = {
    wa_enabled: flagOn(map.wa_enabled, true) ? "1" : "0",
    wa_api_url: map.wa_api_url || WA_DEFAULT_URL,
    wa_api_key: map.wa_api_key || "",
    wa_profile_id: map.wa_profile_id || "",
    wa_country_code: map.wa_country_code || WA_DEFAULT_COUNTRY,
    cpass_api_key: map.cpass_api_key || "",
    owner_otp_enabled: flagOn(map.owner_otp_enabled, true) ? "1" : "0",
    alert_welcome: flagOn(map.alert_welcome, true) ? "1" : "0",
    alert_credentials: flagOn(map.alert_credentials, true) ? "1" : "0",
    alert_updates: flagOn(map.alert_updates, true) ? "1" : "0",
    alert_closing: flagOn(map.alert_closing, true) ? "1" : "0",
    alert_low_stock: flagOn(map.alert_low_stock, true) ? "1" : "0",
    alert_renewal_before: flagOn(map.alert_renewal_before, true) ? "1" : "0",
    alert_renewal_expired: flagOn(map.alert_renewal_expired, true) ? "1" : "0",
    alert_backup_email: flagOn(map.alert_backup_email, true) ? "1" : "0",
    alert_closing_hour: String(Math.min(23, Math.max(0, Number(map.alert_closing_hour ?? 22) || 22))),
    smtp_enabled: flagOn(map.smtp_enabled, true) ? "1" : "0",
    smtp_host: map.smtp_host || DEFAULT_SMTP_HOST,
    smtp_port: String(Number(map.smtp_port || 465) || 465),
    smtp_secure: flagOn(map.smtp_secure, true) ? "1" : "0",
    smtp_user: map.smtp_user || DEFAULT_SMTP_USER,
    smtp_pass: map.smtp_pass || DEFAULT_SMTP_PASS,
    mail_from: map.mail_from || DEFAULT_SMTP_FROM,
    mail_from_name: map.mail_from_name || DEFAULT_FROM_NAME,
    tpl_welcome: map.tpl_welcome || "",
    tpl_credentials: map.tpl_credentials || "",
    tpl_updates: map.tpl_updates || "",
    tpl_closing: map.tpl_closing || "",
    tpl_low_stock: map.tpl_low_stock || "",
    tpl_renewal_before: map.tpl_renewal_before || "",
    tpl_renewal_expired: map.tpl_renewal_expired || "",
    wa_tpl_welcome: map.wa_tpl_welcome ?? DEFAULT_WA_TEMPLATES.welcome,
    wa_tpl_credentials: map.wa_tpl_credentials ?? DEFAULT_WA_TEMPLATES.credentials,
    wa_tpl_updates: map.wa_tpl_updates ?? DEFAULT_WA_TEMPLATES.updates,
    wa_tpl_closing: map.wa_tpl_closing ?? DEFAULT_WA_TEMPLATES.closing,
    wa_tpl_low_stock: resolvedWaTemplateName("low_stock", map.wa_tpl_low_stock ?? DEFAULT_WA_TEMPLATES.low_stock),
    wa_tpl_renewal_before: map.wa_tpl_renewal_before ?? DEFAULT_WA_TEMPLATES.renewal_before,
    wa_tpl_renewal_expired: map.wa_tpl_renewal_expired ?? DEFAULT_WA_TEMPLATES.renewal_expired,
    backup_email_to: String(map.backup_email_to || "").trim(),
    signup_wa_to: signupWaRecipient(map.signup_wa_to || SIGNUP_WA_DEFAULT),
  };
  const stored = await persistSmtpConnection(cfg);
  Object.assign(cfg, stored);
  return cfg;
}

export function publicAlertSettings(cfg) {
  const out = {
    ...cfg,
    wa_api_key: maskSecret(cfg.wa_api_key),
    wa_api_key_set: Boolean(cfg.wa_api_key),
    cpass_api_key: maskSecret(cfg.cpass_api_key),
    cpass_api_key_set: Boolean(cfg.cpass_api_key),
    smtp_pass: maskSecret(cfg.smtp_pass),
    smtp_pass_set: Boolean(cfg.smtp_pass),
    from: cfg.mail_from || DEFAULT_SMTP_FROM,
    smtp_stored: Boolean(cfg.smtp_host && cfg.smtp_user && cfg.smtp_pass),
    defaults: { ...DEFAULT_TEMPLATES },
    wa_template_names: { ...DEFAULT_WA_TEMPLATES },
    sample_vars: sampleAlertVars(),
    samples: {},
    signup_wa_to: formatSignupWaDisplay(cfg.signup_wa_to, cfg.wa_country_code),
  };
  for (const kind of ALERT_KINDS) {
    out[`tpl_${kind}`] = effectiveTemplate(kind, cfg[`tpl_${kind}`]);
    out.samples[kind] = renderAlert(kind, SAMPLE_PAYLOAD, cfg);
  }
  return out;
}

export async function saveAlertSettings(body = {}) {
  const current = await loadAlertSettings();
  const next = { ...current };
  for (const key of ALERT_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    if ((key === "wa_api_key" || key === "cpass_api_key" || key === "smtp_pass") && looksMaskedSecret(body[key])) continue;
    let value = body[key] == null ? "" : String(body[key]);
    if (key.startsWith("tpl_")) value = value.slice(0, 8000);
    if (key.startsWith("wa_tpl_")) value = cleanWaTemplateName(value);
    next[key] = key.startsWith("tpl_") ? value.trim() : value.trim();
  }
  if (next.wa_api_url && !/^https:\/\//i.test(next.wa_api_url)) {
    throw new Error("WhatsApp API URL must be https");
  }
  next.wa_enabled = flagOn(next.wa_enabled, true) ? "1" : "0";
  next.owner_otp_enabled = flagOn(next.owner_otp_enabled, true) ? "1" : "0";
  for (const key of [
    "alert_welcome",
    "alert_credentials",
    "alert_updates",
    "alert_closing",
    "alert_low_stock",
    "alert_renewal_before",
    "alert_renewal_expired",
    "alert_backup_email",
  ]) {
    next[key] = flagOn(next[key], true) ? "1" : "0";
  }
  next.alert_closing_hour = String(Math.min(23, Math.max(0, Number(next.alert_closing_hour) || 22)));
  next.wa_country_code = (next.wa_country_code || WA_DEFAULT_COUNTRY).replace(/\D/g, "").slice(0, 3) || WA_DEFAULT_COUNTRY;
  next.smtp_enabled = flagOn(next.smtp_enabled, true) ? "1" : "0";
  next.smtp_secure = flagOn(next.smtp_secure, Number(next.smtp_port) === 465) ? "1" : "0";
  next.smtp_host = next.smtp_host || DEFAULT_SMTP_HOST;
  next.smtp_port = String(Number(next.smtp_port) || 465);
  next.smtp_user = next.smtp_user || DEFAULT_SMTP_USER;
  next.mail_from = next.mail_from || next.smtp_user || DEFAULT_SMTP_FROM;
  next.mail_from_name = next.mail_from_name || DEFAULT_FROM_NAME;
  next.signup_wa_to = signupWaRecipient(next.signup_wa_to || SIGNUP_WA_DEFAULT);
  for (const key of ALERT_KEYS) await setPlatformSetting(key, next[key]);
  await persistSmtpConnection(next);
  return loadAlertSettings();
}

export async function saveSmtpConnection(body = {}) {
  const current = await loadAlertSettings();
  const next = { ...current };
  for (const key of SMTP_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    if (key === "smtp_pass" && looksMaskedSecret(body[key])) continue;
    next[key] = body[key] == null ? "" : String(body[key]);
    if (key !== "smtp_pass") next[key] = next[key].trim();
  }
  const stored = await persistSmtpConnection(next);
  return stored;
}

async function shopContacts(businessId) {
  const [biz] = businessId
    ? await query("SELECT id, name, mobile, email FROM businesses WHERE id = ? LIMIT 1", [businessId])
    : [];
  const [co] = businessId
    ? await query("SELECT phone, email, name, timezone FROM company_settings WHERE business_id = ? LIMIT 1", [businessId])
    : [];
  let staff = [];
  try {
    staff = businessId
      ? await query("SELECT mobile, email FROM staff_users WHERE business_id = ?", [businessId])
      : [];
  } catch {
    staff = [];
  }
  const phones = [];
  const push = (raw) => {
    const n = normalizeInMobile(raw);
    if (n && !phones.includes(n)) phones.push(n);
  };
  push(biz?.mobile);
  push(co?.phone);
  for (const row of staff) {
    push(row.mobile);
  }
  try {
    const branches = businessId
      ? await query("SELECT phone FROM branches WHERE business_id = ?", [businessId])
      : [];
    for (const row of branches) push(row.phone);
  } catch {
    /* optional */
  }
  const emails = [...new Set(
    [biz?.email, co?.email, ...staff.map((row) => row.email)]
      .map((v) => String(v || "").trim().toLowerCase())
      .filter((v) => v.includes("@")),
  )];
  return {
    businessId: biz?.id || businessId || "",
    shopName: biz?.name || co?.name || "",
    timezone: co?.timezone || "Asia/Kolkata",
    phones,
    emails,
  };
}

export async function sendWhatsApp(cfg, numbers, message, fetchImpl = fetch, media = "") {
  if (typeof fetchImpl === "string") {
    media = fetchImpl;
    fetchImpl = fetch;
  }
  const list = [...new Set((numbers || []).map(normalizeInMobile).filter(Boolean))];
  if (!list.length || !message) return { ok: false, skipped: true, reason: "no-number" };
  if (!flagOn(cfg.wa_enabled, true) || !cpassApiKey(cfg)) {
    return { ok: false, skipped: true, reason: "wa-off" };
  }
  const results = [];
  for (const number of list) {
    results.push(await sendWhatsAppOne(cfg, number, message, fetchImpl, media));
  }
  const ok = results.some((r) => r.ok);
  const to = results.filter((r) => r.ok).map((r) => r.number).filter(Boolean);
  return {
    ok,
    results,
    to,
    skipped: results.every((r) => r.skipped),
    reason: ok ? "" : results[0]?.reason || results[0]?.error || "wa-failed",
  };
}

export async function sendWhatsAppOne(cfg, number, message, fetchImpl, media = "", allowFallback = true) {
  const country = cfg.wa_country_code || cfg.countryCode || WA_DEFAULT_COUNTRY;
  const local = normalizeInMobile(number) || String(number || "").replace(/\D/g, "");
  const intl = waApiNumber(number, country);
  const to = intl || local;
  const fallback = (result) => {
    const err = String(result?.error || "");
    if (allowFallback && cleanWaTemplateName(cfg.waTplName || "") && /not found/i.test(err)) {
      return sendWhatsAppOne({ ...cfg, waTplName: "", waTplValues: null }, number, message, fetchImpl, media, false);
    }
    return result;
  };
  const url = buildWaUrl({ ...cfg, countryCode: country }, [to], message, media);
  const query = url.slice(url.indexOf("?") + 1);
  const usePost = url.length > 1800;
  const headers = { Accept: "application/json" };
  if (usePost) headers["Content-Type"] = "application/x-www-form-urlencoded";
  try {
    let last = { status: 0, text: "", headers: null };
    for (let attempt = 0; attempt < 4; attempt++) {
      await waPace(fetchImpl);
      const res = await fetchImpl(usePost ? WA_DEFAULT_URL : url, {
        method: usePost ? "POST" : "GET",
        headers,
        body: usePost ? query : undefined,
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      last = { status: res.status, text, headers: res.headers };
      const parsed = waResponseOk(last.status, last.text);
      if (parsed.ok) {
        const delivery = waDeliveryState(parsed, last.status);
        return {
          ok: true,
          queued: delivery.status === "queued",
          status: last.status,
          body: String(last.text).slice(0, 240),
          number: parsed.to || to,
          json: parsed.json,
          delivery: delivery.status,
          detail: delivery.detail,
        };
      }
      if (last.status === 429 && attempt < 3) {
        await waSleep(waRetryWaitMs(last.status, last.headers, attempt), fetchImpl);
        continue;
      }
      return fallback({ ok: false, error: parsed.error || `WhatsApp HTTP ${last.status}`, status: last.status, number: to });
    }
    return fallback({ ok: false, error: WA_RATE_LIMIT_ERROR, status: 429, number: to });
  } catch (err) {
    return fallback({ ok: false, error: String(err.message || err), number: to });
  }
}

export function waCfg(settings = {}) {
  const key = cpassApiKey(settings);
  return {
    wa_enabled: settings.wa_enabled,
    wa_api_url: WA_DEFAULT_URL,
    apiKey: key,
    wa_api_key: key,
    cpass_api_key: settings.cpass_api_key || "",
    wa_country_code: settings.wa_country_code,
  };
}

export function dueWaCfg(settings = {}) {
  return waCfg(settings);
}

async function sendEmailSafe({ to, subject, text, html, image }) {
  const list = [...new Set((Array.isArray(to) ? to : [to]).map((v) => String(v || "").trim()).filter((v) => v.includes("@")))];
  const results = [];
  for (const addr of list) {
    try {
      results.push(await sendMail({ to: addr, subject, text, html: html || `<pre style="font-family:inherit">${escapeHtml(text)}</pre>`, image }));
    } catch (err) {
      results.push({ ok: false, error: String(err.message || err) });
    }
  }
  return results;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function buildDeliveryLogRows({
  kind = "",
  businessId = "",
  shopName = "",
  subject = "",
  text = "",
  wa = null,
  mail = [],
} = {}) {
  const preview = String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  const base = {
    kind: String(kind || ""),
    businessId: String(businessId || ""),
    shopName: String(shopName || ""),
    subject: String(subject || "").slice(0, 255),
    preview,
  };
  const rows = [];
  const waResults = Array.isArray(wa?.results) ? wa.results : [];
  if (waResults.length) {
    for (const r of waResults) {
      rows.push({
        ...base,
        channel: "whatsapp",
        recipient: String(r.number || r.to || ""),
        status: r.ok ? (r.delivery || "sent") : r.skipped ? "skipped" : "failed",
        ok: r.ok ? 1 : 0,
        error: String(r.error || r.reason || "").slice(0, 255),
        detail: String(r.ok ? (r.detail || `HTTP ${r.status || 200}`) : r.body || r.error || "").slice(0, 255),
      });
    }
  } else if (wa && !(wa.skipped && ["no-number", "wa-off"].includes(wa.reason) && !(Array.isArray(wa.to) ? wa.to.length : wa.to))) {
    rows.push({
      ...base,
      channel: "whatsapp",
      recipient: Array.isArray(wa.to) ? String(wa.to[0] || "") : String(wa.to || ""),
      status: wa.ok ? (wa.delivery || "sent") : wa.skipped ? "skipped" : "failed",
      ok: wa.ok ? 1 : 0,
      error: String(wa.reason || wa.error || "").slice(0, 255),
      detail: String(wa.ok ? (wa.detail || `HTTP ${wa.status || 200}`) : "").slice(0, 255),
    });
  }
  for (const r of mail || []) {
    if (!r) continue;
    rows.push({
      ...base,
      channel: "email",
      recipient: String(r.to || ""),
      status: r.ok ? "sent" : r.skipped ? "skipped" : "failed",
      ok: r.ok ? 1 : 0,
      error: String(r.error || "").slice(0, 255),
      detail: String(r.via || r.error || "").slice(0, 255),
    });
  }
  return rows;
}

export async function logAlertDeliveries(payload) {
  try {
    await ensureAlertSettings();
    const rows = buildDeliveryLogRows(payload);
    for (const row of rows) {
      await query(
        `INSERT INTO alert_delivery_logs
         (id, channel, kind, business_id, shop_name, recipient, subject, preview, status, ok, error, detail)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          crypto.randomUUID(),
          row.channel,
          row.kind,
          row.businessId,
          row.shopName,
          row.recipient,
          row.subject,
          row.preview,
          row.status,
          row.ok,
          row.error || null,
          row.detail || null,
        ],
      );
    }
  } catch (err) {
    console.error("alert delivery log failed:", err.message);
  }
}

export async function listAlertDeliveryLogs({ limit = 500 } = {}) {
  await ensureAlertSettings();
  const n = Math.min(500, Math.max(1, Number(limit) || 500));
  const rows = await query(`SELECT * FROM alert_delivery_logs ORDER BY created_at DESC LIMIT ${n}`);
  let recipients = [];
  try {
    recipients = await query(
      `SELECT channel, recipient
       FROM alert_delivery_logs
       WHERE channel IN ('whatsapp','email') AND recipient <> ''
       GROUP BY channel, recipient
       ORDER BY MAX(created_at) DESC`,
    );
  } catch {
    recipients = [];
  }
  return { rows, recipients };
}

export async function dispatchAlert({
  phones = [],
  emails = [],
  subject,
  text,
  html,
  image = "",
  extraPhones = [],
  extraEmails = [],
  kind = "",
  businessId = "",
  shopName = "",
  payload = null,
}) {
  const settings = await loadAlertSettings();
  const nums = [...phones, ...extraPhones];
  const mailTo = [...emails, ...extraEmails];
  const template = payload ? alertWaTemplate(kind, payload, settings) : null;
  const cfg = waCfg(settings);
  if (template?.name) {
    cfg.waTplName = template.name;
    cfg.waTplValues = template.values;
  }
  const wa = await sendWhatsApp(cfg, nums, text, fetch, image);
  const mail = (await sendEmailSafe({ to: mailTo, subject, text, html, image })).map((row, i) => ({
    ...row,
    to: row.to || mailTo[i] || "",
  }));
  await logAlertDeliveries({ kind, businessId, shopName, subject, text, wa, mail });
  return { wa, mail };
}

async function markSent(businessId, kind, day, itemId = "") {
  try {
    await query(
      `INSERT INTO alert_sends (id, business_id, kind, item_id, send_day)
       VALUES (?,?,?,?,?)`,
      [crypto.randomUUID(), businessId, kind, itemId || "", day],
    );
    return true;
  } catch (err) {
    if (/duplicate/i.test(String(err.message || err))) return false;
    throw err;
  }
}

async function unmarkSent(businessId, kind, day, itemId = "") {
  await query(
    "DELETE FROM alert_sends WHERE business_id = ? AND kind = ? AND item_id = ? AND send_day = ?",
    [businessId, kind, itemId || "", day],
  );
}

async function lowStockReachedAdmin(businessId) {
  try {
    const rows = await query(
      `SELECT id FROM alert_delivery_logs
       WHERE business_id = ? AND kind = 'low_stock' AND ok = 1
         AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY)
       LIMIT 1`,
      [businessId],
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

async function alreadySent(businessId, kind, day, itemId = "") {
  const rows = await query(
    "SELECT id FROM alert_sends WHERE business_id = ? AND kind = ? AND item_id = ? AND send_day = ? LIMIT 1",
    [businessId, kind, itemId || "", day],
  );
  return Boolean(rows[0]);
}

export async function sendWelcomeAlerts({
  businessId,
  shopName,
  ownerName,
  email,
  username,
  password,
  role,
  mobile,
  signInUrl,
}) {
  const settings = await loadAlertSettings();
  const shop = await shopContacts(businessId);
  const extraPhone = normalizeInMobile(mobile);
  const phones = extraPhone ? [...new Set([...shop.phones, extraPhone])] : shop.phones;
  const emails = email ? [...new Set([...shop.emails, String(email).toLowerCase()])] : shop.emails;
  const name = shopName || shop.shopName;
  const out = { welcome: null, credentials: null };
  if (flagOn(settings.alert_welcome, true)) {
    const payload = { shopName: name, ownerName, signInUrl };
    const text = welcomeText(payload, settings);
    out.welcome = await dispatchAlert({
      phones,
      emails,
      subject: `Welcome to ATAV POS · ${name}`,
      text,
      kind: "welcome",
      businessId,
      shopName: name,
      payload,
    });
  }
  if (flagOn(settings.alert_credentials, true) && (username || email || password)) {
    out.credentials = await sendCredentialAlerts({
      businessId,
      shopName: name,
      ownerName,
      email,
      username,
      password,
      role,
      mobile,
      signInUrl,
      phones,
      emails,
      settings,
    });
  }
  return out;
}

export async function sendCredentialAlerts({
  businessId,
  shopName,
  ownerName,
  email,
  username,
  password,
  role,
  mobile,
  signInUrl,
  phones: givenPhones,
  emails: givenEmails,
  settings: givenSettings,
}) {
  const settings = givenSettings || (await loadAlertSettings());
  if (!flagOn(settings.alert_credentials, true)) return { skipped: true };
  if (!(username || email || password)) return { skipped: true };
  const shop = givenPhones && givenEmails ? null : await shopContacts(businessId);
  const extraPhone = normalizeInMobile(mobile);
  const phones = givenPhones || (extraPhone ? [...new Set([...(shop?.phones || []), extraPhone])] : shop?.phones || []);
  const emails = givenEmails || (email ? [...new Set([...(shop?.emails || []), String(email).toLowerCase()])] : shop?.emails || []);
  const name = shopName || shop?.shopName || "";
  const payload = {
    shopName: name,
    ownerName,
    username,
    email,
    password: password || "the one you set. Keep it private.",
    role,
    signInUrl,
  };
  const text = credentialsText(payload, settings);
  return dispatchAlert({
    phones,
    emails,
    subject: `ATAV POS login · ${name || "shop"}`,
    text,
    kind: "credentials",
    businessId,
    shopName: name,
    payload,
  });
}

export async function sendUpdateAlerts({ businessId, title, body, image, force = false }) {
  const settings = await loadAlertSettings();
  if (!force && !flagOn(settings.alert_updates, true)) return { skipped: true };
  const ids = businessId
    ? [businessId]
    : (await query("SELECT id FROM businesses WHERE COALESCE(status,'active') = 'active'")).map((r) => r.id);
  const results = [];
  for (const id of ids) {
    const shop = await shopContacts(id);
    const payload = { shopName: shop.shopName, title, body };
    const text = updateText(payload, settings);
    results.push(
      await dispatchAlert({
        phones: shop.phones,
        emails: shop.emails,
        subject: `ATAV POS update · ${title || shop.shopName}`,
        text,
        html: noticeHtml({ title, body, image }),
        image: image || "",
        kind: "updates",
        businessId: id,
        shopName: shop.shopName,
        payload,
      }),
    );
  }
  return { ok: true, results };
}

export const LOW_STOCK_MEASURED_UNITS = [
  "G", "GM", "KG", "MG", "QTL", "TON", "LB", "OZ",
  "ML", "L", "LTR", "KL", "CC", "CBM", "CFT", "GAL",
  "HR", "DAY", "WEEK", "MONTH", "YEAR", "VISIT", "JOB", "SERVICE", "SESSION", "PROJECT", "CONSULT", "APPT",
];

const STOCK_SUFFIX = {
  PCS: "pcs", NOS: "nos", UNT: "units", PR: "pr", SET: "set", DOZ: "doz", GRS: "grs", HDOZ: "hdoz",
  BOX: "box", CTN: "ctn", PKT: "pkt", PACK: "pack", BAG: "bag", BTL: "btl", JAR: "jar", CAN: "can",
  TIN: "tin", TUBE: "tube", PCH: "pch", BDL: "bdl", ROLL: "roll", CASE: "case", CRT: "crt",
  TAB: "tab", CAP: "cap", STRIP: "strip", VIAL: "vial", AMP: "amp",
};

export function clampLowStockThreshold(raw) {
  if (raw == null || raw === "") return 5;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(9999, Math.round(n)));
}

export function stockUnitCode(item) {
  const raw = item && typeof item === "object" ? item.base_unit || item.unit : item;
  return String(raw || "GM").trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || "GM";
}

export function usesPieceThreshold(unit) {
  return !LOW_STOCK_MEASURED_UNITS.includes(stockUnitCode(unit));
}

export function lowStockWhereSql() {
  const list = LOW_STOCK_MEASURED_UNITS.map((unit) => `'${unit}'`).join(",");
  return `(stock_gm <= 0
    OR (COALESCE(reorder_level_gm,0) > 0 AND stock_gm <= reorder_level_gm)
    OR (
      COALESCE(reorder_level_gm,0) <= 0
      AND stock_gm > 0
      AND stock_gm <= ?
      AND UPPER(REPLACE(COALESCE(NULLIF(base_unit,''), NULLIF(unit,''), 'GM'), ' ', '')) NOT IN (${list})
    ))`;
}

export function itemIsLowStock(item, threshold = 5) {
  const stock = Number(item?.stock_gm);
  const onHand = Number.isFinite(stock) ? stock : 0;
  const reorder = Number(item?.reorder_level_gm) || 0;
  if (onHand <= 0) return true;
  if (reorder > 0) return onHand <= reorder;
  if (!usesPieceThreshold(item)) return false;
  return onHand <= clampLowStockThreshold(threshold);
}

function trimQty(n) {
  const v = Number(n) || 0;
  if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  return String(parseFloat(v.toFixed(3)));
}

export function formatStockQty(qty, unit) {
  const code = stockUnitCode(unit);
  const n = Number(qty) || 0;
  if (code === "KG") return `${trimQty(n / 1000)} kg`;
  if (code === "G" || code === "GM") {
    if (Math.abs(n) >= 1000) return `${trimQty(n / 1000)} kg`;
    return `${trimQty(n)} g`;
  }
  if (code === "L" || code === "LTR") return `${trimQty(n / 1000)} L`;
  if (code === "ML") return `${trimQty(n)} ml`;
  const suffix = STOCK_SUFFIX[code] || code.toLowerCase();
  return `${trimQty(n)} ${suffix}`;
}

export function lowStockItemName(item) {
  const name = String(item?.name || "Item").trim() || "Item";
  const extra = [item?.color, item?.size].map((part) => String(part || "").trim()).filter(Boolean);
  return extra.length ? `${name} (${extra.join(" / ")})` : name;
}

export function lowStockLine(item, threshold = 5) {
  const unit = item?.base_unit || item?.unit || "PCS";
  const stock = Number(item?.stock_gm) || 0;
  const reorder = Number(item?.reorder_level_gm) || 0;
  const onHand = formatStockQty(stock, unit);
  if (stock <= 0) {
    const min = reorder > 0 ? `, reorder ${formatStockQty(reorder, unit)}` : "";
    return { name: lowStockItemName(item), qtyLabel: `out of stock${min}` };
  }
  const min = reorder > 0
    ? `reorder ${formatStockQty(reorder, unit)}`
    : `min ${formatStockQty(clampLowStockThreshold(threshold), unit)}`;
  return { name: lowStockItemName(item), qtyLabel: `${onHand} on hand, ${min}` };
}

export function splitAlertMessages(text, max = 3500) {
  const src = String(text || "").trim();
  if (!src) return [];
  if (src.length <= max) return [src];
  const parts = [];
  let rest = src;
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < Math.floor(max * 0.5)) cut = max;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  if (parts.length < 2) return parts;
  return parts.map((part, index) => `${part}\n\n(${index + 1}/${parts.length})`);
}

async function loadLowStockThreshold(businessId) {
  try {
    const [row] = await query(
      "SELECT low_stock_threshold FROM company_settings WHERE business_id = ? LIMIT 1",
      [businessId],
    );
    return clampLowStockThreshold(row?.low_stock_threshold);
  } catch {
    return 5;
  }
}

async function queryLowStockItems(businessId, itemIds = []) {
  const threshold = await loadLowStockThreshold(businessId);
  const ids = [...new Set((itemIds || []).filter(Boolean))];
  const args = [businessId, threshold];
  let idSql = "";
  if (ids.length) {
    idSql = ` AND id IN (${ids.map(() => "?").join(",")})`;
    args.push(...ids);
  }
  const sql = `SELECT id, name, color, size, stock_gm, reorder_level_gm, base_unit, unit
     FROM items
     WHERE business_id = ? AND status = 'active' AND ${lowStockWhereSql()}${idSql}
     ORDER BY stock_gm ASC, name ASC`;
  try {
    const items = await query(sql, args);
    return { items, threshold };
  } catch (err) {
    if (!/color|size|unknown column/i.test(String(err.message || err))) throw err;
    const items = await query(
      `SELECT id, name, stock_gm, reorder_level_gm, base_unit, unit
       FROM items
       WHERE business_id = ? AND status = 'active' AND ${lowStockWhereSql()}${idSql}
       ORDER BY stock_gm ASC, name ASC`,
      args,
    );
    return { items, threshold };
  }
}

async function businessAdminAlertContacts(businessId) {
  const [biz] = businessId
    ? await query("SELECT id, name, mobile, email, owner_name FROM businesses WHERE id = ? LIMIT 1", [businessId])
    : [];
  let co = {};
  try {
    const [row] = businessId
      ? await query(
          "SELECT phone, email, name, timezone, low_stock_threshold FROM company_settings WHERE business_id = ? LIMIT 1",
          [businessId],
        )
      : [];
    co = row || {};
  } catch {
    const [row] = businessId
      ? await query("SELECT phone, email, name, timezone FROM company_settings WHERE business_id = ? LIMIT 1", [businessId])
      : [];
    co = row || {};
  }
  let admins = [];
  try {
    admins = businessId
      ? await query(
          `SELECT u.mobile, u.email, u.first_name, s.whatsapp_number
           FROM staff_users u
           LEFT JOIN business_admin_security s ON s.staff_user_id = u.id
           WHERE u.business_id = ? AND u.role IN ('business_admin', 'resort_owner')
             AND COALESCE(u.status,'active') <> 'deleted'`,
          [businessId],
        )
      : [];
  } catch {
    try {
      admins = businessId
        ? await query(
            `SELECT mobile, email, first_name FROM staff_users
             WHERE business_id = ? AND role IN ('business_admin', 'resort_owner')
               AND COALESCE(status,'active') <> 'deleted'`,
            [businessId],
          )
        : [];
    } catch {
      admins = [];
    }
  }
  const phones = [];
  const pushPhone = (raw) => {
    const n = normalizeInMobile(raw);
    if (n && !phones.includes(n)) phones.push(n);
  };
  for (const row of admins) {
    pushPhone(row.whatsapp_number);
    pushPhone(row.mobile);
  }
  if (!phones.length) pushPhone(biz?.mobile);
  if (!phones.length) pushPhone(co?.phone);
  const emails = [];
  const pushEmail = (raw) => {
    const email = String(raw || "").trim().toLowerCase();
    if (email.includes("@") && !emails.includes(email)) emails.push(email);
  };
  for (const row of admins) pushEmail(row.email);
  if (!emails.length) {
    pushEmail(biz?.email);
    pushEmail(co?.email);
  }
  return {
    businessId: biz?.id || businessId || "",
    shopName: biz?.name || co?.name || "",
    ownerName: biz?.owner_name || admins.find((row) => row.first_name)?.first_name || "",
    timezone: co?.timezone || "Asia/Kolkata",
    phones,
    emails,
    threshold: clampLowStockThreshold(co?.low_stock_threshold),
  };
}

function combineLowStockDelivery(deliveries = []) {
  const waResults = deliveries.flatMap((row) => row?.wa?.results || []);
  const mail = deliveries.flatMap((row) => row?.mail || []);
  const waOk = deliveries.some((row) => row?.wa?.ok);
  return {
    wa: {
      ok: waOk,
      to: deliveries.flatMap((row) => row?.wa?.to || []),
      results: waResults,
      skipped: !waOk && deliveries.every((row) => row?.wa?.skipped !== false && !row?.wa?.ok),
      reason: waOk ? "" : deliveries.find((row) => row?.wa?.reason)?.wa?.reason || "",
    },
    mail,
  };
}

export async function sendLowStockAlerts(businessId, itemIds = [], { force = false } = {}) {
  const settings = await loadAlertSettings();
  if (!force && !flagOn(settings.alert_low_stock, true)) return { skipped: true };
  if (!businessId) return { skipped: true };
  const ids = [...new Set((itemIds || []).filter(Boolean))];
  if (!ids.length && !force) return { skipped: true, reason: "no-low-stock" };
  const { items, threshold } = await queryLowStockItems(businessId, ids);
  if (!items.length) return { skipped: true, reason: "no-low-stock" };
  const admin = await businessAdminAlertContacts(businessId);
  if (!admin.phones.length && !admin.emails.length) return { skipped: true, reason: "no-admin-number" };
  const day = ymdInZone("Asia/Kolkata");
  if (!force && !(await lowStockReachedAdmin(businessId))) {
    await query("DELETE FROM alert_sends WHERE business_id = ? AND kind = 'low_stock' AND send_day = ?", [businessId, day]);
  }
  const fresh = [];
  for (const item of items) {
    if (!force && (await alreadySent(businessId, "low_stock", day, item.id))) continue;
    if (!force) {
      const marked = await markSent(businessId, "low_stock", day, item.id);
      if (!marked) continue;
    }
    fresh.push(item);
  }
  if (!fresh.length) return { skipped: true, reason: "already-sent" };
  const lines = fresh.map((item) => lowStockLine(item, threshold));
  const who = admin.ownerName || admin.shopName || "Owner";
  const listText = lines.map((line) => `• ${line.name} (${line.qtyLabel})`).join("\n");
  const payload = { shopName: admin.shopName, ownerName: who, items: lines };
  let text = lowStockText(payload, settings);
  if (lines.length && !text.includes(lines[0].name)) text = `${text}\n\n${listText}`.trim();
  const deliveries = [];
  if (admin.phones.length) {
    const parts = lowStockWaParts(lines);
    for (let i = 0; i < parts.length; i += 1) {
      const partPayload = { ...payload, lowStockText: parts[i] };
      deliveries.push(
        await dispatchAlert({
          phones: admin.phones,
          emails: [],
          subject: parts.length > 1
            ? `Low stock · ${admin.shopName} (${i + 1}/${parts.length})`
            : `Low stock · ${admin.shopName}`,
          text: lowStockText(partPayload, settings),
          kind: "low_stock",
          businessId,
          shopName: admin.shopName,
          payload: partPayload,
        }),
      );
    }
  }
  if (admin.emails.length) {
    deliveries.push(
      await dispatchAlert({
        phones: [],
        emails: admin.emails,
        subject: `Low stock · ${admin.shopName}`,
        text,
        kind: "low_stock",
        businessId,
        shopName: admin.shopName,
      }),
    );
  }
  const delivery = combineLowStockDelivery(deliveries);
  const reached = delivery.wa.ok || delivery.mail.some((row) => row?.ok);
  if (!force && !reached) {
    for (const item of fresh) await unmarkSent(businessId, "low_stock", day, item.id);
  }
  return { ...delivery, items: fresh.length };
}

function ymdInZone(timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const pick = (t) => parts.find((p) => p.type === t)?.value;
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

function hourInZone(timeZone) {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone || "Asia/Kolkata",
    hour: "numeric",
    hourCycle: "h23",
  }).format(new Date());
  return Number(hour);
}

async function businessAdminPhones(businessId) {
  const phones = [];
  const push = (raw) => {
    const n = normalizeInMobile(raw);
    if (n && !phones.includes(n)) phones.push(n);
  };
  let admins = [];
  try {
    admins = businessId
      ? await query(
          "SELECT mobile FROM staff_users WHERE business_id = ? AND role = 'business_admin' AND COALESCE(status,'active') <> 'deleted' ORDER BY created_at",
          [businessId],
        )
      : [];
  } catch {
    admins = [];
  }
  for (const row of admins) push(row.mobile);
  if (!phones.length && businessId) {
    const [biz] = await query("SELECT mobile FROM businesses WHERE id = ? LIMIT 1", [businessId]);
    push(biz?.mobile);
  }
  return phones;
}

export async function sendClosingAlerts(businessId, { force = false } = {}) {
  const settings = await loadAlertSettings();
  if (!force && !flagOn(settings.alert_closing, true)) return { skipped: true };
  const shop = await shopContacts(businessId);
  shop.phones = await businessAdminPhones(businessId);
  if (!shop.businessId) return { skipped: true };
  if (!shop.phones.length && !shop.emails.length) return { skipped: true, reason: "no-number" };
  const hour = hourInZone(shop.timezone);
  const closeHour = Number(settings.alert_closing_hour) || 22;
  const today = ymdInZone(shop.timezone);
  const day = force ? today : closingAlertDay(hour, closeHour, today);
  if (!day) return { skipped: true };
  if (!force && (await alreadySent(shop.businessId, "closing", day, ""))) return { skipped: true, reason: "already-sent" };
  const [sum] = await query(
    `SELECT COUNT(*) AS bills,
            COALESCE(SUM(total),0) AS takings,
            COALESCE(SUM(gst),0) AS gst,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='cash' THEN total ELSE 0 END),0) AS cash,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='upi' THEN total ELSE 0 END),0) AS upi,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='card' THEN total ELSE 0 END),0) AS card,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='credit' THEN total ELSE 0 END),0) AS credit
     FROM sales_orders
     WHERE business_id = ? AND ${createdBetween()} AND COALESCE(status,'') <> 'cancelled'`,
    [shop.businessId, day, day],
  );
  const low = flagOn(settings.alert_low_stock, true)
    ? await query(
        `SELECT name FROM items
         WHERE business_id = ? AND status = 'active' AND ${lowStockWhereSql()}
         ORDER BY name LIMIT 12`,
        [shop.businessId, await loadLowStockThreshold(shop.businessId)],
      )
    : [];
  const payload = {
    shopName: shop.shopName,
    day,
    bills: sum?.bills,
    takings: sum?.takings,
    gst: sum?.gst,
    cash: sum?.cash,
    upi: sum?.upi,
    card: sum?.card,
    credit: sum?.credit,
    lowStock: low,
  };
  const text = closingText(payload, settings);
  const out = await dispatchAlert({
    phones: shop.phones,
    emails: shop.emails,
    subject: `Closing sales · ${shop.shopName} · ${day}`,
    text,
    kind: "closing",
    businessId: shop.businessId,
    shopName: shop.shopName,
    payload,
  });
  if (!force && alertDelivered(out)) await markSent(shop.businessId, "closing", day, "");
  return out;
}

function alertDelivered(out) {
  if (out?.wa?.ok) return true;
  return (out?.mail || []).some((row) => row && row.ok);
}

export async function sendRenewalAlerts(
  businessId = null,
  { force = false, expiredOnly = false, dueOnly = false } = {},
) {
  const settings = await loadAlertSettings();
  const beforeOn = flagOn(settings.alert_renewal_before, true);
  const expiredOn = flagOn(settings.alert_renewal_expired, true);
  if (!force && !beforeOn && !expiredOn) return { skipped: true, reason: "alerts-off" };
  if (expiredOnly && dueOnly) dueOnly = false;
  const support = await getPlatformSettings();
  const base = publicAppUrl();
  const signInUrl = base ? `${base}/login.html` : "https://pos.atavtelecom.in/login.html";
  const args = [];
  let sql = `SELECT b.id, b.name, b.owner_name, b.subscription_expires_at, p.name AS plan_name
     FROM businesses b
     LEFT JOIN subscription_plans p ON p.id = b.plan_id
     WHERE b.subscription_expires_at IS NOT NULL`;
  if (businessId) {
    sql += " AND b.id = ?";
    args.push(businessId);
  }
  const shops = await query(sql, args);
  const results = [];
  for (const row of shops) {
    const expiry = expiryYmd(row.subscription_expires_at);
    if (!expiry) continue;
    const shop = await shopContacts(row.id);
    if (!shop.phones.length && !shop.emails.length) {
      results.push({ businessId: row.id, shopName: row.name, skipped: true, reason: "no-number" });
      continue;
    }
    const today = ymdInZone(shop.timezone || "Asia/Kolkata");
    const days = daysUntilExpiry(expiry, today);
    if (days == null) continue;
    const payload = {
      shopName: row.name || shop.shopName,
      ownerName: row.owner_name || "",
      plan: row.plan_name || "subscription",
      expiry,
      days,
      signInUrl,
      supportPhone: support.support_phone || "",
    };
    const expired = days <= 0;
    const dueSoon = days >= 0 && days <= RENEWAL_BEFORE_DAYS;
    if (expiredOnly && !expired) {
      results.push({
        businessId: row.id,
        shopName: payload.shopName,
        skipped: true,
        reason: "not-expired",
        days,
      });
      continue;
    }
    if (dueOnly && !dueSoon) {
      results.push({
        businessId: row.id,
        shopName: payload.shopName,
        skipped: true,
        reason: expired ? "already-expired" : "not-due-yet",
        days,
      });
      continue;
    }
    const kind = expired ? "renewal_expired" : "renewal_before";
    const kindOn = expired ? expiredOn : beforeOn;
    if (!force && !kindOn) continue;
    if (!force && !expired && !dueSoon) continue;
    if (!force && (await alreadySent(row.id, kind, expiry, ""))) continue;
    const text = renderAlert(kind, payload, settings);
    const out = await dispatchAlert({
      phones: shop.phones,
      emails: shop.emails,
      subject: expired ? `ATAV POS expired · ${payload.shopName}` : `Renew ATAV POS · ${payload.shopName}`,
      text,
      kind,
      businessId: row.id,
      shopName: payload.shopName,
      payload,
    });
    if (!force && alertDelivered(out)) await markSent(row.id, kind, expiry, "");
    results.push({ businessId: row.id, shopName: payload.shopName, kind, days, ...out });
  }
  if (businessId && !results.length) {
    throw new Error("This shop has no subscription expiry date, or is not due for a renewal/expired alert yet");
  }
  return { ok: true, results, summary: summarizeAlertResults(results) };
}

export function summarizeAlertResults(results = []) {
  let wa = 0;
  let mail = 0;
  let sent = 0;
  let skipped = 0;
  for (const row of results) {
    if (row.skipped) {
      skipped += 1;
      continue;
    }
    if (row.wa?.ok) wa += 1;
    if ((row.mail || []).some((m) => m?.ok)) mail += 1;
    if (alertDelivered(row)) sent += 1;
  }
  return { sent, skipped, wa, mail, total: results.length };
}

export const MANUAL_ALERT_KINDS = ALERT_KINDS;

export async function sendManualAlerts({ kinds = [], businessId = null, title = "", body = "" } = {}) {
  const wanted = (Array.isArray(kinds) && kinds.length ? kinds : MANUAL_ALERT_KINDS).filter((k) =>
    MANUAL_ALERT_KINDS.includes(k),
  );
  if (!wanted.length) throw new Error("Select at least one alert type");
  const settings = await loadAlertSettings();
  const support = await getPlatformSettings();
  const base = publicAppUrl();
  const signInUrl = base ? `${base}/login.html` : "https://pos.atavtelecom.in/login.html";
  const ids = businessId
    ? [businessId]
    : (await query("SELECT id FROM businesses ORDER BY name")).map((r) => r.id);
  if (!ids.length) throw new Error("No shops to send to");
  const sendBothRenewals = wanted.includes("renewal_before") && wanted.includes("renewal_expired");
  const results = [];
  for (const id of ids) {
    const [biz] = await query(
      `SELECT b.id, b.name, b.owner_name, b.mobile, b.email, b.subscription_expires_at, p.name AS plan_name
       FROM businesses b LEFT JOIN subscription_plans p ON p.id = b.plan_id WHERE b.id = ? LIMIT 1`,
      [id],
    );
    if (!biz) {
      results.push({ businessId: id, shopName: id, skipped: true, reason: "not-found" });
      continue;
    }
    const shop = await shopContacts(id);
    if (!shop.phones.length && !shop.emails.length && !wanted.includes("updates")) {
      results.push({ businessId: id, shopName: biz.name, skipped: true, reason: "no-number" });
      continue;
    }
    let admin = {};
    try {
      [admin] = await query(
        "SELECT username, email, mobile, first_name, role FROM staff_users WHERE business_id = ? AND role = 'business_admin' LIMIT 1",
        [id],
      );
    } catch {
      admin = {};
    }
    const expiry = expiryYmd(biz.subscription_expires_at);
    const today = ymdInZone(shop.timezone || "Asia/Kolkata");
    const days = expiry ? daysUntilExpiry(expiry, today) : null;
    const expired = days != null && days <= 0;
    for (const kind of wanted) {
      if (sendBothRenewals && kind === "renewal_before" && expired) continue;
      if (sendBothRenewals && kind === "renewal_expired" && !expired) continue;
      const out = await sendOneManualAlert({
        kind,
        biz,
        shop,
        admin,
        settings,
        support,
        signInUrl,
        expiry,
        days,
        title,
        body,
      });
      results.push({ businessId: id, shopName: biz.name, kind, days, ...out });
    }
  }
  return { ok: true, results, summary: summarizeAlertResults(results) };
}

async function sendOneManualAlert({
  kind,
  biz,
  shop,
  admin,
  settings,
  support,
  signInUrl,
  expiry,
  days,
  title,
  body,
}) {
  const name = biz.name || shop.shopName;
  const ownerName = biz.owner_name || admin?.first_name || "";
  const email = admin?.email || biz.email || shop.emails[0] || "";
  const username = admin?.username || email;
  if (kind === "welcome") {
    const payload = { shopName: name, ownerName, signInUrl };
    const text = welcomeText(payload, settings);
    return dispatchAlert({
      phones: shop.phones,
      emails: shop.emails,
      subject: `Welcome to ATAV POS · ${name}`,
      text,
      kind: "welcome",
      businessId: biz.id,
      shopName: name,
      payload,
    });
  }
  if (kind === "credentials") {
    const payload = {
      shopName: name,
      ownerName,
      username,
      email,
      password: "the password already set for this login",
      role: admin?.role || "business_admin",
      signInUrl,
    };
    const text = credentialsText(payload, settings);
    return dispatchAlert({
      phones: shop.phones,
      emails: shop.emails,
      subject: `ATAV POS login · ${name}`,
      text,
      kind: "credentials",
      businessId: biz.id,
      shopName: name,
      payload,
    });
  }
  if (kind === "updates") {
    const heading = String(title || "ATAV POS update").trim() || "ATAV POS update";
    let dashboard = false;
    try {
      await saveDashboardNotification({ businessId: biz.id, title: heading, body });
      dashboard = true;
    } catch (err) {
      console.error("dashboard notification save failed:", err.message);
    }
    if (!shop.phones.length && !shop.emails.length) {
      return { ok: dashboard, dashboard, skipped: true, reason: "no-number" };
    }
    const payload = { shopName: name, title: heading, body: body || "" };
    const text = updateText(payload, settings);
    return dispatchAlert({
      phones: shop.phones,
      emails: shop.emails,
      subject: `ATAV POS update · ${heading}`,
      text,
      html: noticeHtml({ title: heading, body: body || "" }),
      kind: "updates",
      businessId: biz.id,
      shopName: name,
      payload,
    });
  }
  if (kind === "closing") {
    return sendClosingAlerts(biz.id, { force: true });
  }
  if (kind === "low_stock") {
    return sendLowStockAlerts(biz.id, [], { force: true });
  }
  if (kind === "renewal_before" || kind === "renewal_expired") {
    if (!expiry) return { skipped: true, reason: "no-expiry" };
    const payload = {
      shopName: name,
      ownerName,
      plan: biz.plan_name || "subscription",
      expiry,
      days: days ?? "",
      signInUrl,
      supportPhone: support.support_phone || "",
    };
    const text = renderAlert(kind, payload, settings);
    return dispatchAlert({
      phones: shop.phones,
      emails: shop.emails,
      subject: kind === "renewal_expired" ? `ATAV POS expired · ${name}` : `Renew ATAV POS · ${name}`,
      text,
      kind,
      businessId: biz.id,
      shopName: name,
      payload,
    });
  }
  return { skipped: true, reason: "unknown-kind" };
}

export async function tickShopAlerts(businessId, opts = {}) {
  try {
    if (opts.renewal !== false) await sendRenewalAlerts(businessId);
    return await sendClosingAlerts(businessId);
  } catch (err) {
    console.error("shop alert tick failed:", err.message);
    return { ok: false, error: String(err.message || err) };
  }
}

export async function tickAllClosingAlerts() {
  await sendRenewalAlerts();
  const shops = await query("SELECT id FROM businesses WHERE COALESCE(status,'active') = 'active'");
  const results = [];
  for (const row of shops) results.push(await tickShopAlerts(row.id, { renewal: false }));
  return results;
}

export function wrapTestAlertResult(delivery, shopName = "Master Admin") {
  const wa = delivery?.wa || {};
  const mail = Array.isArray(delivery?.mail) ? delivery.mail : [];
  const sent = Boolean(wa.ok || mail.some((m) => m?.ok));
  return {
    ok: sent,
    kind: "test",
    results: [{ shopName, kind: "test", wa, mail }],
    summary: {
      wa: wa.ok ? 1 : 0,
      mail: mail.filter((m) => m?.ok).length,
      sent: sent ? 1 : 0,
      skipped: 0,
    },
  };
}

export async function sendTestAlert({ number, businessId } = {}) {
  const shop = businessId ? await shopContacts(businessId) : { phones: [], emails: [], shopName: "Master Admin" };
  const phone = normalizeInMobile(number) || shop.phones[0];
  if (!phone) throw new Error("Enter a 10-digit mobile number");
  const text = testText();
  const support = await getPlatformSettings();
  const extraEmail = support.support_email && support.support_email.includes("@") ? [support.support_email] : [];
  const shopName = shop.shopName || "Master Admin";
  const delivery = await dispatchAlert({
    phones: [phone],
    emails: [...shop.emails, ...extraEmail],
    subject: "ATAV POS WhatsApp test",
    text,
    kind: "test",
    businessId: businessId || "",
    shopName,
  });
  return wrapTestAlertResult(delivery, shopName);
}

let ticking = false;
let schedulerStarted = false;

async function runBackupEmailTick() {
  try {
    const { tickBackupEmail } = await import("./backup.js");
    await tickBackupEmail();
  } catch (err) {
    console.error("backup email tick:", err.message);
  }
}

const cronRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function kickPhpCron(index = 0) {
  const bins = [process.env.PHP_BIN, "php", "/usr/bin/php"].filter(Boolean);
  if (index >= bins.length) {
    console.error("cron: php was not found");
    return;
  }
  const child = spawn(bins[index], [path.join(cronRoot, "api/cron/index.php")], {
    cwd: cronRoot,
    stdio: "ignore",
  });
  child.on("error", (err) => {
    if (err && err.code === "ENOENT") kickPhpCron(index + 1);
    else console.error("cron:", err.message);
  });
  child.unref?.();
}

export function startAlertScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const run = async () => {
    if (ticking) return;
    ticking = true;
    try {
      // PHP health and /api/cron drive scheduled reports. This process asks PHP to run them.
      kickPhpCron();
      await runBackupEmailTick();
    } catch (err) {
      console.error("alert scheduler:", err.message);
    } finally {
      ticking = false;
    }
  };
  setTimeout(run, 15000);
  setInterval(run, 5 * 60 * 1000);
}

let lastHealthTick = 0;
export function scheduleAlertTick() {
  const now = Date.now();
  if (now - lastHealthTick < 45000) return;
  lastHealthTick = now;
  // PHP health and /api/cron drive scheduled reports.
  void runBackupEmailTick();
}
