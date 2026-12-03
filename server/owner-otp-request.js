export const LOGIN_OTP_URL = "https://cpass.atavtelecom.in/app/send-whatsapp-message";
export const CPASS_URL = LOGIN_OTP_URL;
export const CPASS_DEFAULT_KEY = "F177DE9EF310449C1315D907A3D93E32B625F0EA";
export const WA_MASTER_KEYS = [
  "56e4be3511d76e32c1ec4b9c26afc48e9cb8d2833984095a62f9357894c6f814",
  "b99fcac4528c679916dcd461f5d834a098c9f9fa2fd349c67395fb028579cc1b",
];
export const LOGIN_OTP_TEMPLATE = "login_otp";
export const OWNER_OTP_MESSAGE =
  "If this WhatsApp number belongs to a business owner, a login code is on the way. It expires in 5 minutes.";

export function ownerMobileKey(raw) {
  const d = String(raw || "").replace(/\D/g, "");
  let n = d.startsWith("00") ? d.slice(2) : d;
  if (n.startsWith("91") && n.length >= 12) n = n.slice(-10);
  else if (n.startsWith("0") && n.length === 11) n = n.slice(1);
  else if (n.length > 10) n = n.slice(-10);
  return /^\d{10}$/.test(n) ? n : "";
}

export function cpassApiKey(cfg = {}, envKey = "") {
  const candidates = [envKey, cfg.cpass_api_key, cfg.apiKey, cfg.wa_api_key, cfg.api_key];
  for (const raw of candidates) {
    const key = String(raw || "").trim();
    if (key && !WA_MASTER_KEYS.includes(key)) return key;
  }
  return CPASS_DEFAULT_KEY;
}

export function cpassQuery(fields) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      for (const item of value) params.append(name, item == null ? "" : String(item));
      continue;
    }
    if (value == null || value === "") continue;
    params.append(name, String(value));
  }
  return params.toString();
}

export function loginOtpRequest(apiKey, mobile, code) {
  const key = String(apiKey || "");
  const local = ownerMobileKey(mobile);
  const to = local ? `91${local}` : "";
  const otp = String(code || "");
  const query = cpassQuery({
    key,
    to,
    tpl_name: LOGIN_OTP_TEMPLATE,
    "var_values[]": otp,
  });
  return {
    url: `${LOGIN_OTP_URL}?${query}`,
    method: "GET",
    headers: { Accept: "application/json" },
  };
}

export function cpassSendOk(status, text) {
  const code = Number(status) || 0;
  if (code < 200 || code >= 300) return false;
  const raw = String(text || "").trim();
  if (!raw) return true;
  try {
    const json = JSON.parse(raw);
    if (!json || typeof json !== "object") return true;
    if (json.status === "error" || json.ok === false || json.success === false) return false;
  } catch {
    return true;
  }
  return true;
}

export async function sendLoginOtpWhatsApp(apiKey, mobile, code, fetchImpl = fetch) {
  if (!apiKey || !ownerMobileKey(mobile) || !/^\d{6}$/.test(String(code || ""))) {
    return { ok: false, error: "missing-key" };
  }
  const req = loginOtpRequest(apiKey, mobile, code);
  try {
    const res = await fetchImpl(req.url, {
      method: "GET",
      headers: req.headers,
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    if (!cpassSendOk(res.status, text)) return { ok: false, status: res.status, error: "wa-failed" };
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}
