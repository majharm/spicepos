import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cpassSendOk, loginOtpRequest, LOGIN_OTP_TEMPLATE, LOGIN_OTP_URL, ownerMobileKey } from "./owner-otp-request.js";

test("owner WhatsApp login uses the login_otp template and the registered number", () => {
  assert.equal(ownerMobileKey("+91 86009 09129"), "8600909129");
  assert.equal(ownerMobileKey("123"), "");
  const req = loginOtpRequest("secret-key", "8600909129", "048213");
  assert.match(req.url, /^https:\/\/cpass\.atavtelecom\.in\/app\/send-whatsapp-message\?/);
  assert.equal(req.method, "GET");
  assert.match(req.url, /(?:\?|&)key=secret-key(?:&|$)/);
  assert.match(req.url, /(?:\?|&)to=918600909129(?:&|$)/);
  assert.match(req.url, /(?:\?|&)tpl_name=login_otp(?:&|$)/);
  assert.match(req.url, /var_values%5B%5D=048213/);
  assert.equal(LOGIN_OTP_TEMPLATE, "login_otp");
  assert.equal(cpassSendOk(200, '{"status":"success"}'), true);
  assert.equal(cpassSendOk(401, '{"status":"error","message":"Invalid API key."}'), false);
  assert.equal(cpassSendOk(200, '{"status":"error"}'), false);
});

test("shop login and PHP fallback expose passwordless owner OTP", () => {
  const login = fs.readFileSync(new URL("../login.html", import.meta.url), "utf8");
  const php = fs.readFileSync(new URL("../pos-owner-otp.php", import.meta.url), "utf8");
  const core = fs.readFileSync(new URL("../pos-php-core.php", import.meta.url), "utf8");
  const auth = fs.readFileSync(new URL("./auth.js", import.meta.url), "utf8");
  const node = fs.readFileSync(new URL("./owner-otp.js", import.meta.url), "utf8");
  assert.match(login, /id="owner-otp-open"/);
  assert.match(login, /Sign in with WhatsApp OTP/);
  assert.match(login, /js\/owner-otp-login\.js\?v=20261201otp1/);
  assert.match(php, /login_otp/);
  assert.match(php, /https:\/\/cpass\.atavtelecom\.in\/app\/send-whatsapp-message/);
  assert.match(php, /tpl_name/);
  assert.match(php, /var_values\[\]/);
  assert.match(php, /owner_otp_enabled/);
  assert.match(php, /otp_sent/);
  assert.match(php, /CURLOPT_HTTPGET/);
  assert.match(php, /var_values%5B%5D|var_values\[\]/);
  assert.doesNotMatch(php, /pos_wa_send\(\$cfg/);
  assert.match(node, /sendLoginOtpWhatsApp/);
  assert.doesNotMatch(node, /sendWhatsApp/);
  assert.match(php, /auth\/owner-otp\/send/);
  assert.match(php, /auth\/owner-otp\/verify/);
  assert.match(php, /SELECT u\.id, u\.business_id, u\.locked_until/);
  assert.equal(php.includes("u.permissions"), false);
  assert.match(core, /pos_owner_otp_dispatch/);
  assert.match(auth, /registerOwnerOtp/);
  assert.match(node, /\/api\/auth\/owner-otp\/send/);
});
