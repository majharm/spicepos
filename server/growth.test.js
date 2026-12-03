import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { analyzeGrowth, answerGrowthQuestion, growthOrderWindowQuery, pctChange, ymdAdd, growthScore } from "./growth.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const snap = {
  today: { bills: 12, takings: 18000, profit: 3200, discount: 200 },
  yesterday: { bills: 10, takings: 15000, profit: 2800 },
  thisWeek: { bills: 60, takings: 90000, profit: 16000 },
  lastWeek: { bills: 52, takings: 79000, profit: 14000 },
  thisMonth: { bills: 210, takings: 320000, profit: 54000, expenses: 18000, discount: 6000 },
  lastMonth: { bills: 190, takings: 280000, profit: 50000, customers: 40 },
  thisYear: { takings: 1200000 },
  lastYear: { takings: 980000 },
  stockValue: 240000,
  outstanding: 18500,
  damageLoss: 900,
  overdueInvoices: 2,
  newCustomers: 8,
  returningCustomers: 22,
  daywise: [
    { label: "2026-08-20", takings: 9000, bills: 8 },
    { label: "2026-09-01", takings: 11000, bills: 10 },
    { label: "2026-09-04", takings: 18000, bills: 12 },
  ],
  hourwise: [
    { label: "10:00", takings: 2000 },
    { label: "18:00", takings: 7000 },
  ],
  weekday: [
    { label: "Monday", takings: 12000 },
    { label: "Saturday", takings: 22000 },
  ],
  products: [
    { itemId: "tea-1", name: "Tea 250g", amount: 42500, profit: 9800, margin: 23, qtyDay: 18, stock: 42, daysLeft: 2, growth: 31, reorder: 20 },
    { itemId: "bisc-1", name: "Biscuits", amount: 18000, profit: 2200, margin: 6, qtyDay: 8, stock: 80, daysLeft: 10, growth: 12, reorder: 10 },
    { name: "Rice 5kg", amount: 36000, profit: 4100, margin: 11, qtyDay: 6, stock: 12, daysLeft: 2, growth: 8, reorder: 15 },
    { name: "Old mix", amount: 0, profit: 0, margin: 0, qtyDay: 0, stock: 40, daysLeft: 99, growth: -40, reorder: 5 },
  ],
  stock: [
    { name: "Rice 5kg", stock: 12, reorder: 15, daysLeft: 2, qtyDay: 6 },
    { name: "Tea 250g", stock: 42, reorder: 20, daysLeft: 2, qtyDay: 18 },
    { name: "Salt", stock: 0, reorder: 10, daysLeft: 0, qtyDay: 2 },
  ],
  customers: [
    { name: "Ravi", bills: 14, takings: 42000, daysSince: 3, segment: "VIP" },
    { name: "Neha", bills: 2, takings: 2400, daysSince: 52, segment: "Inactive" },
  ],
  categories: [{ name: "Grocery", amount: 90000 }],
  branches: [
    { name: "Pune", takings: 200000 },
    { name: "Branch 2", takings: 120000 },
  ],
};

test("growth percent and dates", () => {
  assert.equal(pctChange(114, 100), 14);
  assert.equal(ymdAdd("2026-09-05", -1), "2026-09-04");
  assert.equal(growthScore({ salesGrowth: 14, profitGrowth: 8, customerGrowth: 10, retention: 40, inventoryHealth: 70, expenseControl: 80 }).score > 50, true);
});

test("AI growth analysis writes a shop summary and actions", () => {
  const out = analyzeGrowth(snap);
  assert.match(out.summary, /14%/);
  assert.match(out.summary, /Grocery|fast-moving|evening|Tea|stock/i);
  assert.equal(out.kpis.todaySales, 18000);
  assert.ok(out.score.score >= 1 && out.score.score <= 100);
  assert.ok(out.actions.some((a) => a.level === "urgent"));
  assert.ok(out.actions.some((a) => a.kind === "combo" && a.action === "Create offer"));
  assert.ok(out.inventory.reorders.some((r) => /Rice|Tea|Salt/.test(r.name)));
  assert.ok(out.recommendations.length >= 3);
  assert.ok(out.promotions.length >= 1);
  assert.match(out.discount.note, /Discount|offer|month/i);
});

test("oversold sales become an urgent growth action", () => {
  const out = analyzeGrowth({
    ...snap,
    oversell: {
      summary: { items: 1, oversoldQty: 3, amount: 150, bills: 1, negative: 1 },
      lines: [{ product_name: "Assam Tea", customer: "Cafe Nova", invoice: "S-1", sold_qty: 12, stock_before: 9, oversold_qty: 3, amount: 150, sale_date: "2026-11-02", stock_now: -3 }],
    },
  });
  assert.equal(out.kpis.oversoldItems, 1);
  assert.equal(out.kpis.oversoldAmount, 150);
  assert.equal(out.oversell.lines[0].name, "Assam Tea");
  assert.equal(out.oversell.lines[0].oversold, 3);
  assert.ok(out.actions.some((a) => a.report === "Item-Wise Overselling"));
  assert.match(out.opportunity, /oversold/i);
  assert.match(answerGrowthQuestion("Which items were oversold?", out), /Assam Tea/);
  assert.match(readFileSync(path.join(root, "js/growth.js"), "utf8"), /renderGrowthOversell/);
  assert.match(readFileSync(path.join(root, "index.html"), "utf8"), /id="growth-oversell"/);
  assert.match(readFileSync(path.join(root, "pos-growth.php"), "utf8"), /pos_ior_build_rows/);
});

test("advanced AI briefs the shop and still answers a direct question", () => {
  const out = analyzeGrowth(snap);
  assert.equal(out.engine, "advanced");
  assert.match(out.summary, /What happened/);
  assert.match(out.summary, /Overselling/);
  assert.match(out.summary, /What you should do/);
  assert.match(out.brief.happened, /14%/);
  assert.match(answerGrowthQuestion("How is the shop doing overall?", out), /What happened/);
  assert.match(answerGrowthQuestion("", out), /Overselling/);
});

test("Ask Business AI answers from the same shop snapshot", () => {
  const out = analyzeGrowth(snap);
  assert.match(answerGrowthQuestion("Which products should I reorder?", out), /Rice|Tea|Salt|stock/i);
  assert.match(answerGrowthQuestion("How can I increase my profit?", out), /margin|profit|price/i);
  assert.match(answerGrowthQuestion("Which customers should I target?", out), /customer|inactive|VIP|high-value/i);
  assert.match(answerGrowthQuestion("What is tomorrow's forecast?", out), /tomorrow|7 days|estimate/i);
});

test("growth comparison windows share one indexed sales scan", () => {
  const windows = [
    { start: "2026-10-31", end: "2026-10-31" },
    { start: "2026-01-01", end: "2026-10-31" },
  ];
  const q = growthOrderWindowQuery("shop-1", windows);
  assert.equal(q.params.length, windows.length * 8 + 3);
  assert.equal(q.params.at(-3), "shop-1");
  assert.equal(q.params.at(-2), "2026-01-01");
  assert.equal(q.params.at(-1), "2026-10-31");
  assert.match(q.sql, /created_at >= \? AND created_at < DATE_ADD\(\?, INTERVAL 1 DAY\)/);
  assert.doesNotMatch(q.sql, /DATE\(created_at\)/);
  assert.match(readFileSync(path.join(root, "js/growth.js"), "utf8"), /timeoutMs: 25000/);
  assert.match(readFileSync(path.join(root, "js/pos-api.js"), "utf8"), /took too long to answer/);
  assert.match(readFileSync(path.join(root, "pos-growth.php"), "utf8"), /function pos_growth_windows/);
  assert.doesNotMatch(readFileSync(path.join(root, "pos-growth.php"), "utf8"), /function pos_growth_period/);
});

test("growth answers from PHP without scanning every customer order", () => {
  const node = readFileSync(path.join(root, "server/growth.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-growth.php"), "utf8");
  const api = readFileSync(path.join(root, "pos-api.php"), "utf8");
  const client = readFileSync(path.join(root, "js/pos-api.js"), "utf8");
  const core = readFileSync(path.join(root, "pos-php-core.php"), "utf8");
  assert.match(node, /windows\.slice\(0,\s*6\)/);
  assert.match(node, /GROUP BY customer_id/);
  assert.match(node, /LIMIT 5/);
  assert.doesNotMatch(node, /LEFT JOIN sales_orders o ON o\.customer_id/);
  assert.match(php, /array_slice\(\$windows,\s*0,\s*6\)/);
  assert.match(php, /GROUP BY customer_id/);
  assert.match(php, /LIMIT 5/);
  assert.doesNotMatch(php, /LEFT JOIN sales_orders o ON o\.customer_id/);
  assert.match(api, /function pos_is_growth_path/);
  assert.match(api, /skipped growth fast-path/);
  assert.match(php, /function pos_shop_growth_pct/);
  assert.doesNotMatch(php, /function pos_growth_pct/);
  assert.match(readFileSync(path.join(root, "pos-master-live.php"), "utf8"), /function pos_growth_pct/);
  assert.match(client, /Growth reply was not JSON/);
  assert.match(client, /closed the request before Growth finished/);
  assert.match(core, /JSON_INVALID_UTF8_SUBSTITUTE/);
  assert.match(readFileSync(path.join(root, "js/growth.js"), "utf8"), /growthListCount/);
});

test("shop UI and PHP wire the AI Growth dashboard", () => {
  const index = readFileSync(path.join(root, "index.html"), "utf8");
  const app = readFileSync(path.join(root, "js/app.js"), "utf8");
  const growthUi = readFileSync(path.join(root, "js/growth.js"), "utf8");
  const node = readFileSync(path.join(root, "server/index.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-php-till.php"), "utf8");
  const growthPhp = readFileSync(path.join(root, "pos-growth.php"), "utf8");
  const roles = readFileSync(path.join(root, "server/roles.js"), "utf8");
  assert.match(index, /data-view="dashboard"[\s\S]{0,400}data-view="growth"/);
  assert.match(index, /id="open-growth"/);
  assert.match(index, /id="view-growth"/);
  assert.match(index, /id="growth-listen"/);
  assert.match(growthUi, /speechSynthesis/);
  assert.match(growthUi, /markGrowthSpeechPoints/);
  assert.match(growthUi, /function growthShortBrief/);
  assert.match(growthUi, /function growthPickVoice/);
  assert.match(growthUi, /function growthAutoPlay/);
  assert.match(growthUi, /hi-IN/);
  assert.match(growthUi, /en-IN/);
  assert.match(growthUi, /data-growth-point/);
  assert.match(app, /growthUnlockSpeech/);
  assert.match(app, /growthAutoPlay/);
  assert.match(readFileSync(path.join(root, "css/pos.css"), "utf8"), /\.growth-speak/);
  assert.match(index, /js\/growth\.js/);
  assert.match(app, /loadGrowthDashboard/);
  assert.match(growthUi, /Ask Business AI/);
  assert.match(growthUi, /growth-score/);
  assert.match(node, /buildGrowthDashboard/);
  assert.match(node, /\/api\/growth/);
  assert.match(php, /pos_build_growth/);
  assert.match(growthPhp, /function pos_build_growth/);
  assert.match(growthPhp, /function pos_growth_ask/);
  assert.match(roles, /growth/);
});
