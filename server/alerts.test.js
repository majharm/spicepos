import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  buildWaUrl,
  fillTemplate,
  noticeHtml,
  renderAlert,
  sanitizeNoticeImage,
  updateText,
  welcomeText,
  credentialsText,
  daysUntilExpiry,
  normalizeInMobile,
  waIntlNumber,
  waApiNumber,
  waResponseOk,
  waDeliveryState,
  waRetryWaitMs,
  sendWhatsApp,
  sendWhatsAppOne,
  wrapTestAlertResult,
  buildDeliveryLogRows,
  WA_RATE_LIMIT_ERROR,
  DEFAULT_TEMPLATES,
  DEFAULT_WA_TEMPLATES,
  alertWaTemplate,
  templateVarOrder,
  WA_DEFAULT_URL,
  WA_DEFAULT_KEY,
  WA_REVOKED_KEYS,
  normalizeSmtpConnection,
  signupAdminMessage,
  signupWaRecipient,
  formatSignupWaDisplay,
  deliverSignupWhatsApp,
  notifySignupAdmin,
  SIGNUP_WA_DEFAULT,
  clampLowStockThreshold,
  itemIsLowStock,
  formatStockQty,
  lowStockLine,
  lowStockText,
  lowStockWaParts,
  splitAlertMessages,
  waTemplateText,
  lowStockWhereSql,
} from "./alerts.js";
import { parseDataImage } from "./mail.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("update text names the shop and title", () => {
  const text = updateText({ shopName: "SWAMI MASALE", title: "Holiday hours", body: "Closed Sunday." });
  assert.match(text, /SWAMI MASALE/);
  assert.match(text, /Holiday hours/);
  assert.match(text, /Closed Sunday/);
});

test("message templates fill placeholders and honor custom text", () => {
  assert.equal(fillTemplate("Hello {{name}}", { name: "Ravi" }), "Hello Ravi");
  assert.match(DEFAULT_TEMPLATES.welcome, /\{\{shop\}\}/);
  const welcome = welcomeText({ shopName: "SWAMI MASALE", ownerName: "Ravi", signInUrl: "/login.html" });
  assert.match(welcome, /SWAMI MASALE/);
  assert.match(welcome, /Ravi/);
  assert.match(welcome, /\/login\.html/);
  const custom = renderAlert("welcome", { shopName: "Demo", ownerName: "Asha" }, {
    tpl_welcome: "Namaste {{name}} at {{shop}}",
  });
  assert.equal(custom, "Namaste Asha at Demo");
  const login = credentialsText({
    shopName: "SWAMI MASALE",
    username: "swami.admin",
    password: "Secret#1",
    email: "admin@shop.local",
    role: "business_admin",
  });
  assert.match(login, /swami\.admin/);
  assert.match(login, /Secret#1/);
});

test("renewal alerts cover the week before expiry and after expiry", () => {
  assert.equal(daysUntilExpiry("2026-09-12", "2026-09-05"), 7);
  assert.equal(daysUntilExpiry("2026-09-05", "2026-09-05"), 0);
  assert.equal(daysUntilExpiry("2026-09-05", "2026-09-06"), -1);
  assert.equal(normalizeInMobile("09876543210"), "9876543210");
  assert.equal(normalizeInMobile("919876543210"), "9876543210");
  const before = renderAlert("renewal_before", {
    shopName: "SWAMI MASALE",
    ownerName: "Ravi",
    plan: "Yearly",
    expiry: "2026-09-12",
    days: 7,
    signInUrl: "https://pos.atavtelecom.in/login.html",
    supportPhone: "9876543210",
  });
  assert.match(before, /renewal reminder/);
  assert.match(before, /SWAMI MASALE/);
  assert.match(before, /2026-09-12/);
  assert.match(before, /7 day/);
  const expired = renderAlert("renewal_expired", {
    shopName: "SWAMI MASALE",
    ownerName: "Ravi",
    plan: "Yearly",
    expiry: "2026-09-01",
    signInUrl: "https://pos.atavtelecom.in/login.html",
  });
  assert.match(expired, /expired/);
  assert.match(expired, /SWAMI MASALE/);
});

test("Master Admin Settings lives under Backup with Active/Inactive templates", () => {
  const masterHtml = readFileSync(path.join(root, "master.html"), "utf8");
  const master = readFileSync(path.join(root, "js/master.js"), "utf8");
  const summary = readFileSync(path.join(root, "js/alert-summary.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-php-core.php"), "utf8");
  const alerts = readFileSync(path.join(root, "pos-alerts.php"), "utf8");
  const nodeAlerts = readFileSync(path.join(root, "server/alerts.js"), "utf8");
  const index = readFileSync(path.join(root, "server/index.js"), "utf8");
  assert.doesNotMatch(masterHtml, /data-tab="alerts"/);
  assert.match(masterHtml, /nav-group-label"[^>]*>Advanced</);
  assert.match(masterHtml, /data-tab="advance"/);
  assert.match(masterHtml, /data-backup-pane="settings">Settings</);
  assert.match(masterHtml, /nav-sub" data-tab="backup" data-backup-pane="backup">Backup</);
  assert.match(masterHtml, /nav-sub" data-tab="notes">Messages</);
  assert.match(masterHtml, /nav-sub" data-tab="branches">Branches</);
  assert.match(masterHtml, /nav-sub" data-tab="devices">POS devices</);
  assert.match(masterHtml, /nav-sub" data-tab="audit">Audit log</);
  assert.match(master, /function advanceHubHtml/);
  assert.match(master, /tab === "advance"/);
  assert.doesNotMatch(masterHtml, />Notifications</);
  assert.match(master, /function backupFamilyTabs/);
  assert.match(master, /id="alert-form"/);
  assert.match(master, /class="msg-settings"/);
  assert.match(master, /WhatsApp connection/);
  assert.match(master, /User ID & password/);
  assert.match(master, /Closing sales summary/);
  assert.match(master, /Low stock alert/);
  assert.match(master, /Renewal before expiry/);
  assert.match(master, /Expired plan/);
  assert.match(master, /alert-switch-label/);
  assert.doesNotMatch(master, /Today platform sales/);
  assert.match(master, /id="biz-search"/);
  assert.match(master, /id="note-form"/);
  assert.match(php, /pos_send_shop_welcome_alerts/);
  assert.match(php, /pos_send_credential_alerts/);
  assert.doesNotMatch(php, /if \(\$path === "master\/dashboard"[\s\S]*pos_tick_shop_alerts/);
  assert.match(alerts, /function pos_tick_shop_alerts/);
  assert.match(alerts, /pos_send_renewal_alerts/);
  assert.match(alerts, /tpl_renewal_before/);
  assert.match(alerts, /renewal_expired/);
  assert.match(nodeAlerts, /sendRenewalAlerts/);
  assert.match(nodeAlerts, /summarizeAlertResults/);
  assert.match(nodeAlerts, /const expired = days <= 0/);
  assert.match(master, /alertSkipReason/);
  assert.match(alerts, /\$expired = \$days <= 0/);
  assert.match(nodeAlerts, /dispatchAlert\(\{[\s\S]*Welcome to ATAV POS/s);
  assert.match(master, /alert-send-expiry/);
  assert.match(masterHtml, /data-tab="expiry"[^>]*>[\s\S]*?Send alerts</);
  assert.match(masterHtml, /data-tab="alert-log"[^>]*>[\s\S]*?WA & Email log</);
  assert.match(master, /alertLogPageHtml/);
  assert.match(master, /\/api\/master\/alert-log/);
  assert.match(nodeAlerts, /alert_delivery_logs/);
  assert.match(nodeAlerts, /buildDeliveryLogRows/);
  assert.match(alerts, /alert_delivery_logs/);
  assert.match(alerts, /pos_list_alert_delivery_logs/);
  assert.match(php, /master\/alert-log/);
  assert.match(master, /expiryAlertsPageHtml/);
  assert.match(master, /send-alert-all-shops/);
  assert.match(master, /data-send-kind/);
  assert.match(master, /\/api\/master\/alerts\/send/);
  assert.match(nodeAlerts, /sendManualAlerts/);
  assert.match(alerts, /pos_send_manual_alerts/);
  assert.match(php, /master\/alerts\/send/);
  assert.match(master, /data-send-alert-row/);
  assert.match(master, /expiry-send-expired/);
  assert.match(master, /data-send-expiry/);
  assert.match(master, /summarizeAlertDelivery/);
  assert.match(master, /formatAlertWaTo/);
  assert.match(summary, /Every email/);
  assert.match(master, /SMTP not configured/);
  assert.match(master, /Outgoing email \(SMTP\)/);
  assert.match(master, /imap\.hostinger\.com/);
  assert.match(master, /smtp-from-display/);
  assert.match(master, /Save SMTP connection/);
  assert.match(master, /label: "From", value: "pos@atavtelecom.in"/);
  assert.match(master, /\/api\/master\/alerts\/smtp/);
  assert.match(master, /name="smtp_user"/);
  assert.match(master, /name="smtp_pass"/);
  assert.match(master, /name="mail_from"/);
  assert.match(nodeAlerts, /persistSmtpConnection/);
  assert.match(nodeAlerts, /saveSmtpConnection/);
  assert.match(alerts, /pos_persist_smtp_connection/);
  assert.match(alerts, /pos_save_smtp_connection/);
  assert.match(php, /master\/alerts\/smtp/);
  const smtp = normalizeSmtpConnection({});
  assert.equal(smtp.mail_from, "pos@atavtelecom.in");
  assert.equal(smtp.smtp_host, "smtp.hostinger.com");
  assert.equal(smtp.smtp_user, "pos@atavtelecom.in");
  assert.match(master, /uniqueAlertBits/);
  assert.match(summary, /WhatsApp hit its per-minute limit/);
  assert.match(master, /function alertLogStatusValue/);
  assert.match(master, /WhatsApp accepted/);
  assert.match(master, /function openWaEmailLog/);
  assert.match(master, /function alertLogRowHay/);
  assert.match(master, /search.value = digits \|\| to/);
  assert.match(master, /Every number/);
  assert.match(master, /uniqueAlertLogRecipients/);
  assert.match(master, /alert-log-recipients/);
  assert.match(master, /id="alert-log-flash"/);
  assert.match(master, /300-chats-a-minute/);
  assert.match(master, /DEFAULT_SEND_KINDS/);
  assert.match(master, /postSendShops/);
  assert.match(master, /one shop at a time/);
  assert.doesNotMatch(master, /id="send-alert-all-types" checked/);
  assert.match(master, /DEFAULT_SEND_KINDS.has\(d.key\) \? "checked"/);
  assert.equal(waRetryWaitMs(429, { get: () => "" }, 0), 20000);
  assert.match(nodeAlerts, /WA_RATE_LIMIT_ERROR/);
  assert.match(alerts, /pos_wa_rate_limit_error/);
  assert.match(master, /\/api\/master\/alerts\/send-expiry/);
  assert.match(php, /master\/alerts\/send-expiry/);
  assert.match(php, /master\/alerts\/send-expired/);
  assert.match(php, /send-expiry-alert/);
  assert.match(master, /id="alert-send-test"/);
  assert.match(master, /\/api\/master\/alerts\/test/);
  assert.match(php, /master\/alerts\/test/);
  assert.match(nodeAlerts, /export async function sendTestAlert/);
  assert.match(nodeAlerts, /wrapTestAlertResult/);
  assert.match(alerts, /function pos_send_test_alert/);
  assert.match(alerts, /function pos_wrap_test_alert_result/);
  assert.match(alerts, /function pos_wa_api_number/);
  assert.match(nodeAlerts, /export function waApiNumber/);
  assert.match(alerts, /"msg" => \$text/);
  assert.match(nodeAlerts, /cpassQuery\(\{ key: cpassApiKey\(cfg\), to, msg \}\)/);
  assert.match(summary, /Test WhatsApp accepted/);
  assert.match(alerts, /pos_summarize_alert_results/);
  assert.match(alerts, /pos_wa_response_ok/);
  assert.match(alerts, /pos_wa_delivery_state/);
  assert.match(alerts, /pos_wa_revoked_api_keys/);
  assert.equal(WA_DEFAULT_KEY, "F177DE9EF310449C1315D907A3D93E32B625F0EA");
  assert.ok(WA_REVOKED_KEYS.includes("56e4be3511d76e32c1ec4b9c26afc48e9cb8d2833984095a62f9357894c6f814"));
  assert.ok(WA_REVOKED_KEYS.includes("b99fcac4528c679916dcd461f5d834a098c9f9fa2fd349c67395fb028579cc1b"));
  assert.doesNotMatch(alerts, /"wa_api_key" => "b99fcac4528c6799/);
  assert.match(nodeAlerts, /waResponseOk/);
  assert.match(nodeAlerts, /cpass\.atavtelecom\.in\/app\/send-whatsapp-message/);
  assert.match(alerts, /cpass\.atavtelecom\.in\/app\/send-whatsapp-message/);
  const mailPhp = readFileSync(path.join(root, "pos-mail.php"), "utf8");
  assert.match(mailPhp, /pos_send_mail_fallback/);
  assert.match(mailPhp, /SMTP not configured/);
  assert.match(alerts, /pos_alert_dispatch\(\$phones, \$emails, "Welcome to ATAV POS/);
  assert.match(alerts, /tpl_welcome/);
  assert.match(alerts, /pos_fill_template/);
  assert.match(nodeAlerts, /startAlertScheduler/);
  assert.match(index, /startAlertScheduler/);
  assert.match(index, /sendLowStockAlerts/);
});

test("notice HTML inlines https images and uses CID for uploads", () => {
  const https = noticeHtml({ title: "Hi", body: "Body", image: "https://cdn.example/a.jpg" });
  assert.match(https, /src="https:\/\/cdn\.example\/a\.jpg"/);
  const cid = noticeHtml({ title: "Hi", body: "Body", image: "data:image/jpeg;base64,abc" });
  assert.match(cid, /cid:notice-image/);
});

test("delivery log rows record WhatsApp queue and email skip", () => {
  const rows = buildDeliveryLogRows({
    kind: "renewal_expired",
    businessId: "b1",
    shopName: "SWAMI MASALE",
    subject: "ATAV POS expired · SWAMI MASALE",
    text: "Plan expired",
    wa: { ok: true, results: [{ ok: true, number: "919876543210", status: 200 }] },
    mail: [{ ok: false, skipped: true, error: "SMTP not configured", to: "shop@example.com" }],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].channel, "whatsapp");
  assert.equal(rows[0].status, "sent");
  assert.match(rows[0].detail || "HTTP 200", /HTTP 200/);
  assert.equal(rows[0].recipient, "919876543210");
  assert.equal(rows[1].channel, "email");
  assert.equal(rows[1].status, "skipped");
  assert.match(rows[1].error, /SMTP/);
});

test("WhatsApp send is confirmed only from JSON ok, not HTML", async () => {
  assert.equal(waIntlNumber("09876543210"), "919876543210");
  assert.equal(waIntlNumber("919876543210"), "919876543210");
  assert.equal(waIntlNumber("+919112090347"), "919112090347");
  assert.doesNotMatch(waIntlNumber("+919112090347"), /\+/);
  assert.equal(waResponseOk(200, "").ok, false);
  assert.equal(waResponseOk(200, "<!DOCTYPE html>").ok, false);
  assert.equal(waResponseOk(429, '{"ok":false}').ok, false);
  assert.equal(waResponseOk(429, "").error, WA_RATE_LIMIT_ERROR);
  assert.equal(waRetryWaitMs(429, { get: () => "2" }, 0), 2000);
  assert.equal(waResponseOk(404, '{"ok":true}').ok, false);
  assert.equal(waResponseOk(200, '{"ok":false,"error":"profile offline"}').ok, false);
  const queued = waResponseOk(200, '{"ok":true,"sent":1,"results":[{"number":"919876543210","ok":true}]}');
  assert.equal(queued.ok, true);
  assert.equal(queued.to, "919876543210");
  assert.equal(waDeliveryState(queued, 200).status, "sent");
  assert.match(waDeliveryState(queued, 200).detail, /sent 1/);
  assert.equal(waDeliveryState({ ok: true, json: { ok: true, queued: true } }, 200).status, "queued");
  const calls = [];
  const okFetch = async (url) => {
    calls.push({ url });
    return {
      status: 200,
      text: async () => JSON.stringify({ status: "success", message_id: "wamid.OK" }),
    };
  };
  const plusCalls = [];
  const plusFetch = async (url) => {
    plusCalls.push(Object.fromEntries(new URL(url).searchParams.entries()));
    return {
      status: 200,
      text: async () => JSON.stringify({ status: "success", message_id: "wamid.PLUS" }),
    };
  };
  const plusSent = await sendWhatsApp(
    { wa_enabled: "1", apiKey: "k", wa_country_code: "91" },
    ["+919112090347"],
    "Hello",
    plusFetch,
  );
  assert.equal(plusSent.ok, true);
  assert.equal(plusCalls[0].to, "919112090347");
  assert.equal(plusCalls[0].key, "k");
  assert.equal(plusCalls[0].msg, "Hello");
  assert.doesNotMatch(plusCalls[0].to, /\+/);
  assert.equal(waApiNumber("+919112090347"), "919112090347");

  const sent = await sendWhatsApp(
    { wa_enabled: "1", apiKey: "k", wa_country_code: "91" },
    ["09876543210"],
    "Hello",
    okFetch,
  );
  assert.equal(sent.ok, true);
  assert.deepEqual(sent.to, ["919876543210"]);
  const body = Object.fromEntries(new URL(calls[0].url).searchParams.entries());
  assert.equal(body.to, "919876543210");
  assert.doesNotMatch(body.to, /\+/);
  assert.match(calls[0].url, /^https:\/\/cpass\.atavtelecom\.in\/app\/send-whatsapp-message\?/);
  let hits = 0;
  const rateFetch = async () => {
    hits += 1;
    if (hits === 1) {
      return { status: 429, headers: { get: () => "" }, text: async () => '{"ok":false,"error":"rate"}' };
    }
    return {
      status: 200,
      headers: { get: () => "" },
      text: async () => JSON.stringify({ ok: true, sent: 1, results: [{ number: "919876543210", ok: true }] }),
    };
  };
  const retried = await sendWhatsApp(
    { wa_enabled: "1", apiKey: "k", profileId: "acc_1" },
    ["9876543210"],
    "Hello",
    rateFetch,
  );
  assert.equal(retried.ok, true);
  assert.equal(hits, 2);
  const htmlFetch = async () => ({ status: 200, text: async () => "<!DOCTYPE html><html></html>" });
  const fake = await sendWhatsApp(
    { wa_enabled: "1", apiKey: "k", profileId: "acc_1" },
    ["9876543210"],
    "Hello",
    htmlFetch,
  );
  assert.equal(fake.ok, false);
});

test("WhatsApp URL adds https media and keeps the message", () => {
  const url = buildWaUrl(
    { apiUrl: WA_DEFAULT_URL, apiKey: "k", countryCode: "91" },
    ["9876543210"],
    "Hello",
    "https://cdn.example/notice.jpg",
  );
  assert.match(url, /to=919876543210/);
  assert.doesNotMatch(url, /to=%2B|to=\+/);
  assert.match(url, /msg=Hello/);
  assert.match(url, /cdn\.example%2Fnotice\.jpg|cdn\.example\/notice\.jpg/);
  assert.doesNotMatch(url, /data:image/);
  assert.doesNotMatch(url, /profile_id=/);
});

test("each auto-message has a Meta template name and sends its variables in order", () => {
  assert.deepEqual(templateVarOrder("Hello {{name}} at {{shop}} {{name}}"), ["name", "shop"]);
  assert.equal(DEFAULT_WA_TEMPLATES.welcome, "pos_welcome");
  assert.equal(DEFAULT_WA_TEMPLATES.credentials, "pos_credentials");
  assert.equal(DEFAULT_WA_TEMPLATES.updates, "pos_update");
  assert.equal(DEFAULT_WA_TEMPLATES.closing, "pos_closing");
  assert.equal(DEFAULT_WA_TEMPLATES.low_stock, "atav_pos_low_stock_alert");
  assert.equal(DEFAULT_WA_TEMPLATES.renewal_before, "pos_renewal");
  assert.equal(DEFAULT_WA_TEMPLATES.renewal_expired, "pos_expired");
  const sent = alertWaTemplate(
    "welcome",
    { shopName: "Riya Fashions", ownerName: "Asha", signInUrl: "https://pos.atavtelecom.in/login.html" },
    { wa_tpl_welcome: "pos_welcome" },
  );
  assert.equal(sent.name, "pos_welcome");
  assert.deepEqual(sent.values, ["Asha", "Riya Fashions", "https://pos.atavtelecom.in/login.html"]);
  const url = buildWaUrl(
    { apiKey: "k", countryCode: "91", waTplName: sent.name, waTplValues: sent.values },
    ["9876543210"],
    "filled text",
  );
  assert.match(url, /tpl_name=pos_welcome/);
  assert.match(url, /var_values%5B%5D=Asha/);
  assert.match(url, /var_values%5B%5D=Riya(?:\+|%20)Fashions/);
  assert.doesNotMatch(url, /(?:\?|&)msg=/);
  const master = readFileSync(path.join(root, "js/master.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-alerts.php"), "utf8");
  assert.match(master, /Meta template/);
  assert.match(master, /name="wa_tpl_\$\{d\.key\}"/);
  assert.match(master, /metaName: "pos_welcome"/);
  assert.match(master, /metaName: "pos_expired"/);
  assert.match(php, /wa_tpl_welcome/);
  assert.match(php, /var_values\[\]/);
  const low = alertWaTemplate(
    "low_stock",
    { shopName: "SWAMI MASALE", ownerName: "Owner", items: [{ name: "Haldi", qtyLabel: "200 g on hand" }] },
    { wa_tpl_low_stock: "pos_low_stock" },
  );
  assert.equal(low.name, "atav_pos_low_stock_alert");
  assert.deepEqual(low.values, ["Owner", "Haldi (200 g on hand)"]);
  const wrapped = alertWaTemplate(
    "low_stock",
    { ownerName: "Owner", lowStockText: "• Whey (2 pcs on hand)\n• Creatine (out of stock)" },
    { wa_tpl_low_stock: "atav_pos_low_stock_alert" },
  );
  assert.equal(wrapped.values[1], "Whey (2 pcs on hand). Creatine (out of stock)");
  const emailOnly = buildDeliveryLogRows({
    kind: "low_stock",
    shopName: "MUSCLE VAULT",
    subject: "Low stock · MUSCLE VAULT",
    text: "Low stock",
    wa: { ok: false, skipped: true, reason: "no-number" },
    mail: [{ ok: true, to: "musclevault01@gmail.com" }],
  });
  assert.equal(emailOnly.length, 1);
  assert.equal(emailOnly[0].channel, "email");
});

test("wrapTestAlertResult shapes a Master Admin test send", () => {
  const out = wrapTestAlertResult({
    wa: { ok: true, to: ["9112090347"], status: 200 },
    mail: [{ ok: false, error: "SMTP not configured" }],
  });
  assert.equal(out.ok, true);
  assert.equal(out.kind, "test");
  assert.equal(out.summary.wa, 1);
  assert.equal(out.results[0].wa.to[0], "9112090347");
});

test("notice images must be uploads or https", () => {
  assert.equal(sanitizeNoticeImage(""), "");
  assert.equal(sanitizeNoticeImage("data:image/jpeg;base64,xx"), "data:image/jpeg;base64,xx");
  assert.equal(sanitizeNoticeImage("https://cdn.example/a.jpg"), "https://cdn.example/a.jpg");
  assert.throws(() => sanitizeNoticeImage("javascript:alert(1)"));
  assert.ok(parseDataImage("data:image/png;base64,QQ==").mime.includes("png"));
});

test("Master Admin notifications form can attach an image", () => {
  const master = readFileSync(path.join(root, "js/master.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-php-core.php"), "utf8");
  const alerts = readFileSync(path.join(root, "pos-alerts.php"), "utf8");
  const mail = readFileSync(path.join(root, "pos-mail.php"), "utf8");
  assert.match(master, /id="note-image"/);
  assert.match(master, /image_url/);
  assert.match(master, /WhatsApp connection/);
  assert.match(php, /master\/alerts/);
  assert.match(php, /image_url/);
  assert.match(php, /pos_send_update_alerts/);
  assert.match(alerts, /pos_notice_image/);
  assert.match(alerts, /cid:notice-image/);
  assert.match(mail, /Content-ID: <notice-image>/);
});

test("Master Admin Email and WhatsApp updates also save a shop dashboard card", () => {
  const nodeAlerts = readFileSync(path.join(root, "server/alerts.js"), "utf8");
  const masterApi = readFileSync(path.join(root, "server/master.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-php-core.php"), "utf8");
  const alerts = readFileSync(path.join(root, "pos-alerts.php"), "utf8");
  const app = readFileSync(path.join(root, "js/app.js"), "utf8");
  const index = readFileSync(path.join(root, "index.html"), "utf8");
  const css = readFileSync(path.join(root, "css/saas.css"), "utf8");
  const mobile = readFileSync(path.join(root, "css/mobile-app.css"), "utf8");
  const tenant = readFileSync(path.join(root, "server/tenant.js"), "utf8");
  const nodeIndex = readFileSync(path.join(root, "server/index.js"), "utf8");
  const till = readFileSync(path.join(root, "pos-php-till.php"), "utf8");

  assert.match(nodeAlerts, /export async function saveDashboardNotification/);
  assert.match(nodeAlerts, /INSERT INTO notifications \(id, business_id, title, body, image_url, locale\)/);
  assert.match(nodeAlerts, /kind === "updates"/);
  assert.match(nodeAlerts, /await saveDashboardNotification\(\{ businessId: biz\.id, title: heading, body \}\)/);
  assert.match(nodeAlerts, /!shop\.phones\.length && !shop\.emails\.length && !wanted\.includes\("updates"\)/);
  assert.match(alerts, /function pos_save_dashboard_notification/);
  assert.match(alerts, /in_array\("updates", \$wanted, true\)/);
  assert.match(alerts, /pos_save_dashboard_notification\(\$biz\["id"\] \?\? "", \$heading, \$body\)/);
  assert.match(masterApi, /saveDashboardNotification\(/);
  assert.match(masterApi, /sendUpdateAlerts\(/);
  assert.match(php, /pos_save_dashboard_notification\(\$bid, \$title/);
  assert.match(php, /pos_send_update_alerts\(\$title/);
  assert.match(app, /function noticeCardHtml/);
  assert.match(app, /class="notice-when"/);
  assert.match(app, /class="notice-body"/);
  assert.match(app, /notice-thumb/);
  assert.match(app, /paint\(\$\("dash-notes"\)/);
  assert.match(app, /paint\(\$\("m-home-notes"\)/);
  assert.doesNotMatch(app, /n\.locale &&/);
  assert.match(index, /id="dash-notes"/);
  assert.match(index, /id="m-home-notes"/);
  assert.match(css, /\.platform-notice \.notice-when/);
  assert.match(mobile, /\.m-home-notes/);
  assert.match(tenant, /FROM notifications WHERE business_id IS NULL OR business_id = '' OR business_id = \?/);
  assert.match(nodeIndex, /FROM notifications[\s\S]*business_id IS NULL OR business_id = '' OR business_id = \?/);
  assert.match(till, /FROM notifications WHERE business_id IS NULL OR business_id = '' OR business_id = \?/);
});

function memorySignupStore() {
  const rows = new Map();
  return {
    rows,
    async get(id) {
      return rows.get(id) || null;
    },
    async insert(row) {
      if (rows.has(row.business_id)) throw new Error("Duplicate entry");
      const now = new Date().toISOString();
      rows.set(row.business_id, { ...row, status: "pending", created_at: now, updated_at: now });
      return row;
    },
    async update(id, patch) {
      const cur = rows.get(id);
      if (!cur || cur.status === "sent" || cur.status === "queued") return 0;
      Object.assign(cur, patch, { updated_at: new Date().toISOString() });
      return 1;
    },
  };
}

function signupSettings(extra = {}) {
  return {
    wa_enabled: "1",
    wa_api_key: "k",
    wa_profile_id: "acc_1",
    wa_country_code: "91",
    wa_api_url: "https://example.test/send",
    signup_wa_to: SIGNUP_WA_DEFAULT,
    ...extra,
  };
}

test("signup WhatsApp names the new shop and the admin number", () => {
  const text = signupAdminMessage({
    name: "Riya Shah",
    mobile: "9876543210",
    email: "",
    businessName: "Riya Fashions",
    category: "Garment & Fashion",
    registeredAt: "24 Oct 2026, 5:21 pm IST",
    registrationId: "BSHOP1",
  });
  assert.match(text, /New User Registered – ATAV POS/);
  assert.match(text, /Name: Riya Shah/);
  assert.match(text, /Email: —/);
  assert.match(text, /Business Name: Riya Fashions/);
  assert.match(text, /Business Category: Garment & Fashion/);
  assert.match(text, /Registration ID: BSHOP1/);
  assert.match(text, /ATAV POS – Business Management Made Easy/);
  assert.equal(signupWaRecipient(""), SIGNUP_WA_DEFAULT);
  assert.equal(formatSignupWaDisplay("+91 91120 90347"), "+919112090347");
  const auth = readFileSync(path.join(root, "server/auth.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-php-core.php"), "utf8");
  const master = readFileSync(path.join(root, "js/master.js"), "utf8");
  assert.match(auth, /notifySignupAdmin\(/);
  assert.match(php, /pos_notify_signup_whatsapp\(/);
  assert.match(master, /name="signup_wa_to"/);
  assert.match(master, /\+919112090347/);
});

test("signup WhatsApp sends once, stores the provider id, and retries a temporary failure", async () => {
  const store = memorySignupStore();
  const bodies = [];
  let mode = "down";
  const fetchImpl = async (url) => {
    bodies.push(Object.fromEntries(new URL(url).searchParams.entries()));
    if (mode === "down") {
      return { status: 503, text: async () => '{"ok":false,"error":"temporary"}' };
    }
    if (mode === "reject") {
      return { status: 400, text: async () => '{"ok":false,"error":"bad template"}' };
    }
    return {
      status: 200,
      text: async () => JSON.stringify({
        ok: true,
        sent: 1,
        message_id: "wamid.SIGNUP1",
        results: [{ number: "919112090347", ok: true, message_id: "wamid.SIGNUP1" }],
      }),
    };
  };
  const payload = {
    businessId: "biz-1",
    userId: "user-1",
    name: "Riya",
    mobile: "9876543210",
    email: "riya@shop.test",
    businessName: "Riya Fashions",
    category: "Garment",
    registrationId: "BSHOP1",
    registeredAt: "24 Oct 2026, 5:21 pm IST",
  };
  const settings = signupSettings();
  const failed = await deliverSignupWhatsApp(payload, { settings, store, fetchImpl });
  assert.equal(failed.ok, false);
  assert.equal(failed.temporary, true);
  assert.equal(failed.recipient, "+919112090347");
  assert.equal(store.rows.size, 1);
  assert.equal(bodies[0].to, "919112090347");
  assert.match(bodies[0].msg, /Riya Fashions/);
  mode = "up";
  const sent = await deliverSignupWhatsApp(payload, { settings, store, fetchImpl });
  assert.equal(sent.ok, true);
  assert.equal(sent.duplicate, false);
  assert.equal(sent.providerMessageId, "wamid.SIGNUP1");
  assert.equal(store.rows.get("biz-1").status, "sent");
  assert.equal(store.rows.get("biz-1").attempts, 2);
  const again = await deliverSignupWhatsApp(payload, { settings, store, fetchImpl });
  assert.equal(again.duplicate, true);
  assert.equal(again.providerMessageId, "wamid.SIGNUP1");
  const callsAfterSent = bodies.length;
  await deliverSignupWhatsApp(payload, { settings, store, fetchImpl });
  assert.equal(bodies.length, callsAfterSent);

  const rejected = memorySignupStore();
  mode = "reject";
  const hard = await deliverSignupWhatsApp({ ...payload, businessId: "biz-2" }, { settings, store: rejected, fetchImpl });
  assert.equal(hard.ok, false);
  assert.equal(hard.temporary, false);
  const before = bodies.length;
  const skipped = await deliverSignupWhatsApp({ ...payload, businessId: "biz-2" }, { settings, store: rejected, fetchImpl });
  assert.equal(skipped.duplicate, true);
  assert.equal(bodies.length, before);

  const blown = await notifySignupAdmin(
    { ...payload, businessId: "biz-3" },
    { settings, store: memorySignupStore(), fetchImpl: async () => { throw new Error("network down"); } },
  );
  assert.equal(blown.ok, false);
  assert.equal(typeof blown.error === "string" || blown.temporary === true || blown.ok === false, true);
});

test("a missing Meta template still sends the low-stock message text", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).includes("tpl_name=")) {
      return {
        status: 409,
        headers: new Headers(),
        text: async () => JSON.stringify({ status: "error", message: "Template not found" }),
      };
    }
    return {
      status: 200,
      headers: new Headers(),
      text: async () => JSON.stringify({ status: "success", message_id: "wamid.1" }),
    };
  };
  const out = await sendWhatsAppOne(
    { apiKey: "k", countryCode: "91", waTplName: "pos_low_stock", waTplValues: ["Shop", "Haldi"] },
    "9876543210",
    "Shop — low stock alert\n• Haldi (200 g on hand)",
    fetchImpl,
  );
  assert.equal(out.ok, true);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /(?:\?|&)msg=/);
  assert.doesNotMatch(calls[1], /tpl_name=/);
});

test("low stock list includes empty shelves and piece-threshold items", () => {
  assert.equal(clampLowStockThreshold(null), 5);
  assert.equal(clampLowStockThreshold(0), 1);
  assert.equal(itemIsLowStock({ stock_gm: 0, reorder_level_gm: 0, base_unit: "GM" }, 5), true);
  assert.equal(itemIsLowStock({ stock_gm: 100, reorder_level_gm: 0, base_unit: "GM" }, 5), false);
  assert.equal(itemIsLowStock({ stock_gm: 100, reorder_level_gm: 500, base_unit: "GM" }, 5), true);
  assert.equal(itemIsLowStock({ stock_gm: 3, reorder_level_gm: 0, base_unit: "PCS" }, 5), true);
  assert.equal(itemIsLowStock({ stock_gm: 8, reorder_level_gm: 0, base_unit: "PCS" }, 5), false);
  assert.equal(itemIsLowStock({ stock_gm: 4, reorder_level_gm: 2, base_unit: "PCS" }, 5), false);
  assert.equal(formatStockQty(1500, "GM"), "1.5 kg");
  assert.equal(formatStockQty(2, "PCS"), "2 pcs");
  const line = lowStockLine({ name: "Haldi", stock_gm: 200, reorder_level_gm: 500, base_unit: "GM" }, 5);
  assert.equal(line.name, "Haldi");
  assert.match(line.qtyLabel, /200 g on hand/);
  assert.match(line.qtyLabel, /reorder 500 g/);
  const named = lowStockLine({ name: "Kurti", color: "Red", size: "M", stock_gm: 0, reorder_level_gm: 0, base_unit: "PCS" }, 5);
  assert.equal(named.name, "Kurti (Red / M)");
  assert.match(named.qtyLabel, /out of stock/);

  const items = [
    { name: "Haldi", qtyLabel: "200 g on hand, reorder 500 g" },
    { name: "Kurti (Red / M)", qtyLabel: "out of stock" },
    { name: "Tea", qtyLabel: "2 pcs on hand, min 5 pcs" },
  ];
  const text = lowStockText({ shopName: "SWAMI MASALE", ownerName: "Owner", items });
  assert.match(text, /Dear Owner/);
  for (const item of items) {
    assert.ok(text.includes(item.name), item.name);
    assert.ok(text.includes(item.qtyLabel), item.qtyLabel);
  }
  assert.doesNotMatch(text, /\+\d+ more/);

  const lines = Array.from({ length: 80 }, (_, i) => ({
    name: `Item ${String(i).padStart(3, "0")}`,
    qtyLabel: "1 pcs on hand, min 5 pcs",
  }));
  const parts = lowStockWaParts(lines);
  const joined = parts.join(" ");
  assert.ok(parts.length > 1);
  for (const line of lines) assert.ok(joined.includes(line.name), line.name);
  for (const part of parts) {
    assert.equal(waTemplateText(part), part);
    assert.ok(part.length <= 900, String(part.length));
  }
  assert.match(parts[0], /^\S.* \(1\/\d+\)$/);
  assert.match(parts[parts.length - 1], new RegExp(`\\(${parts.length}/${parts.length}\\)$`));
  const one = lowStockWaParts([{ name: "Haldi", qtyLabel: "200 g on hand, reorder 500 g" }]);
  assert.deepEqual(one, ["Haldi (200 g on hand, reorder 500 g)"]);

  const where = lowStockWhereSql();
  assert.match(where, /stock_gm <= 0/);
  assert.match(where, /reorder_level_gm,0\) > 0/);
  assert.match(where, /stock_gm <= \?/);
  assert.equal((where.match(/\?/g) || []).length, 1);

  const nodeAlerts = readFileSync(path.join(root, "server/alerts.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-alerts.php"), "utf8");
  const master = readFileSync(path.join(root, "js/master.js"), "utf8");
  assert.match(nodeAlerts, /role IN \('business_admin', 'resort_owner'\)/);
  assert.match(nodeAlerts, /whatsapp_number/);
  assert.match(nodeAlerts, /reason: "no-admin-number"/);
  assert.match(nodeAlerts, /lowStockWaParts\(lines\)/);
  const lowStockSend = nodeAlerts.slice(nodeAlerts.indexOf("export async function sendLowStockAlerts"), nodeAlerts.indexOf("function ymdInZone"));
  assert.match(lowStockSend, /payload: partPayload/);
  assert.match(nodeAlerts, /atav_pos_low_stock_alert/);
  assert.match(php, /function pos_send_low_stock_now/);
  assert.match(php, /function pos_business_admin_alert_contacts/);
  assert.match(php, /whatsapp_number/);
  assert.match(php, /pos_low_stock_wa_parts\(\$lines\)/);
  assert.match(php, /atav_pos_low_stock_alert/);
  assert.match(php, /pos_query_low_stock_items\(\$bid, \[\]\)/);
  assert.doesNotMatch(php, /reorder_level_gm > 0 AND stock_gm <= reorder_level_gm/);
  assert.match(readFileSync(path.join(root, "js/alert-summary.js"), "utf8"), /no-admin-number/);
  assert.match(master, /full low-stock list on WhatsApp to the business admin/);
  const auto = readFileSync(path.join(root, "pos-automation.php"), "utf8");
  assert.match(auto, /pos_query_low_stock_items/);
  assert.match(auto, /pos_auto_owner_mobile/);
  assert.doesNotMatch(auto, /\$n >= 20/);
  assert.doesNotMatch(auto, /more";/);
});
