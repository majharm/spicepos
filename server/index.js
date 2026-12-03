import "./load-env.js";
import express from "express";
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { query, withTransaction } from "./db.js";
import { bid, branchId, authUser } from "./context.js";
import { lineAmount, round2, registerCrud, itemBillName, stampSaleLineVariant } from "./crud.js";
import { fyRangeForToday } from "./fy.js";
import { createdToday, saleNotVoidSql } from "./sql-time.js";
import { buildReports, reportsToSheets } from "./reports.js";
import { registerOfferProfit } from "./offer-profit.js";
import { registerItemPurchaseReport } from "./purchase-item-report.js";
import { registerItemSalesReport } from "./sales-item-report.js";
import { registerItemOversellReport } from "./item-oversell-report.js";
import { buildGrowthDashboard, answerGrowthQuestion, growthToSheets } from "./growth.js";
import { mintJarvisSession } from "./jarvis.js";
import { mintJarvisGoogleSession } from "./jarvis-google.js";
import { listCombos, createCombo } from "./combos.js";
import { listOffers, createOffer, updateOffer, getOffer, setOfferStatus, deleteOffer, duplicateOffer, offerStats, suggestOffers, getPromoSettings, savePromoSettings, recordOfferRedemptions } from "./offers.js";
import { workbookXml } from "./excel.js";
import { ensureSchema, seedPlatform } from "./schema.js";
import { companyTimezone, normalizeTimezone, shopTimezonePayload, tzOffsetFor } from "./timezone.js";
import { attachAuth, registerAuth, requireStaff, requirePerm } from "./auth.js";
import { normalizeLocale, normalizeInvoiceLanguage, normalizeWhatsappLanguage, clipInvoiceText, attachInvoiceText, invoiceMarkUrl } from "./i18n.js";
import { registerMaster } from "./master.js";
import { registerSyncEngine } from "./sync-engine.js";
import { ackNotifyCampaigns, listShopNotices } from "./notify-routes.js";
import { registerTenant } from "./tenant.js";
import { registerHub } from "./hub.js";
import { registerBackup } from "./backup.js";
import { registerUnits, ensureInventoryUnits } from "./units.js";
import { registerTaxes, ensureTaxRates } from "./taxes.js";
import { registerAccounts, recordCreditSale, settleCustomerInvoice, listCustomerReceipts, attachPaymentsToOrders, invoiceOpenDueByCustomer, hydrateCustomerOutstandingRows, persistHydratedOutstanding, recomputeAllBusinessesOutstanding } from "./accounts.js";
import { registerDueReminders } from "./due-reminders.js";
import { clipIdempotencyKey, ensureIdempotencyTable, findIdempotent, saveIdempotent, parseIdempotentPayload } from "./idempotency.js";
import "../js/pay-integrity.js";
import { postSaleJournal } from "./accounting.js";
import { audit } from "./audit.js";
import { getPlatformSettings, shopSupportContact } from "./settings.js";
import { sendLowStockAlerts, tickShopAlerts, startAlertScheduler, scheduleAlertTick } from "./alerts.js";
import { registerRecurring, startRecurringScheduler, ensureRecurringSchema } from "./recurring.js";
import { registerQuotations, ensureQuotationSchema } from "./quotations.js";
import { registerCrm, ensureCrmSchema } from "./crm.js";
import { registerSupportTickets } from "./support-tickets.js";
import { registerMailbox, ensureMailboxSchema, deliverInvoiceCopy } from "./mail-box.js";
import { deliverInvoiceWhatsApp } from "./invoice-whatsapp.js";
import { registerAdvanced, computeSaleLine, billedPrintQty, applySaleStock, applyLoyaltyOnSale, pharmacyLineSnapshot, enrichCatalogPharmacy, enrichCatalogBarcodes, saleStockQty, persistSaleLineNote, persistPrintSaleLine, assertApparelSaleStock } from "./advanced.js";
import { registerReturns } from "./returns.js";
import { registerAnalyticsPublic, registerAnalyticsMaster } from "./analytics.js";
import { registerSeoPublic, registerSeoMaster } from "./seo.js";
import { registerLoginPagePublic, registerLoginPageMaster, ensureLoginPageSchema } from "./login-page.js";
import { registerRxPublic, registerRxStaff } from "./prescriptions.js";
import { registerSalonPublic, registerSalonStaff, ensureSalonSchema } from "./salon.js";
import { registerPrintPublic, registerPrintStaff, ensurePrintSchema, attachPrintInvoiceLines } from "./print.js";
import { registerGymPublic, registerGymStaff, ensureGymSchema } from "./gym.js";
import { registerBarStaff, ensureBarSchema } from "./bar.js";
import { registerResortPublic, registerResortStaff, ensureResortSchema, resortMenuFlags } from "./resort.js";
import { registerBrandStaff, ensureBrandSchema, listBrands } from "./brands.js";
import { registerCustomerDedupeStaff, registerCustomerDedupeMaster, ensureCustomerDedupeSchema } from "./customers-dedupe.js";
import "../js/discount.js";
import "../js/payment-methods.js";
import { registerQrPublic, registerQrStaff, ensureQrOrderSchema, linkQrOrderSale } from "./qr-ordering.js";
import { registerOnlineStorePublic, registerOnlineStoreStaff, registerOnlineStoreMaster, ensureOnlineStoreSchema } from "./online-store.js";
import { registerEcommercePublic, registerEcommerceStaff, registerEcommerceMaster, ensureEcommerceSchema } from "./ecommerce.js";
import { registerAggregatorPublic, registerAggregatorStaff } from "./aggregator.js";
import { registerAutomationSettings } from "./automation-settings.js";
import { registerApiV1 } from "./api-v1.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const publicDir = path.join(root);
const app = express();
app.set("trust proxy", true);
app.use((req, _res, next) => {
  const orig = req.originalUrl || req.url || "";
  const mapped = rewriteToApi(orig, req.headers["x-pos-path"]);
  const origPath = orig.split("?")[0];
  const bare =
    origPath.startsWith("/auth/") ||
    origPath === "/health" ||
    origPath.startsWith("/support-contact") ||
    origPath.startsWith("/bootstrap");
  if (mapped.startsWith("/api") && (isAliasedApi(orig) || bare)) {
    req.url = mapped;
  }
  next();
});
app.use(express.json({ limit: "32mb" }));
app.use((req, res, next) => {
  if (req.path === "/pos-bridge.json" || req.path === "/.env" || req.path.startsWith("/.env.")) {
    res.status(404).end();
    return;
  }
  if (
    req.path.startsWith("/server/") ||
    req.path.startsWith("/node_modules/") ||
    req.path.startsWith("/scripts/") ||
    req.path.startsWith("/uploads/") ||
    req.path === "/server.js" ||
    req.path === "/app.js" ||
    req.path === "/index.js" ||
    req.path === "/Procfile" ||
    req.path === "/package.json" ||
    req.path === "/package-lock.json"
  ) {
    res.status(404).end();
    return;
  }
  next();
});
app.use(attachAuth);
registerAuth(app);
registerQrPublic(app);
registerOnlineStorePublic(app);
registerEcommercePublic(app);
registerAggregatorPublic(app);
registerRxPublic(app);
registerSalonPublic(app);
registerPrintPublic(app);
registerGymPublic(app);
registerResortPublic(app);
registerAnalyticsPublic(app);
registerSeoPublic(app);
registerLoginPagePublic(app);

const PUBLIC_INVOICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function publicCompanyPayload(row = {}) {
  const keys = [
    "name",
    "address",
    "phone",
    "email",
    "gstin",
    "state",
    "logo_url",
    "invoice_footer",
    "invoice_terms",
    "invoice_language",
    "locale",
    "fssai_licence_no",
    "drug_licence_no",
    "drug_licence_type",
    "pharmacy_registration_no",
    "other_licence_no",
    "licence_expiry",
    "ndps_licence_no",
    "payment_qr_url",
    "payment_upi",
    "invoice_signature_url",
    "invoice_stamp_url",
    "invoice_signature_enabled",
    "invoice_stamp_enabled",
  ];
  const out = {};
  for (const key of keys) {
    if (row[key] != null && row[key] !== "") out[key] = row[key];
  }
  return out;
}

app.get("/api/invoices/:id", async (req, res) => {
  const id = String(req.params.id || "");
  if (!PUBLIC_INVOICE_ID.test(id)) {
    res.status(400).json({ error: "Invalid invoice id" });
    return;
  }
  try {
    const [order] = await query("SELECT * FROM sales_orders WHERE id = ? LIMIT 1", [id]);
    if (!order) {
      res.status(404).json({ error: "Invoice not found" });
      return;
    }
    const lines = await query(
      "SELECT * FROM sales_order_lines WHERE order_id = ? AND business_id = ? ORDER BY created_at",
      [id, order.business_id],
    ).catch(() =>
      query("SELECT * FROM sales_order_lines WHERE order_id = ? AND business_id = ?", [id, order.business_id]),
    );
    order.lines = lines;
    if (!lines.length) {
      await attachPrintInvoiceLines([order], order.business_id);
    }
    const [company] = await query(
      "SELECT * FROM company_settings WHERE business_id = ? LIMIT 1",
      [order.business_id],
    );
    const [business] = await query(
      "SELECT id, name, category, business_type FROM businesses WHERE id = ? LIMIT 1",
      [order.business_id],
    );
    const items = await query(
      `SELECT id, name, local_name, hsn, code, gst_rate, mrp, category
       FROM items WHERE business_id = ?`,
      [order.business_id],
    );
    res.setHeader("Cache-Control", "no-store");
    let payments = [];
    if (order.customer_id && !String(order.customer_email || "").trim()) {
      try {
        const [cust] = await query(
          "SELECT email FROM customers WHERE id = ? AND business_id = ? LIMIT 1",
          [order.customer_id, order.business_id],
        );
        if (cust?.email) order.customer_email = cust.email;
      } catch {
        /* email stays off the bill when the column is unavailable */
      }
    }
    if (order.customer_id) {
      try {
        payments = await query(
          `SELECT * FROM account_ledger
           WHERE business_id = ? AND party_type = 'customer' AND LOWER(entry_type) = 'receipt'
             AND party_id = ?
           ORDER BY created_at ASC, entry_no ASC
           LIMIT 1000`,
          [order.business_id, order.customer_id],
        );
      } catch {
        payments = [];
      }
    }
    res.json({
      order: { ...order, lines: order.lines || [], payments },
      company: publicCompanyPayload(company || { name: business?.name || "ATAV POS" }),
      business: business || {},
      items,
    });
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.use((req, res, next) => {
  const url = canonApiUrl(req.originalUrl || "", req.headers["x-pos-path"]);
  if (!isApiUrl(url)) return next();
  if (
    url.startsWith("/api/auth") ||
    url.startsWith("/api/qr/") ||
    url.startsWith("/api/webhooks/") ||
    url.startsWith("/api/rx/") ||
    url.startsWith("/api/salon/public") ||
    url.startsWith("/api/print/public") ||
    url.startsWith("/api/gym/public") ||
    url.startsWith("/api/invoices") ||
    url.startsWith("/api/quotations/public") ||
    url.startsWith("/api/health") ||
    url.startsWith("/api/master") ||
    url.startsWith("/api/v1") ||
    url.startsWith("/api/analytics") ||
    url.startsWith("/api/seo") ||
    url.startsWith("/api/login-page") ||
    url.startsWith("/api/support-contact")
  ) {
    return next();
  }
  return requireStaff(req, res, next);
});
registerMaster(app);
registerApiV1(app);
registerSyncEngine(app);
registerOnlineStoreMaster(app);
registerEcommerceMaster(app);
registerCustomerDedupeMaster(app);
registerAnalyticsMaster(app);
registerSeoMaster(app);
registerLoginPageMaster(app);
registerTenant(app);
registerHub(app);
registerOfferProfit(app);
registerItemPurchaseReport(app);
registerItemSalesReport(app);
registerItemOversellReport(app);
registerAdvanced(app);
registerReturns(app);
registerBackup(app);
registerUnits(app);
registerTaxes(app);
registerQrStaff(app);
registerOnlineStoreStaff(app);
registerEcommerceStaff(app);
registerAggregatorStaff(app);
registerRxStaff(app);
registerSalonStaff(app);
registerPrintStaff(app);
registerGymStaff(app);
registerBarStaff(app);
registerResortStaff(app);
registerBrandStaff(app);
registerCustomerDedupeStaff(app);

app.get("/api/support-contact", async (_req, res) => {
  try {
    res.json(await getPlatformSettings());
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/health", async (_req, res) => {
  try {
    await query("SELECT 1");
    scheduleAlertTick();
    res.json({ ok: true, multiTenant: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err.message) });
  }
});

const CATALOG_ITEM_SELECT = `id, code, name, local_name, category, subcategory, color, size, wearer_type,
  base_unit, unit, purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, barcode, mrp, brand, brand_id,
  stock_gm, reorder_level_gm, status, business_id,
  generic_name, medicine_type, manufacturer, pack_size, pack_unit, units_per_pack, batch_no, default_expiry,
  (image_url IS NOT NULL AND image_url <> '') AS has_image`;

function slimCatalogItem(row) {
  if (!row || typeof row !== "object") return row;
  const url = String(row.image_url || "");
  const has = Boolean(row.has_image) || url !== "";
  if (url.startsWith("data:")) {
    const { image_url, ...rest } = row;
    return { ...rest, has_image: true, barcode: rest.barcode != null ? String(rest.barcode) : rest.barcode };
  }
  const out = { ...row, has_image: has };
  if (!url) delete out.image_url;
  if (out.barcode != null && out.barcode !== "") out.barcode = String(out.barcode);
  return out;
}

async function listCatalogItems(businessId) {
  try {
    const rows = await query(
      `SELECT ${CATALOG_ITEM_SELECT} FROM items WHERE business_id = ? ORDER BY category, subcategory, name`,
      [businessId],
    );
    return enrichCatalogBarcodes(businessId, await enrichCatalogPharmacy(businessId, (rows || []).map(slimCatalogItem)));
  } catch {
    const rows = await query(
      "SELECT * FROM items WHERE business_id = ? ORDER BY category, subcategory, name",
      [businessId],
    );
    return enrichCatalogBarcodes(businessId, await enrichCatalogPharmacy(businessId, (rows || []).map(slimCatalogItem)));
  }
}

app.post("/api/notifications/ack", requireStaff, async (req, res) => {
  try {
    res.json(await ackNotifyCampaigns(bid(), req.body?.ids, req.body?.push));
  } catch (err) {
    res.status(400).json({ error: String(err.message || err) });
  }
});

const shopAlertAfter = new Map();
function scheduleShopAlerts(businessId) {
  const now = Date.now();
  if (now < (shopAlertAfter.get(businessId) || 0)) return;
  shopAlertAfter.set(businessId, now + 10 * 60 * 1000);
  void tickShopAlerts(businessId).catch((err) => console.error("shop alert tick failed:", err.message));
}

app.get("/api/bootstrap", requireStaff, async (_req, res) => {
  try {
    const businessId = bid();
    const [
      companyRows,
      businessRows,
      items,
      brands,
      customerRows,
      packs,
      notes,
      units,
      taxes,
      combos,
      offers,
      offerSettings,
    ] = await Promise.all([
      query("SELECT * FROM company_settings WHERE business_id = ? LIMIT 1", [businessId]),
      query("SELECT * FROM businesses WHERE id = ?", [businessId]),
      listCatalogItems(businessId),
      listBrands(businessId).catch(() => []),
      query("SELECT * FROM customers WHERE business_id = ? ORDER BY name", [businessId]),
      query("SELECT * FROM packs WHERE business_id = ? ORDER BY name", [businessId]),
      listShopNotices(businessId).catch(() =>
        query(
          `SELECT id, title, body, image_url, locale, created_at FROM notifications
           WHERE business_id IS NULL OR business_id = '' OR business_id = ? ORDER BY created_at DESC LIMIT 20`,
          [businessId],
        ),
      ),
      ensureInventoryUnits(businessId).catch(() => []),
      ensureTaxRates(businessId).catch(() => []),
      listCombos(businessId).catch(() => []),
      listOffers(businessId).catch(() => []),
      getPromoSettings(businessId).catch(() => ({ stacking: "product_and_bill" })),
    ]);
    const [company] = companyRows;
    const [business] = businessRows;
    const packItems = packs.length
      ? await query(
          `SELECT pi.*, i.name AS spice_name, i.local_name, i.code AS item_code
           FROM pack_items pi
           JOIN items i ON i.id = pi.item_id
           WHERE pi.pack_id IN (${packs.map(() => "?").join(",")})
           ORDER BY pi.sort_order`,
          packs.map((p) => p.id),
        )
      : [];
    const [dues, planRows, support] = await Promise.all([
      invoiceOpenDueByCustomer(businessId),
      business?.plan_id
        ? query(
            "SELECT id, code, name, fee_monthly, max_branches, max_users, max_devices FROM subscription_plans WHERE id = ?",
            [business.plan_id],
          )
        : Promise.resolve([]),
      shopSupportContact(businessId),
    ]);
    const customers = hydrateCustomerOutstandingRows(customerRows, dues).filter(
      (c) => String(c?.status || "").toLowerCase() !== "merged" && !c?.merged_into,
    );
    void persistHydratedOutstanding(customers, customerRows).catch(() => {});
    res.json({
      company: {
        ...attachInvoiceText(company, business),
        ...companyTimezone(company || {}),
      },
      business,
      plan: planRows[0] || null,
      support,
      notes,
      items,
      brands,
      units,
      taxes,
      customers,
      packs: packs.map((p) => ({
        ...p,
        items: packItems.filter((row) => row.pack_id === p.id),
      })),
      combos,
      offers,
      offerSettings,
      resortMenu: await resortMenuFlags(businessId, business).catch(() => ({ show_online_orders: 0 })),
    });
    scheduleShopAlerts(businessId);
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/items/:id", requireStaff, async (req, res) => {
  try {
    const [item] = await query("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", [
      req.params.id,
      bid(),
    ]);
    if (!item) {
      res.status(404).json({ error: "Item not found" });
      return;
    }
    res.json({ item });
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/orders", requireStaff, requirePerm("orders"), async (_req, res) => {
  try {
    const orders = await query(
      `SELECT o.*, c.outstanding AS customer_outstanding, COALESCE(
         NULLIF(TRIM(o.customer_name), ''),
         NULLIF(TRIM(c.business_name), ''),
         NULLIF(TRIM(c.name), ''),
         'Walk-in'
       ) AS customer_name
       FROM sales_orders o
       LEFT JOIN customers c ON c.id = o.customer_id AND c.business_id = o.business_id
       WHERE o.business_id = ?
       ORDER BY CAST(SUBSTRING(o.order_number, 4) AS UNSIGNED) DESC, o.created_at DESC
       LIMIT 80`,
      [bid()],
    );
    const ids = orders.map((o) => o.id);
    const lines = ids.length
      ? await query(
          `SELECT * FROM sales_order_lines WHERE order_id IN (${ids.map(() => "?").join(",")}) ORDER BY created_at`,
          ids,
        ).catch(() =>
          query(`SELECT * FROM sales_order_lines WHERE order_id IN (${ids.map(() => "?").join(",")})`, ids),
        )
      : [];
    const receipts = await listCustomerReceipts(orders.map((o) => o.customer_id));
    const bundled = orders.map((o) => ({
      ...o,
      lines: lines.filter((l) => l.order_id === o.id),
    }));
    await attachPrintInvoiceLines(bundled, bid());
    res.json(attachPaymentsToOrders(bundled, receipts));
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/purchases", requireStaff, requirePerm("purchases"), async (_req, res) => {
  try {
    const purchases = await query(
      "SELECT * FROM purchases WHERE business_id = ? ORDER BY created_at DESC LIMIT 80",
      [bid()],
    );
    const ids = purchases.map((p) => p.id);
    const lines = ids.length
      ? await query(
          `SELECT * FROM purchase_lines WHERE purchase_id IN (${ids.map(() => "?").join(",")})`,
          ids,
        )
      : [];
    res.json(
      purchases.map((p) => ({
        ...p,
        lines: lines.filter((l) => l.purchase_id === p.id),
      })),
    );
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/suppliers", requireStaff, requirePerm("suppliers"), async (_req, res) => {
  try {
    res.json(await query("SELECT * FROM suppliers WHERE business_id = ? ORDER BY name", [bid()]));
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/today", requireStaff, async (_req, res) => {
  try {
    const [today] = await query(
      `SELECT COUNT(*) AS bills,
              COALESCE(SUM(total),0) AS takings,
              COALESCE(SUM(gst),0) AS gst
       FROM sales_orders
       WHERE business_id = ? AND ${createdToday()} AND ${saleNotVoidSql()}`,
      [bid()],
    );
    res.json({ today: today || { bills: 0, takings: 0, gst: 0 } });
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/reports", requireStaff, requirePerm("reports"), async (req, res) => {
  const fy = fyRangeForToday();
  const from = String(req.query.from || fy.from);
  const to = String(req.query.to || fy.to);
  try {
    res.json(await buildReports(from, to));
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/api/combos", requireStaff, async (_req, res) => {
  try {
    res.json(await listCombos());
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Combos failed") });
  }
});

app.post("/api/combos", requireStaff, async (req, res) => {
  try {
    const combo = await createCombo(req.body || {});
    res.json({ ok: true, combo });
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Could not create combo") });
  }
});

app.get("/api/offers", requireStaff, async (_req, res) => {
  try {
    res.json(await listOffers());
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Offers failed") });
  }
});
app.get("/api/offers/stats", requireStaff, async (_req, res) => {
  try {
    res.json(await offerStats());
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Offer stats failed") });
  }
});
app.get("/api/offers/settings", requireStaff, async (_req, res) => {
  try {
    res.json(await getPromoSettings());
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Offer settings failed") });
  }
});
app.put("/api/offers/settings", requireStaff, async (req, res) => {
  try {
    res.json({ ok: true, settings: await savePromoSettings(req.body || {}) });
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Could not save offer settings") });
  }
});
app.get("/api/offers/suggest", requireStaff, async (_req, res) => {
  try {
    let growth = {};
    try { growth = await buildGrowthDashboard(); } catch { /* optional */ }
    const items = await query("SELECT * FROM items WHERE business_id = ?", [bid()]).catch(() => []);
    res.json({ ok: true, ideas: await suggestOffers(growth, items) });
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Offer suggestions failed") });
  }
});
app.post("/api/offers", requireStaff, async (req, res) => {
  try {
    const offer = await createOffer(req.body || {});
    res.json({ ok: true, offer });
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Could not create offer") });
  }
});
app.get("/api/offers/:id", requireStaff, async (req, res) => {
  try {
    res.json(await getOffer(req.params.id));
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Offer not found") });
  }
});
app.put("/api/offers/:id", requireStaff, async (req, res) => {
  try {
    res.json({ ok: true, offer: await updateOffer(req.params.id, req.body || {}) });
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Could not update offer") });
  }
});
app.post("/api/offers/:id/status", requireStaff, async (req, res) => {
  try {
    res.json({ ok: true, offer: await setOfferStatus(req.params.id, String(req.body?.status || "paused")) });
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Could not update offer status") });
  }
});
app.delete("/api/offers/:id", requireStaff, async (req, res) => {
  try {
    res.json(await deleteOffer(req.params.id));
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Could not delete offer") });
  }
});
app.post("/api/offers/:id/duplicate", requireStaff, async (req, res) => {
  try {
    res.json({ ok: true, offer: await duplicateOffer(req.params.id) });
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Could not duplicate offer") });
  }
});

app.post("/api/jarvis-google/session", requireStaff, async (req, res) => {
  try {
    const [biz] = await query("SELECT name FROM businesses WHERE id=? LIMIT 1", [bid()]);
    res.json(await mintJarvisGoogleSession({
      apiKey: process.env.GEMINI_API_KEY || "",
      shopName: biz?.name || "",
    }));
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Jarvis Google failed") });
  }
});

app.post("/api/jarvis/session", requireStaff, async (req, res) => {
  try {
    const [biz] = await query("SELECT name FROM businesses WHERE id=? LIMIT 1", [bid()]);
    res.json(await mintJarvisSession({
      apiKey: process.env.XAI_API_KEY || "",
      shopName: biz?.name || "",
    }));
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || "Jarvis failed") });
  }
});

app.get("/api/growth", requireStaff, requirePerm("reports"), async (req, res) => {
  try {
    res.json(await buildGrowthDashboard());
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Growth failed") });
  }
});

app.post("/api/growth/ask", requireStaff, requirePerm("reports"), async (req, res) => {
  try {
    const data = await buildGrowthDashboard();
    const question = String(req.body?.question || "");
    const locale = normalizeLocale(req.body?.locale) || "";
    res.json({
      ok: true,
      answer: answerGrowthQuestion(question, data),
      engine: "advanced",
      brief: data.brief || null,
      question,
      locale,
      todaySales: data.kpis?.todaySales,
      salesGrowth: data.compare?.weekVsLast,
      topCategory: data.kpis?.topCategory || data.categories?.[0]?.name || "",
    });
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Ask failed") });
  }
});

app.get("/api/growth/excel", requireStaff, requirePerm("reports"), async (req, res) => {
  try {
    const data = await buildGrowthDashboard();
    const xml = workbookXml(growthToSheets(data));
    res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="ai-growth-${data.range?.today || "today"}.xls"`);
    res.send(xml);
  } catch (err) {
    res.status(500).json({ error: String(err.message || "Growth Excel failed") });
  }
});

app.get("/api/reports/excel", requireStaff, requirePerm("reports"), async (req, res) => {
  const fy = fyRangeForToday();
  const from = String(req.query.from || fy.from);
  const to = String(req.query.to || fy.to);
  const sheet = req.query.sheet ? String(req.query.sheet) : "";
  try {
    const data = await buildReports(from, to);
    const [biz] = await query("SELECT category, business_type, name FROM businesses WHERE id=?", [bid()]);
    let sheets = reportsToSheets(data, biz);
    if (sheet) {
      sheets = sheets.filter((s) => s.name === sheet);
      if (!sheets.length) {
        res.status(400).json({ error: "Unknown report type" });
        return;
      }
    }
    const xml = workbookXml(sheets);
    const slug = sheet ? sheet.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-") : "all";
    res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="reports-${slug}-${from}-to-${to}.xls"`,
    );
    res.send(xml);
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.post("/api/items/:id/receive", requireStaff, requirePerm("stock"), async (req, res) => {
  const qty = Number(req.body?.quantity_gm);
  if (!Number.isFinite(qty) || qty <= 0) {
    res.status(400).json({ error: "quantity_gm must be positive" });
    return;
  }
  try {
    await query("UPDATE items SET stock_gm = stock_gm + ? WHERE id = ? AND business_id = ?", [
      qty,
      req.params.id,
      bid(),
    ]);
    const [item] = await query("SELECT * FROM items WHERE id = ? AND business_id = ?", [
      req.params.id,
      bid(),
    ]);
    res.json({ ok: true, item });
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.post("/api/settings", requireStaff, requirePerm("settings"), async (req, res) => {
  const body = req.body || {};
  const { name, address, phone, email, gstin, city, state, pincode, timezone } = body;
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: "Shop name is required" });
    return;
  }
  const tz = normalizeTimezone(timezone);
  const tzOffset = tzOffsetFor(tz);
  const shopLocale = Object.prototype.hasOwnProperty.call(body, "locale") ? normalizeLocale(body.locale) || "en" : null;
  const invoiceLanguage = Object.prototype.hasOwnProperty.call(body, "invoice_language")
    ? normalizeInvoiceLanguage(body.invoice_language)
    : null;
  const whatsappLanguage = Object.prototype.hasOwnProperty.call(body, "whatsapp_language")
    ? normalizeWhatsappLanguage(body.whatsapp_language)
    : null;
  const emailLanguage = Object.prototype.hasOwnProperty.call(body, "email_language")
    ? normalizeLocale(body.email_language) || "en"
    : null;
  const aiLanguage = Object.prototype.hasOwnProperty.call(body, "ai_language")
    ? normalizeLocale(body.ai_language) || "en"
    : null;
  let logoSql = "";
  let langSql = "";
  const params = [
    String(name).trim(),
    address || null,
    phone || null,
    email || null,
    gstin || null,
    city || null,
    state || null,
    pincode || null,
    tz,
    tzOffset,
  ];
  if (Object.prototype.hasOwnProperty.call(body, "logo_url")) {
    const logo = body.logo_url ? String(body.logo_url) : "";
    if (logo && !logo.startsWith("data:image/")) {
      res.status(400).json({ error: "Logo must be an uploaded image" });
      return;
    }
    if (logo && logo.length > 6_000_000) {
      res.status(400).json({ error: "Logo is too large" });
      return;
    }
    logoSql = ", logo_url = ?";
    params.push(logo || null);
  }
  let paymentQrUrl;
  let paymentUpi;
  if (Object.prototype.hasOwnProperty.call(body, "payment_qr_url")) {
    const payQr = body.payment_qr_url ? String(body.payment_qr_url) : "";
    if (payQr && !payQr.startsWith("data:image/")) {
      res.status(400).json({ error: "Payment QR must be an uploaded image" });
      return;
    }
    if (payQr && payQr.length > 6_000_000) {
      res.status(400).json({ error: "Payment QR is too large" });
      return;
    }
    paymentQrUrl = payQr || null;
    langSql += ", payment_qr_url = ?";
    params.push(paymentQrUrl);
  }
  if (Object.prototype.hasOwnProperty.call(body, "payment_upi")) {
    paymentUpi = clipInvoiceText(body.payment_upi, 160);
    langSql += ", payment_upi = ?";
    params.push(paymentUpi);
  }
  if (Object.prototype.hasOwnProperty.call(body, "drug_licence_no")) {
    langSql += ", drug_licence_no = ?";
    params.push(clipInvoiceText(body.drug_licence_no, 80) || null);
  }
  if (Object.prototype.hasOwnProperty.call(body, "fssai_licence_no")) {
    langSql += ", fssai_licence_no = ?";
    params.push(clipInvoiceText(body.fssai_licence_no, 32) || null);
  }
  if (Object.prototype.hasOwnProperty.call(body, "ndps_licence_no")) {
    langSql += ", ndps_licence_no = ?";
    params.push(clipInvoiceText(body.ndps_licence_no, 80) || null);
  }
  if (Object.prototype.hasOwnProperty.call(body, "table_shifting_enabled")) {
    langSql += ", table_shifting_enabled = ?";
    params.push(Number(body.table_shifting_enabled) === 1 ? 1 : 0);
  }
  if (Object.prototype.hasOwnProperty.call(body, "purchase_barcode_enabled")) {
    langSql += ", purchase_barcode_enabled = ?";
    params.push(Number(body.purchase_barcode_enabled) === 1 ? 1 : 0);
  }
  if (Object.prototype.hasOwnProperty.call(body, "recurring_invoices_enabled")) {
    langSql += ", recurring_invoices_enabled = ?";
    params.push(Number(body.recurring_invoices_enabled) === 1 ? 1 : 0);
  }
  if (Object.prototype.hasOwnProperty.call(body, "quotations_enabled")) {
    langSql += ", quotations_enabled = ?";
    params.push(Number(body.quotations_enabled) === 1 ? 1 : 0);
  }
  if (Object.prototype.hasOwnProperty.call(body, "crm_enabled")) {
    langSql += ", crm_enabled = ?";
    params.push(Number(body.crm_enabled) === 1 ? 1 : 0);
  }
  if (Object.prototype.hasOwnProperty.call(body, "quotation_valid_days")) {
    const days = Math.max(1, Math.min(365, Number(body.quotation_valid_days) || 15));
    langSql += ", quotation_valid_days = ?";
    params.push(days);
  }
  if (Object.prototype.hasOwnProperty.call(body, "quotation_terms")) {
    langSql += ", quotation_terms = ?";
    params.push(clipInvoiceText(body.quotation_terms, 4000) || null);
  }
  for (const [key, label] of [
    ["invoice_signature_url", "Signature"],
    ["invoice_stamp_url", "Stamp"],
  ]) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    const mark = invoiceMarkUrl(body[key], label);
    if (mark instanceof Error) {
      res.status(mark.status || 400).json({ error: mark.message });
      return;
    }
    langSql += `, ${key} = ?`;
    params.push(mark);
  }
  for (const col of ["invoice_signature_enabled", "invoice_stamp_enabled"]) {
    if (Object.prototype.hasOwnProperty.call(body, col)) {
      langSql += `, ${col} = ?`;
      params.push(Number(body[col]) === 1 ? 1 : 0);
    }
  }
  for (const col of ["scale_enabled", "camera_scanner_enabled", "receipt_printer_enabled", "cash_drawer_enabled"]) {
    if (Object.prototype.hasOwnProperty.call(body, col)) {
      langSql += `, ${col} = ?`;
      params.push(Number(body[col]) === 1 ? 1 : 0);
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, "quick_add_enabled")) {
    langSql += ", quick_add_enabled = ?";
    params.push(Number(body.quick_add_enabled) === 0 || Number(body.quick_add_enabled) === 2 ? 0 : 1);
  }
  if (Object.prototype.hasOwnProperty.call(body, "fast_mode_enabled")) {
    langSql += ", fast_mode_enabled = ?";
    params.push(Number(body.fast_mode_enabled) === 0 || Number(body.fast_mode_enabled) === 2 ? 0 : 1);
  }
  if (Object.prototype.hasOwnProperty.call(body, "low_stock_threshold")) {
    const n = Number(body.low_stock_threshold);
    const threshold = Number.isFinite(n) ? Math.max(1, Math.min(9999, Math.round(n))) : 5;
    langSql += ", low_stock_threshold = ?";
    params.push(threshold);
  }
  if (shopLocale != null) {
    langSql += ", locale = ?";
    params.push(shopLocale);
  }
  if (invoiceLanguage != null) {
    langSql += ", invoice_language = ?";
    params.push(invoiceLanguage);
  }
  if (whatsappLanguage != null) {
    langSql += ", whatsapp_language = ?";
    params.push(whatsappLanguage);
  }
  if (emailLanguage != null) {
    langSql += ", email_language = ?";
    params.push(emailLanguage);
  }
  if (aiLanguage != null) {
    langSql += ", ai_language = ?";
    params.push(aiLanguage);
  }
  let invoiceFooter = null;
  let invoiceTerms = null;
  if (Object.prototype.hasOwnProperty.call(body, "invoice_footer")) {
    invoiceFooter = clipInvoiceText(body.invoice_footer);
    langSql += ", invoice_footer = ?";
    params.push(invoiceFooter);
  }
  if (Object.prototype.hasOwnProperty.call(body, "invoice_terms")) {
    invoiceTerms = clipInvoiceText(body.invoice_terms);
    langSql += ", invoice_terms = ?";
    params.push(invoiceTerms);
  }
  params.push(bid());
  try {
    await query(
      `UPDATE company_settings
       SET name = ?, address = ?, phone = ?, email = ?, gstin = ?, city = ?, state = ?, pincode = ?, timezone = ?, tz_offset = ?${logoSql}${langSql}
       WHERE business_id = ?`,
      params,
    );
    await query(
      `UPDATE businesses SET name = ?, address = COALESCE(?, address), mobile = COALESCE(?, mobile),
         email = COALESCE(?, email), gstin = COALESCE(?, gstin),
         city = COALESCE(?, city), state = COALESCE(?, state), pin_code = COALESCE(?, pin_code)
       WHERE id = ?`,
      [
        String(name).trim(),
        address || null,
        phone || null,
        email || null,
        gstin || null,
        city || null,
        state || null,
        pincode || null,
        bid(),
      ],
    );
    if (invoiceFooter != null || invoiceTerms != null || paymentQrUrl !== undefined || paymentUpi !== undefined) {
      const bizSets = [];
      const bizParams = [];
      if (invoiceFooter != null) {
        bizSets.push("invoice_footer = ?");
        bizParams.push(invoiceFooter);
      }
      if (invoiceTerms != null) {
        bizSets.push("invoice_terms = ?");
        bizParams.push(invoiceTerms);
      }
      if (paymentQrUrl !== undefined) {
        bizSets.push("payment_qr_url = ?");
        bizParams.push(paymentQrUrl);
      }
      if (paymentUpi !== undefined) {
        bizSets.push("payment_upi = ?");
        bizParams.push(paymentUpi);
      }
      bizParams.push(bid());
      await query(`UPDATE businesses SET ${bizSets.join(", ")} WHERE id = ?`, bizParams);
    }
    const [company] = await query("SELECT * FROM company_settings WHERE business_id = ?", [bid()]);
    const [bizInvoice] = await query(
      "SELECT invoice_footer, invoice_terms, payment_qr_url, payment_upi FROM businesses WHERE id = ?",
      [bid()],
    );
    await audit("Settings Changed", { module: "settings" }, req);
    res.json({ ok: true, company: attachInvoiceText(company, bizInvoice) });
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

registerCrud(app);
registerAccounts(app);
registerDueReminders(app);
registerRecurring(app);
registerQuotations(app);
registerCrm(app);
registerSupportTickets(app);
registerMailbox(app);
registerAutomationSettings(app);

app.post("/api/checkout", requireStaff, requirePerm("counter"), async (req, res) => {
  const { customerId, paymentMethod, lines, packId, packCount, discount, discountType, discountValue, loyaltyPoints, offerIds } = req.body || {};
  let qrOrderId = String(req.body?.qrOrderId || req.body?.qr_order_id || "").trim();
  if (!Array.isArray(lines) || lines.length === 0) {
    res.status(400).json({ error: "Cart is empty" });
    return;
  }
  const method = globalThis.POSPay?.normalize?.(paymentMethod || "cash") || String(paymentMethod || "cash").toLowerCase();
  if (globalThis.POSPay?.isSaleMode ? !globalThis.POSPay.isSaleMode(method) : !["cash", "upi", "card", "credit"].includes(method)) {
    res.status(400).json({ error: "Invalid payment method" });
    return;
  }
  try {
    const businessId = bid();
    try {
      await ensureInventoryUnits(businessId);
    } catch {
      /* unit master optional */
    }
    if (qrOrderId) {
      await ensureQrOrderSchema();
      try {
        const [qrs] = await query("SELECT sales_order_id, status FROM qr_orders WHERE id = ? AND business_id = ? LIMIT 1", [
          qrOrderId,
          businessId,
        ]);
        const st = String(qrs[0]?.status || "").toLowerCase();
        if (qrs[0]?.sales_order_id || ["cancelled", "rejected"].includes(st)) qrOrderId = "";
      } catch {
        /* optional */
      }
    }
    await ensureIdempotencyTable();
    const idemKey = clipIdempotencyKey(req.body?.idempotencyKey || req.body?.idempotency_key);
    if (idemKey) {
      const prior = await findIdempotent(query, businessId, idemKey);
      if (prior?.ref_id) {
        const existing = await query("SELECT * FROM sales_orders WHERE id = ? AND business_id = ? LIMIT 1", [prior.ref_id, businessId]);
        if (existing[0]) {
          const lines = await query("SELECT * FROM sales_order_lines WHERE order_id = ?", [prior.ref_id]);
          res.json({ ok: true, order: { ...existing[0], lines }, replay: true });
          return;
        }
        const cached = parseIdempotentPayload(prior);
        if (cached) {
          res.json({ ok: true, order: cached, replay: true });
          return;
        }
      }
    }
    const result = await withTransaction(async (conn) => {
      const [customers] = await conn.query(
        "SELECT * FROM customers WHERE id = ? AND business_id = ?",
        [customerId, businessId],
      );
      const customer = customers[0];
      if (!customer) throw new Error("Customer not found");

      const built = [];
      for (const line of lines) {
        const [items] = await conn.query(
          "SELECT * FROM items WHERE id = ? AND business_id = ?",
          [line.itemId, businessId],
        );
        const item = items[0];
        if (!item) throw new Error("Unknown item");
        const printQty = billedPrintQty(item, line);
        const qty = Number(printQty ?? line.quantity_gm);
        if (!Number.isFinite(qty) || qty <= 0) throw new Error("Invalid quantity");
        built.push(computeSaleLine(item, customer, { ...line, quantity_gm: qty }));
      }
      if (!req.body?.offlineSync) await assertApparelSaleStock(conn, businessId, built);

      const D = globalThis.POSDiscount;
      const billInput = {
        discountType: discountType || (Number(discount) ? "amt" : "amt"),
        discountValue: discountValue ?? discount ?? 0,
      };
      const preview = D.computeBill(built, billInput);
      let loyaltyDiscount = 0;
      let loyaltyEarn = 0;
      let loyaltyRedeem = 0;
      const totalGm = built.reduce((s, l) => s + l.qty, 0);

      const [[seq]] = await conn.query(
        "SELECT next_value FROM number_sequences WHERE name = 'order' AND business_id = ? FOR UPDATE",
        [businessId],
      );
      const next = seq ? Number(seq.next_value) : 10001;
      if (seq) {
        await conn.query(
          "UPDATE number_sequences SET next_value = ? WHERE name = 'order' AND business_id = ?",
          [next + 1, businessId],
        );
      } else {
        await conn.query(
          "INSERT INTO number_sequences (name, next_value, business_id) VALUES ('order', ?, ?)",
          [next + 1, businessId],
        );
      }
      const orderNumber = `SO-${next}`;
      const orderId = crypto.randomUUID();
      const payStatus = method === "credit" ? "unpaid" : "paid";
      const billCustomerName =
        clipInvoiceText(req.body?.customer_name ?? req.body?.customerName ?? "", 180) ||
        customer.business_name ||
        customer.name;

      let packName = null;
      if (packId) {
        const [packs] = await conn.query(
          "SELECT * FROM packs WHERE id = ? AND business_id = ?",
          [packId, businessId],
        );
        packName = packs[0]?.name || null;
      }

      const extraCharges = round2(Math.max(0, Number(req.body?.extraCharges ?? req.body?.extra_charges) || 0));
      try {
        const loyalty = await applyLoyaltyOnSale(conn, {
          businessId,
          customer,
          orderId,
          total: preview.taxable,
          taxableCap: preview.taxable,
          wantRedeem: loyaltyPoints,
          userId: authUser()?.id,
          earnBase: (redeemRs) => round2(D.computeBill(built, { ...billInput, loyaltyDiscount: redeemRs }).total + extraCharges),
        });
        loyaltyDiscount = loyalty.rupees;
        loyaltyEarn = loyalty.earned;
        loyaltyRedeem = loyalty.points;
      } catch {
        /* loyalty optional */
      }
      const bill = D.computeBill(built, { ...billInput, loyaltyDiscount });
      const subtotal = bill.subtotal;
      const gst = bill.gst;
      const billDiscount = bill.billDiscount;
      const total = round2(bill.total + extraCharges);
      await conn.query(
        `INSERT INTO sales_orders (
           id, order_number, customer_id, customer_name, customer_type,
           pack_id, pack_name, pack_count, status, total_quantity_gm,
           subtotal, discount, gst, total, payment_method, payment_status, business_id,
           branch_id, cashier_id
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          orderId,
          orderNumber,
          customer.id,
          billCustomerName,
          customer.type,
          packId || null,
          packName,
          packCount || null,
          "confirmed",
          totalGm,
          subtotal,
          billDiscount,
          gst,
          total,
          method,
          payStatus,
          businessId,
          branchId(),
          authUser()?.id || null,
        ],
      );
      try {
        await conn.query(
          `UPDATE sales_orders SET discount_type=?, discount_value=? WHERE id=? AND business_id=?`,
          [bill.discountType, bill.discountValue, orderId, businessId],
        );
      } catch {
        /* optional columns */
      }
      if (extraCharges > 0) {
        try {
          await conn.query("UPDATE sales_orders SET extra_charges=? WHERE id=? AND business_id=?", [
            extraCharges,
            orderId,
            businessId,
          ]);
        } catch {
          /* optional */
        }
      }
      const tableNo = String(req.body?.table_no || req.body?.tableNo || "").trim().slice(0, 64);
      if (tableNo) {
        try {
          await conn.query("UPDATE sales_orders SET table_no = ? WHERE id = ? AND business_id = ?", [
            tableNo,
            orderId,
            businessId,
          ]);
        } catch {
          /* optional column */
        }
      }

      const doctorRx = clipInvoiceText(req.body?.doctor_rx ?? req.body?.doctorRx ?? "", 180) || null;
      const customerAddress = clipInvoiceText(req.body?.customer_address ?? req.body?.customerAddress ?? "", 500) || null;
      const customerMobile = String(req.body?.customer_mobile ?? req.body?.customerMobile ?? "")
        .replace(/\D/g, "")
        .slice(0, 15);
      try {
        await conn.query(
          "UPDATE sales_orders SET doctor_rx=?, customer_address=?, customer_mobile=? WHERE id=? AND business_id=?",
          [doctorRx, customerAddress, customerMobile || null, orderId, businessId],
        );
      } catch {
        /* optional pharmacy bill columns */
      }
      const walkIn = customer.code === "CUS-001" || /^walk-?in$/i.test(String(customer.name || "").trim());
      if ((customerAddress || doctorRx) && !walkIn) {
        try {
          await conn.query("UPDATE customers SET address=COALESCE(?, address), doctor_rx=COALESCE(?, doctor_rx) WHERE id=? AND business_id=?", [
            customerAddress,
            doctorRx,
            customer.id,
            businessId,
          ]);
        } catch {
          try {
            if (customerAddress) {
              await conn.query("UPDATE customers SET address=? WHERE id=? AND business_id=?", [
                customerAddress,
                customer.id,
                businessId,
              ]);
            }
          } catch {
            /* optional */
          }
        }
      }

      for (const line of built) {
        const lineId = crypto.randomUUID();
        try {
          await conn.query(
            `INSERT INTO sales_order_lines (
               id, order_id, item_id, item_name, quantity_gm, rate_per_kg,
               discount, amount, gst_rate, cancelled, business_id,
               mrp, discount_type, discount_value, barcode, batch_id, cost, profit
             ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [
              lineId, orderId, line.item.id, itemBillName(line.item), line.qty, line.rate,
              line.discount, line.amount, line.gstRate, 0, businessId,
              line.mrp, line.discountType, line.discountValue, line.barcode || null, null, line.cost, line.profit,
            ],
          );
        } catch {
          await conn.query(
            `INSERT INTO sales_order_lines (
               id, order_id, item_id, item_name, quantity_gm, rate_per_kg,
               discount, amount, gst_rate, cancelled, business_id
             ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
            [lineId, orderId, line.item.id, itemBillName(line.item), line.qty, line.rate, line.discount, line.amount, line.gstRate, 0, businessId],
          );
        }
        const alloc = await applySaleStock(conn, {
          businessId,
          branchId: branchId(),
          userId: authUser()?.id,
          item: line.item,
          qty: line.qty,
          barcode: line.barcode,
          batchId: line.batchId,
          orderId,
          orderNumber,
          costRate: line.item.purchase_rate,
        });
        if (alloc?.batch?.id) {
          try {
            await conn.query("UPDATE sales_order_lines SET batch_id=?, barcode=COALESCE(NULLIF(barcode,''), ?) WHERE id=?", [alloc.batch.id, alloc.batch.barcode, lineId]);
          } catch {
            /* optional */
          }
        }
        const snap = pharmacyLineSnapshot(line.item, alloc?.batch);
        try {
          await conn.query(
            "UPDATE sales_order_lines SET batch_no=?, expiry_date=?, pack_label=? WHERE id=?",
            [snap.batch_no, snap.expiry_date, snap.pack_label, lineId],
          );
        } catch {
          /* optional pharmacy line columns */
        }
        await persistSaleLineNote(conn, lineId, line.notes);
        await persistPrintSaleLine(conn, lineId, line, businessId);
        await stampSaleLineVariant(conn, lineId, line.item);
      }

      try {
        await conn.query(
          `UPDATE sales_orders SET loyalty_points_redeemed=?, loyalty_points_earned=?, loyalty_discount=? WHERE id=?`,
          [loyaltyRedeem, loyaltyEarn, loyaltyDiscount, orderId],
        );
      } catch {
        /* loyalty columns optional */
      }

      try {
        await recordOfferRedemptions({
          offerIds,
          orderId,
          customerId: customer.id,
          discount: billDiscount,
          total,
        }, businessId);
      } catch {
        /* offers optional */
      }

      const [orders] = await conn.query(
        "SELECT * FROM sales_orders WHERE id = ? AND business_id = ?",
        [orderId, businessId],
      );
      const [orderLines] = await conn.query("SELECT * FROM sales_order_lines WHERE order_id = ?", [
        orderId,
      ]);
      const orderRow = orders[0] || {
        id: orderId,
        order_number: orderNumber,
        customer_id: customer.id,
        customer_name: customer.business_name || customer.name,
        customer_type: customer.type,
        pack_id: packId || null,
        pack_name: packName,
        pack_count: packCount || null,
        status: "confirmed",
        total_quantity_gm: totalGm,
        subtotal,
        discount: billDiscount,
        gst,
        total,
        payment_method: method,
        payment_status: payStatus,
        business_id: businessId,
        branch_id: branchId(),
        cashier_id: authUser()?.id || null,
        created_at: new Date().toISOString(),
        lines: orderLines,
      };
      if (!orders[0]) orderRow.lines = orderLines;
      else orderRow.lines = orderLines;
      if (qrOrderId) await linkQrOrderSale(conn, { businessId, qrOrderId, saleId: orderId });
      const dueSnap = await settleCustomerInvoice(conn, {
        customer,
        total,
        orderId: orderRow.id,
        orderNumber: orderRow.order_number,
        method,
        amountPaid: req.body?.amountPaid ?? req.body?.amount_paid,
        paymentReference: req.body?.paymentReference ?? req.body?.payment_reference,
        paymentDate: req.body?.paymentDate ?? req.body?.payment_date,
        payments: Array.isArray(req.body?.payments) ? req.body.payments : null,
      });
      orderRow.previous_due = dueSnap.previousDue;
      orderRow.amount_paid = dueSnap.amountPaid;
      orderRow.current_due = dueSnap.currentDue;
      orderRow.payment_status = dueSnap.paymentStatus;
      orderRow.payment_reference = dueSnap.paymentReference;
      orderRow.payment_date = dueSnap.paymentDate;
      orderRow.receipt = dueSnap.receipt;
      orderRow.customer_outstanding = walkIn ? 0 : customer.outstanding;
      orderRow.payments = dueSnap.receipt
        ? [
            {
              entry_no: dueSnap.receipt.entryNo || dueSnap.receipt.entry_no,
              entry_type: "receipt",
              amount: dueSnap.amountPaid,
              payment_method: method,
              reference_id: orderRow.id,
              invoice_no: orderRow.order_number,
              notes: orderRow.order_number,
              payment_date: dueSnap.paymentDate,
            },
          ]
        : [];
      await postSaleJournal(conn, orderRow);
      orderRow.customer_email = orderRow.customer_email || customer.email || "";
      if (idemKey) await saveIdempotent(conn, businessId, idemKey, "checkout", orderId, orderRow);
      return orderRow;
    });
    await audit("Sale Created", {
      module: "sales",
      target_id: result.id,
      target_name: result.order_number,
      total: result.total,
      payment_method: result.payment_method,
      customer_name: result.customer_name,
    }, req);
    const soldIds = (result.lines || []).map((line) => line.item_id).filter(Boolean);
    void sendLowStockAlerts(businessId, soldIds).catch((err) => console.error("low stock alert failed:", err.message));
    scheduleShopAlerts(businessId);
    void deliverInvoiceCopy({ businessId, order: result, source: "auto" }).catch((err) =>
      console.error("invoice email failed:", String(err?.message || err).slice(0, 180)),
    );
    void deliverInvoiceWhatsApp({ businessId, order: result }).catch((err) =>
      console.error("invoice whatsapp failed:", String(err?.message || err).slice(0, 180)),
    );
    res.json({ ok: true, order: result });
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

app.get("/", (_req, res) => {
  res.sendFile(path.join(publicDir, "home.html"));
});

app.get(["/invoice", "/invoice/"], (req, res) => {
  const id = String(req.query.id || "");
  res.redirect(id ? `/invoice.html?id=${encodeURIComponent(id)}` : "/invoice.html");
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: `Unknown API ${req.method} ${req.originalUrl}` });
});

app.use((req, res, next) => {
  if (isApiUrl(req.originalUrl || req.url, req.headers["x-pos-path"])) {
    res.status(404).json({ error: `Unknown API ${req.method} ${req.originalUrl}` });
    return;
  }
  next();
});

app.get("/manifest.webmanifest", (req, res) => {
  res.type("application/manifest+json");
  res.sendFile(path.join(publicDir, "manifest.webmanifest"));
});
app.get("/sw.js", (_req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  res.type("application/javascript");
  res.sendFile(path.join(publicDir, "sw.js"));
});

app.use(express.static(publicDir));

const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || "0.0.0.0";

function writeBridge(info) {
  const json = JSON.stringify(info);
  const text = String(info.port);
  for (const dir of new Set([root, process.cwd()])) {
    try {
      fs.writeFileSync(path.join(dir, "pos-bridge.json"), json, "utf8");
    } catch (err) {
      console.error("Could not write pos-bridge.json", err);
    }
    try {
      fs.writeFileSync(path.join(dir, "pos-port.txt"), text, "utf8");
    } catch {
      /* ignore */
    }
  }
}

function listenTcp(bindHost, bindPort) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    const onErr = (err) => {
      server.close();
      reject(err);
    };
    server.once("error", onErr);
    server.listen(bindPort, bindHost, () => {
      server.off("error", onErr);
      resolve(server);
    });
  });
}

async function startHttp() {
  const passenger = globalThis.PhusionPassenger;
  if (passenger) {
    passenger.configure({ autoInstall: false });
    app.listen("passenger");
    console.log("Multi-tenant POS listening via Passenger");
    const candidates = [...new Set([Number(process.env.POS_BRIDGE_PORT) || 0, port, 5173, 38473].filter((p) => p > 0)), 0];
    for (const p of candidates) {
      try {
        const server = await listenTcp("127.0.0.1", p);
        const addr = server.address();
        const bound = typeof addr === "object" && addr ? addr.port : p;
        writeBridge({ host: "127.0.0.1", port: bound });
        console.log(`POS PHP bridge on 127.0.0.1:${bound}`);
        return;
      } catch (err) {
        if (err.code !== "EADDRINUSE") console.error(err);
      }
    }
    if (port) writeBridge({ host: "127.0.0.1", port });
    console.error("POS PHP bridge could not bind a local TCP port");
    return;
  }
  await listenTcp(host, port);
  writeBridge({ host: "127.0.0.1", port });
  console.log(`Multi-tenant POS listening on ${host}:${port}`);
}

startHttp()
  .then(() => {
    startAlertScheduler();
    startRecurringScheduler();
  })
  .catch((err) => {
    console.error("HTTP listen failed", err);
    process.exit(1);
  });
ensureSchema()
  .then(() => seedPlatform())
    .then(() => ensureSalonSchema())
    .then(() => ensurePrintSchema())
    .then(() => ensureGymSchema())
    .then(() => ensureBarSchema())
    .then(() => ensureResortSchema())
    .then(() => ensureBrandSchema())
    .then(() => ensureCustomerDedupeSchema())
    .then(() => ensureLoginPageSchema())
    .then(() => ensureOnlineStoreSchema())
    .then(() => ensureEcommerceSchema())
    .then(() => ensureRecurringSchema())
    .then(() => ensureQuotationSchema())
    .then(() => ensureCrmSchema())
    .then(() => ensureMailboxSchema())
    .then(() => {
      setTimeout(() => {
        recomputeAllBusinessesOutstanding().catch((err) =>
          console.error("outstanding rebuild:", err.message),
        );
      }, 20000);
    })
  .catch((err) => {
    console.error("Schema/seed error (API is still up; check DB env vars)", err);
  });
