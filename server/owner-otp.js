import crypto from "node:crypto";
import { query, withConnection } from "./db.js";
import { sha256 } from "./audit.js";
import { loadAlertSettings } from "./alerts.js";
import { ensureAdminSecuritySchema } from "./admin-security.js";
import {
  LIMIT_MESSAGE,
  MAX_OTP_FAILS,
  OTP_TTL_MIN,
  RESEND_SEC,
  SEND_LIMIT_ACCOUNT,
  SEND_LIMIT_IP,
  hashOtp,
  otpCode,
  otpMatches,
} from "./admin-security-rules.js";
import { publicStatus, subscriptionBlock, subscriptionDenial } from "./subscription.js";
import {
  OWNER_OTP_MESSAGE,
  cpassApiKey,
  ownerMobileKey,
  sendLoginOtpWhatsApp,
} from "./owner-otp-request.js";

const MOBILE_SQL = `RIGHT(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(%s,''),'+',''),' ',''),'-',''),'(',''),')',''), 10)`;

function mobileExpr(column) {
  return MOBILE_SQL.replace("%s", column);
}

async function findOwners(mobile) {
  const key = ownerMobileKey(mobile);
  if (!key) return [];
  await ensureAdminSecuritySchema();
  const rows = await query(
    `SELECT u.id, u.business_id, u.branch_id, u.role, u.status, u.locked_until,
            b.id AS biz_id, b.name AS business_name, b.status AS business_status,
            b.subscription_expires_at, b.category, b.business_type, b.plan_id,
            b.bar_enabled, b.resort_enabled, b.zomato_allowed, b.swiggy_allowed,
            b.qr_module, b.online_store, b.store_banner_allowed, b.ecommerce_store
     FROM staff_users u
     JOIN businesses b ON b.id = u.business_id
     LEFT JOIN business_admin_security s ON s.staff_user_id = u.id
     WHERE u.role IN ('business_admin', 'resort_owner')
       AND u.status = 'active'
       AND IFNULL(b.status,'') <> 'deleted'
       AND (
         ${mobileExpr("u.mobile")} = ?
         OR ${mobileExpr("b.mobile")} = ?
         OR ${mobileExpr("s.whatsapp_number")} = ?
       )`,
    [key, key, key],
  );
  const now = Date.now();
  return rows.filter((row) => !row.locked_until || new Date(row.locked_until).getTime() <= now);
}

function sentMessage(extra = {}) {
  return { ok: true, sent: true, message: OWNER_OTP_MESSAGE, ...extra };
}

async function recentSend(staffIds, ip) {
  if (!staffIds.length) return { account: 0, ip: 0, latestAge: null };
  const marks = staffIds.map(() => "?").join(",");
  const [account] = await query(
    `SELECT COUNT(*) AS n FROM business_admin_otp
     WHERE purpose = 'owner_login' AND staff_user_id IN (${marks})
       AND code_sent_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)`,
    staffIds,
  );
  const [byIp] = await query(
    `SELECT COUNT(*) AS n FROM business_admin_otp
     WHERE purpose = 'owner_login' AND ip = ?
       AND code_sent_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)`,
    [ip || ""],
  );
  const [latest] = await query(
    `SELECT TIMESTAMPDIFF(SECOND, MAX(code_sent_at), NOW()) AS age
     FROM business_admin_otp
     WHERE purpose = 'owner_login' AND used_at IS NULL AND staff_user_id IN (${marks})
       AND code_expires_at > NOW()`,
    staffIds,
  );
  return {
    account: Number(account?.n || 0),
    ip: Number(byIp?.n || 0),
    latestAge: latest?.age == null ? null : Number(latest.age),
  };
}

async function logOwnerEvent(owner, event, ip, deviceId) {
  try {
    await query(
      `INSERT INTO business_admin_login_logs
        (id, staff_user_id, business_id, event, method, ip, device_id, detail)
       VALUES (?,?,?,?,?,?,?,?)`,
      [
        crypto.randomUUID(),
        owner.id || owner.staff_user_id,
        owner.business_id,
        String(event).slice(0, 40),
        "whatsapp",
        String(ip || "").slice(0, 64),
        String(deviceId || "").slice(0, 64),
        "owner_login",
      ],
    );
  } catch {
    /* history must not block sign-in */
  }
}

export async function sendOwnerOtp({ mobile, ip, deviceId, fetchImpl }) {
  const settings = await loadAlertSettings();
  if (settings.owner_otp_enabled === "0") {
    return { status: 403, body: { error: "WhatsApp OTP login is turned off." } };
  }
  const key = ownerMobileKey(mobile);
  if (!key) return { status: 400, body: { error: "Enter the 10-digit WhatsApp number on the business." } };
  const owners = await findOwners(key);
  if (!owners.length) return { status: 200, body: sentMessage() };
  const ids = owners.map((row) => row.id);
  const lockName = `owner-otp-${key}`;
  return withConnection(async (conn) => {
    const [locks] = await conn.query("SELECT GET_LOCK(?, 8) AS locked", [lockName]);
    if (Number(locks?.[0]?.locked) !== 1) return { status: 200, body: sentMessage() };
    try {
      const recent = await recentSend(ids, ip);
      if (recent.account >= SEND_LIMIT_ACCOUNT || recent.ip >= SEND_LIMIT_IP) {
        return { status: 429, body: { error: LIMIT_MESSAGE } };
      }
      if (recent.latestAge != null && recent.latestAge < RESEND_SEC) {
        return { status: 200, body: sentMessage({ resendAfter: RESEND_SEC - recent.latestAge }) };
      }
      const code = otpCode();
      const codeHash = hashOtp(code, key);
      const challenge = sha256(`owner-login:${key}`);
      if (ids.length) {
        const marks = ids.map(() => "?").join(",");
        await conn.query(
          `UPDATE business_admin_otp SET used_at = NOW()
           WHERE purpose = 'owner_login' AND used_at IS NULL AND staff_user_id IN (${marks})`,
          ids,
        );
      }
      for (const owner of owners) {
        await conn.query(
          `INSERT INTO business_admin_otp
            (id, staff_user_id, business_id, purpose, challenge_hash, code_hash, expires_at, code_expires_at, code_sent_at, ip, device_id)
           VALUES (?,?,?,?,?,?,DATE_ADD(NOW(), INTERVAL ${OTP_TTL_MIN} MINUTE),DATE_ADD(NOW(), INTERVAL ${OTP_TTL_MIN} MINUTE),NOW(),?,?)`,
          [crypto.randomUUID(), owner.id, owner.business_id, "owner_login", challenge, codeHash, String(ip || "").slice(0, 64), "owner-otp"],
        );
      }
      const cpassKey = cpassApiKey(settings, process.env.CPASS_API_KEY || "");
      const sent = await sendLoginOtpWhatsApp(cpassKey, key, code, fetchImpl);
      if (!sent.ok) {
        await conn.query(
          `UPDATE business_admin_otp SET used_at = NOW()
           WHERE purpose = 'owner_login' AND challenge_hash = ? AND code_hash = ? AND used_at IS NULL`,
          [challenge, codeHash],
        );
        return { status: 503, body: { error: "Could not send the WhatsApp code. Try again in a moment." } };
      }
      for (const owner of owners) await logOwnerEvent(owner, "otp_sent", ip, deviceId);
      return { status: 200, body: sentMessage({ resendAfter: RESEND_SEC }) };
    } finally {
      await conn.query("SELECT RELEASE_LOCK(?)", [lockName]);
    }
  });
}

async function openRows(mobile) {
  const key = ownerMobileKey(mobile);
  if (!key) return [];
  return query(
    `SELECT id, staff_user_id, business_id, code_hash, attempts, used_at,
            code_expires_at > NOW() AS code_open
     FROM business_admin_otp
     WHERE purpose = 'owner_login' AND challenge_hash = ? AND used_at IS NULL
     ORDER BY code_sent_at DESC`,
    [sha256(`owner-login:${key}`)],
  );
}

export async function verifyOwnerOtp({ mobile, code, businessId, finishStaffLogin, req, res }) {
  const settings = await loadAlertSettings();
  if (settings.owner_otp_enabled === "0") {
    return { status: 403, body: { error: "WhatsApp OTP login is turned off." } };
  }
  const key = ownerMobileKey(mobile);
  const digits = String(code || "").replace(/\D/g, "");
  const fail = { status: 400, body: { error: "That code does not match. Request a new one." } };
  if (!key || digits.length !== 6) return fail;
  const rows = await openRows(key);
  const open = rows.filter((row) => Number(row.code_open) === 1 && Number(row.attempts) < MAX_OTP_FAILS);
  if (!open.length) return fail;
  const sample = open[0];
  if (Number(sample.attempts) >= MAX_OTP_FAILS) return { status: 429, body: { error: LIMIT_MESSAGE } };
  if (!otpMatches(digits, key, sample.code_hash)) {
    const next = Number(sample.attempts) + 1;
    const ids = open.map((row) => row.id);
    const marks = ids.map(() => "?").join(",");
    await query(
      `UPDATE business_admin_otp
       SET attempts = ?, used_at = IF(? >= ${MAX_OTP_FAILS}, NOW(), used_at)
       WHERE id IN (${marks})`,
      [next, next, ...ids],
    );
    const deviceId = String(req?.body?.deviceId || req?.body?.device_id || "");
    const ip = String(req?.headers?.["x-forwarded-for"] || req?.socket?.remoteAddress || "").split(",")[0].trim();
    for (const row of open) await logOwnerEvent(row, next >= MAX_OTP_FAILS ? "otp_lockout" : "otp_fail", ip, deviceId);
    return next >= MAX_OTP_FAILS ? { status: 429, body: { error: LIMIT_MESSAGE } } : fail;
  }
  const byStaff = new Map();
  for (const row of open) {
    if (otpMatches(digits, key, row.code_hash)) byStaff.set(row.staff_user_id, row);
  }
  const matches = [...byStaff.values()];
  const wanted = String(businessId || "").trim();
  if (!wanted && matches.length > 1) {
    const shopIds = matches.map((row) => row.business_id);
    const marks = shopIds.map(() => "?").join(",");
    const shops = await query(
      `SELECT id, name FROM businesses WHERE id IN (${marks}) AND IFNULL(status,'') <> 'deleted'`,
      shopIds,
    );
    return {
      status: 200,
      body: {
        ok: true,
        choose: true,
        shops: shops.map((shop) => ({ id: shop.id, name: shop.name || "Shop" })),
      },
    };
  }
  const picked = wanted ? matches.find((row) => row.business_id === wanted) : matches[0];
  if (!picked) return fail;
  const [user] = await query("SELECT * FROM staff_users WHERE id = ? LIMIT 1", [picked.staff_user_id]);
  const [business] = await query("SELECT * FROM businesses WHERE id = ? LIMIT 1", [picked.business_id]);
  if (!user || user.status !== "active" || !business || business.status === "deleted") {
    return { status: 403, body: { error: "User is inactive" } };
  }
  const status = publicStatus(business);
  if (subscriptionBlock(status)) {
    return { status: 403, body: subscriptionDenial(business, status) };
  }
  const ids = open.map((row) => row.id);
  const marks = ids.map(() => "?").join(",");
  await query(`UPDATE business_admin_otp SET used_at = NOW() WHERE id IN (${marks}) AND used_at IS NULL`, ids);
  const deviceId = String(req?.body?.deviceId || req?.body?.device_id || "");
  const ip = String(req?.headers?.["x-forwarded-for"] || req?.socket?.remoteAddress || "").split(",")[0].trim();
  await logOwnerEvent(user, "otp_ok", ip, deviceId);
  await finishStaffLogin(req, res, { user, business, branchId: user.branch_id, remember: true });
  return { status: 200, body: null };
}

export function registerOwnerOtp(app, { finishStaffLogin, clientIp }) {
  app.post("/api/auth/owner-otp/send", async (req, res) => {
    try {
      const out = await sendOwnerOtp({
        mobile: req.body?.mobile,
        ip: clientIp(req),
        deviceId: req.body?.deviceId || req.body?.device_id || "",
        fetchImpl: globalThis.fetch,
      });
      res.status(out.status).json(out.body);
    } catch (err) {
      res.status(500).json({ error: "Could not send the WhatsApp code. Try again in a moment." });
    }
  });

  app.post("/api/auth/owner-otp/verify", async (req, res) => {
    try {
      const out = await verifyOwnerOtp({
        mobile: req.body?.mobile,
        code: req.body?.code,
        businessId: req.body?.businessId,
        finishStaffLogin,
        req,
        res,
      });
      if (out.body) res.status(out.status).json(out.body);
    } catch {
      res.status(500).json({ error: "That code does not match. Request a new one." });
    }
  });
}
