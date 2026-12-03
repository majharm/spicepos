(() => {
  const openBtn = document.getElementById("owner-otp-open");
  const panel = document.getElementById("owner-otp");
  const loginForm = document.getElementById("login-form");
  const sendForm = document.getElementById("owner-otp-send-form");
  const verifyForm = document.getElementById("owner-otp-verify-form");
  if (!openBtn || !panel || !loginForm || !sendForm || !verifyForm) return;

  const hint = document.getElementById("owner-otp-hint");
  const mobileInput = document.getElementById("owner-otp-mobile");
  const codeInput = document.getElementById("owner-otp-code");
  const shopsBox = document.getElementById("owner-otp-shops");
  let pickedShop = "";
  let sending = false;

  function say(text, bad) {
    if (!hint) return;
    hint.textContent = text || "";
    hint.className = bad ? "hint error" : "hint";
  }

  function showPanel(on) {
    panel.hidden = !on;
    loginForm.hidden = on;
    if (on) mobileInput?.focus();
  }

  function showSubscription(data) {
    const box = document.getElementById("subscription-alert");
    const title = document.getElementById("subscription-alert-title");
    const message = document.getElementById("subscription-alert-message");
    if (!box || !title || !message) return false;
    title.textContent = data.title || "Subscription Expired!";
    message.textContent = data.error || "";
    box.hidden = false;
    return true;
  }

  async function post(path, body) {
    const result = await window.posRequest(path, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return result;
  }

  async function postOnce(path, body) {
    const res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  openBtn.addEventListener("click", () => showPanel(true));
  document.getElementById("owner-otp-back")?.addEventListener("click", () => {
    showPanel(false);
    say("");
  });

  function mobileKey(raw) {
    let n = String(raw || "").replace(/\D/g, "");
    if (n.startsWith("00")) n = n.slice(2);
    if (n.startsWith("91") && n.length >= 12) n = n.slice(-10);
    else if (n.startsWith("0") && n.length === 11) n = n.slice(1);
    else if (n.length > 10) n = n.slice(-10);
    return /^\d{10}$/.test(n) ? n : "";
  }

  sendForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (sending) return;
    if (!mobileKey(mobileInput.value)) {
      say("Enter the 10-digit WhatsApp number on the business.", true);
      return;
    }
    const sendBtn = document.getElementById("owner-otp-send-btn");
    const resendBtn = document.getElementById("owner-otp-resend");
    sending = true;
    if (sendBtn) sendBtn.disabled = true;
    if (resendBtn) resendBtn.disabled = true;
    say("Sending the WhatsApp code…");
    pickedShop = "";
    if (shopsBox) {
      shopsBox.hidden = true;
      shopsBox.innerHTML = "";
    }
    try {
      const { res, data } = await postOnce("/api/auth/owner-otp/send", { mobile: mobileInput.value });
      if (!res.ok) throw new Error(data?.error || "Could not send the WhatsApp code.");
      verifyForm.hidden = false;
      say(data?.message || "If this number belongs to a business owner, the code is on the way.");
      codeInput?.focus();
    } catch (err) {
      say(err.message, true);
    } finally {
      sending = false;
      if (sendBtn) sendBtn.disabled = false;
      if (resendBtn) resendBtn.disabled = false;
    }
  });

  document.getElementById("owner-otp-resend")?.addEventListener("click", () => sendForm.requestSubmit());

  function paintShops(shops) {
    if (!shopsBox) return;
    shopsBox.hidden = false;
    shopsBox.innerHTML = `<p class="auth-note">This number is on more than one shop. Choose one.</p>${shops
      .map(
        (shop) =>
          `<button class="btn" type="button" data-shop="${String(shop.id || "").replace(/"/g, "")}">${String(shop.name || "Shop")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")}</button>`,
      )
      .join(" ")}`;
    shopsBox.querySelectorAll("[data-shop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pickedShop = btn.getAttribute("data-shop") || "";
        verifyForm.requestSubmit();
      });
    });
  }

  verifyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    say("Checking the code…");
    try {
      const { res, data } = await post("/api/auth/owner-otp/verify", {
        mobile: mobileInput.value,
        code: codeInput.value,
        businessId: pickedShop,
        ...(window.POSDevice?.payload?.() || {}),
      });
      if (data?.choose && Array.isArray(data.shops)) {
        say("Choose the shop to open.");
        paintShops(data.shops);
        return;
      }
      if (!res.ok) {
        if (String(data?.code || "").startsWith("subscription_") && showSubscription(data)) {
          say("");
          return;
        }
        throw new Error(data?.error || "That code does not match.");
      }
      location.href = "/index.html";
    } catch (err) {
      say(err.message, true);
    }
  });
})();
