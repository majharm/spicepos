export const LOGIN_OTP_URL = "https://cpass.atavtelecom.in/app/send-whatsapp-message";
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

export function loginOtpRequest(apiKey, mobile, code) {
  const key = String(apiKey || "");
  const local = ownerMobileKey(mobile);
  const to = local ? `91${local}` : "";
  const otp = String(code || "");
  const params = new URLSearchParams();
  params.set("key", key);
  params.set("to", to);
  params.set("tpl_name", LOGIN_OTP_TEMPLATE);
  params.append("var_values[]", otp);
  return {
    url: LOGIN_OTP_URL,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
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
      method: "POST",
      headers: req.headers,
      body: req.body,
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    if (!cpassSendOk(res.status, text)) return { ok: false, status: res.status, error: "wa-failed" };
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}
