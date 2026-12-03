<?php
if (!function_exists("pos_round2")) {
  function pos_round2($n) {
    return round((float) $n, 2);
  }
}

function pos_php_till_dispatch($path, $method, $body) {
  $head = explode("/", $path)[0];
  $staff = [
    "bootstrap", "dashboard", "today", "suppliers", "items", "customers", "packs",
    "orders", "purchases", "stock", "staff", "branches", "devices", "holds",
    "checkout", "settings", "dining-tables", "tables", "table-shift", "table-shifts", "kots", "reports", "growth", "jarvis", "jarvis-google", "audit", "accounts", "backup", "units", "taxes", "brands",
    "barcodes", "damage", "loyalty", "batches", "qr-orders", "prescriptions", "combos", "offers", "aggregator", "online-store", "ecommerce",
    "notifications", "automation",
  ];
  if (!in_array($head, $staff, true)) return false;
  $auth = pos_staff_session();
  if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
  pos_reject_inactive_subscription($auth, $path);
  $bid = $auth["user"]["business_id"];
  $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
  $uid = $auth["user"]["id"];
  pos_apply_business_timezone($bid);

  if ($path === "notifications/ack" && $method === "POST") {
    require_once __DIR__ . "/pos-notify.php";
    $ids = is_array($body["ids"] ?? null) ? $body["ids"] : [];
    pos_send(200, pos_notify_ack($bid, $ids, (string) ($body["push"] ?? "failed")));
  }

  if ($path === "automation/settings") {
    require_once __DIR__ . "/pos-automation.php";
    if (pos_automation_shop_dispatch($path, $method, $body, $bid)) return true;
  }

  if ($path === "backup" || $path === "backup/restore" || $path === "backup/clean") {
    pos_require_backup();
    pos_dispatch_backup($path, $method, $body, $bid, $branchId, $uid, $auth);
    return true;
  }

  if (function_exists("pos_is_advanced_path") && pos_is_advanced_path($path)) {
    pos_require_advanced();
    return (bool) pos_dispatch_advanced($path, $method, $body, $bid, $branchId, $uid, $auth);
  }
  if ($path === "taxes" || preg_match('#^taxes/#', $path)) {
    if (function_exists("pos_require_taxes")) pos_require_taxes();
    elseif (is_file(__DIR__ . "/pos-taxes.php")) require_once __DIR__ . "/pos-taxes.php";
    if (function_exists("pos_dispatch_taxes")) {
      pos_dispatch_taxes($path, $method, $body, $bid, $auth);
      return true;
    }
  }
  if ($path === "units" || preg_match('#^units/#', $path)) {
    pos_require_units();
    pos_dispatch_units($path, $method, $body, $bid, $branchId, $uid, $auth);
    return true;
  }
  if ($path === "brands" || preg_match('#^brands/#', $path)) {
    if (function_exists("pos_require_brands")) pos_require_brands();
    elseif (is_file(__DIR__ . "/pos-brands.php")) require_once __DIR__ . "/pos-brands.php";
    if (function_exists("pos_brands_dispatch") && pos_brands_dispatch($path, $method, $body, $bid)) return true;
  }

  if ($path === "checkout" && $method === "POST") {
    pos_require_checkout();
    pos_dispatch_checkout($path, $method, $body, $bid, $branchId, $uid, $auth);
    return true;
  }

  if ($path === "aggregator" || strpos($path, "aggregator/") === 0) {
    require_once __DIR__ . "/pos-aggregator.php";
    if (pos_agg_staff_dispatch($path, $method, $body, $bid, $auth)) return true;
  }

  if ($path === "online-store" || strpos($path, "online-store/") === 0) {
    require_once __DIR__ . "/pos-online-store.php";
    if (pos_online_store_staff_dispatch($path, $method, $body, $bid, $auth)) return true;
  }

  if ($path === "ecommerce" || strpos($path, "ecommerce/") === 0) {
    require_once __DIR__ . "/pos-online-store.php";
    require_once __DIR__ . "/pos-ecommerce.php";
    if (pos_ecommerce_staff_dispatch($path, $method, $body, $bid, $auth)) return true;
  }

  if ($path === "qr-orders" || strpos($path, "qr-orders/") === 0) {
    require_once __DIR__ . "/pos-qr-ordering.php";
    if (pos_qr_staff_dispatch($path, $method, $body, $bid, $branchId, $uid)) return true;
  }

  if ($path === "prescriptions" || strpos($path, "prescriptions/") === 0) {
    require_once __DIR__ . "/pos-qr-ordering.php";
    require_once __DIR__ . "/pos-prescriptions.php";
    if (pos_rx_staff_dispatch($path, $method, $body, $bid, $branchId, $uid)) return true;
  }

  if ($path === "bootstrap" && $method === "GET") {
    pos_ensure_i18n_columns();
    pos_ensure_business_columns();
    pos_ensure_accounts_schema();
    if (is_file(__DIR__ . "/pos-table-shift.php")) {
      require_once __DIR__ . "/pos-table-shift.php";
      if (function_exists("pos_ensure_table_shift_schema")) pos_ensure_table_shift_schema();
    }
    if (is_file(__DIR__ . "/pos-idempotency.php")) {
      require_once __DIR__ . "/pos-idempotency.php";
      if (function_exists("pos_ensure_idempotency_table")) pos_ensure_idempotency_table();
    }
    if (function_exists("pos_schema_stamp_mark")) pos_schema_stamp_mark();
    require_once __DIR__ . "/pos-combos.php";
    require_once __DIR__ . "/pos-offers.php";
    $co = [];
    try {
      $co = pos_q("SELECT * FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]);
    } catch (Exception $e) { /* optional */ }
    $biz = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
    $business = $biz[0] ?? null;
    $items = [];
    $customers = [];
    $packs = [];
    try {
      $items = pos_catalog_items($bid);
    } catch (Exception $e) { /* optional */ }
    try {
      $customers = pos_q("SELECT * FROM customers WHERE business_id = ? ORDER BY name", "s", [$bid]);
      if (is_file(__DIR__ . "/pos-customers-dedupe.php")) require_once __DIR__ . "/pos-customers-dedupe.php";
      if (function_exists("pos_active_customers")) $customers = pos_active_customers($customers);
      if (function_exists("pos_hydrate_customer_outstanding_rows")) {
        $customers = pos_hydrate_customer_outstanding_rows($bid, $customers);
      }
    } catch (Exception $e) { /* optional */ }
    try {
      $packs = pos_q("SELECT * FROM packs WHERE business_id = ? ORDER BY name", "s", [$bid]);
    } catch (Exception $e) {
      $packs = [];
    }
    $packItems = [];
    if ($packs) {
      $ids = array_column($packs, "id");
      $ph = implode(",", array_fill(0, count($ids), "?"));
      $types = str_repeat("s", count($ids));
      $packItems = pos_q(
        "SELECT pi.*, i.name AS spice_name, i.local_name, i.code AS item_code
         FROM pack_items pi JOIN items i ON i.id = pi.item_id
         WHERE pi.pack_id IN ($ph) ORDER BY pi.sort_order",
        $types,
        $ids
      );
    }
    $plan = null;
    if (!empty($business["plan_id"])) {
      $pr = pos_q(
        "SELECT id, code, name, fee_monthly, max_branches, max_users, max_devices FROM subscription_plans WHERE id = ? LIMIT 1",
        "s",
        [$business["plan_id"]]
      );
      $plan = $pr[0] ?? null;
    }
    $outPacks = [];
    foreach ($packs as $p) {
      $p["items"] = [];
      foreach ($packItems as $row) {
        if ($row["pack_id"] === $p["id"]) $p["items"][] = $row;
      }
      $outPacks[] = $p;
    }
    $coRow = $co[0] ?? ["name" => $business["name"] ?? "POS"];
    $coRow = pos_attach_invoice_text($coRow, $business);
    $tzMeta = pos_company_timezone($coRow);
    $coRow["timezone"] = $tzMeta["timezone"];
    $coRow["tz_offset"] = $tzMeta["tz_offset"];
    $notes = [];
    try {
      if (function_exists("pos_ensure_notification_schema")) pos_ensure_notification_schema();
      if (!function_exists("pos_shop_notice_rows") && is_file(__DIR__ . "/pos-notify.php")) require_once __DIR__ . "/pos-notify.php";
      $notes = function_exists("pos_shop_notice_rows")
        ? pos_shop_notice_rows($bid)
        : pos_q(
          "SELECT id, title, body, image_url, locale, created_at FROM notifications WHERE business_id IS NULL OR business_id = '' OR business_id = ? ORDER BY created_at DESC LIMIT 20",
          "s",
          [$bid]
        );
    } catch (Exception $e) { /* optional */ }
    $resortMenu = ["show_online_orders" => 0];
    try {
      if ($business && function_exists("pos_is_resort_shop") && pos_is_resort_shop($business)) {
        if (is_file(__DIR__ . "/pos-resort.php")) require_once __DIR__ . "/pos-resort.php";
        if (function_exists("pos_resort_menu_flags")) $resortMenu = pos_resort_menu_flags($bid);
      }
    } catch (Exception $e) { /* keep online orders hidden for a resort */ }
    pos_send(200, [
      "company" => $coRow,
      "business" => $business,
      "resortMenu" => $resortMenu,
      "plan" => $plan,
      "support" => pos_shop_support($bid),
      "notes" => $notes,
      "items" => $items,
      "customers" => $customers,
      "packs" => $outPacks,
      "combos" => (function () use ($bid) {
        try {
          return function_exists("pos_list_combos") ? pos_list_combos($bid) : [];
        } catch (Exception $e) {
          return [];
        }
      })(),
      "offers" => (function () use ($bid) {
        try {
          return function_exists("pos_list_offers") ? pos_list_offers($bid) : [];
        } catch (Exception $e) {
          return [];
        }
      })(),
      "offerSettings" => (function () use ($bid) {
        try {
          return function_exists("pos_get_promo_settings") ? pos_get_promo_settings($bid) : ["stacking" => "product_and_bill"];
        } catch (Exception $e) {
          return ["stacking" => "product_and_bill"];
        }
      })(),
      "units" => function_exists("pos_list_units") ? pos_list_units($bid) : [],
      "taxes" => function_exists("pos_list_taxes") ? pos_list_taxes($bid) : [],
      "brands" => (function () use ($bid) {
        try {
          if (is_file(__DIR__ . "/pos-brands.php")) require_once __DIR__ . "/pos-brands.php";
          return function_exists("pos_list_brands") ? pos_list_brands($bid) : [];
        } catch (Exception $e) {
          return [];
        }
      })(),
      "php" => true,
    ]);
  }

  if ($path === "dashboard" && $method === "GET") {
    if (function_exists("pos_recompute_business_outstanding")) {
      try { pos_recompute_business_outstanding($bid); } catch (Exception $e) { /* best-effort */ }
    }
    $sales = pos_q(
      "SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS takings, COALESCE(SUM(gst),0) AS gst
       FROM sales_orders WHERE business_id = ? AND " . pos_created_today() . " AND " . pos_sale_not_void(),
      "s",
      [$bid]
    );
    $purchase = pos_q(
      "SELECT COALESCE(SUM(total),0) AS total FROM purchases WHERE business_id = ? AND purchase_date = CURDATE()",
      "s",
      [$bid]
    );
    $stock = pos_q(
      pos_stock_value_sql(),
      "s",
      [$bid]
    );
    $out = pos_q("SELECT COALESCE(SUM(outstanding),0) AS outstanding FROM customers WHERE business_id = ?", "s", [$bid]);
    $hub = [
      "todayReceipts" => 0,
      "todayPayments" => 0,
      "payable" => 0,
      "expenses" => 0,
      "cashBalance" => 0,
      "bankBalance" => 0,
      "grossProfit" => 0,
      "netProfit" => 0,
      "lowStock" => 0,
      "outstandingCustomers" => 0,
      "outstandingSuppliers" => 0,
      "salesGraph" => [],
      "payGraph" => [],
      "topItems" => [],
      "recent" => [],
      "yesterdaySales" => 0,
      "monthSales" => 0,
      "prevMonthSales" => 0,
      "monthPurchase" => 0,
      "todayCash" => 0,
      "monthCash" => 0,
      "payModes" => [],
      "categories" => [],
      "monthGraph" => [],
      "todayOrders" => 0,
      "monthPaidOrders" => 0,
      "monthPendingOrders" => 0,
      "recentExpenses" => [],
      "yesterdayOrders" => 0,
      "weekSales" => 0,
      "customersCount" => 0,
      "outStock" => 0,
      "hourly" => [],
      "topCustomers" => [],
      "expirySoon" => 0,
      "expired" => 0,
    ];
    try {
      $r = pos_q("SELECT COALESCE(SUM(amount),0) AS total FROM account_ledger WHERE business_id = ? AND LOWER(entry_type) = 'receipt' AND DATE(COALESCE(payment_date, created_at)) = CURDATE()", "s", [$bid]);
      $hub["todayReceipts"] = (float) ($r[0]["total"] ?? 0);
      $p = pos_q("SELECT COALESCE(SUM(amount),0) AS total FROM account_ledger WHERE business_id = ? AND LOWER(entry_type) = 'payment' AND DATE(COALESCE(payment_date, created_at)) = CURDATE()", "s", [$bid]);
      $hub["todayPayments"] = (float) ($p[0]["total"] ?? 0);
      $pay = pos_q("SELECT COALESCE(SUM(payable_balance),0) AS total FROM suppliers WHERE business_id = ?", "s", [$bid]);
      $hub["payable"] = (float) ($pay[0]["total"] ?? 0);
      $ex = pos_q("SELECT COALESCE(SUM(amount + gst),0) AS total FROM expenses WHERE business_id = ? AND expense_date = CURDATE()", "s", [$bid]);
      $hub["expenses"] = (float) ($ex[0]["total"] ?? 0);
      $low = pos_q("SELECT COUNT(*) AS n FROM items WHERE business_id = ? AND stock_gm <= reorder_level_gm", "s", [$bid]);
      $hub["lowStock"] = (int) ($low[0]["n"] ?? 0);
      $oc = pos_q("SELECT COUNT(*) AS n FROM customers WHERE business_id = ? AND outstanding > 0.009", "s", [$bid]);
      $hub["outstandingCustomers"] = (int) ($oc[0]["n"] ?? 0);
      $os = pos_q("SELECT COUNT(*) AS n FROM suppliers WHERE business_id = ? AND payable_balance > 0.009", "s", [$bid]);
      $hub["outstandingSuppliers"] = (int) ($os[0]["n"] ?? 0);
      $cashIn = pos_q("SELECT COALESCE(SUM(amount),0) AS total FROM account_ledger WHERE business_id = ? AND LOWER(entry_type) = 'receipt' AND LOWER(COALESCE(payment_method,'')) = 'cash'", "s", [$bid]);
      $cashOut = pos_q("SELECT COALESCE(SUM(amount),0) AS total FROM account_ledger WHERE business_id = ? AND LOWER(entry_type) = 'payment' AND LOWER(COALESCE(payment_method,'')) = 'cash'", "s", [$bid]);
      $hub["cashBalance"] = (float) ($cashIn[0]["total"] ?? 0) - (float) ($cashOut[0]["total"] ?? 0);
      $bankIn = pos_q("SELECT COALESCE(SUM(amount),0) AS total FROM account_ledger WHERE business_id = ? AND LOWER(entry_type) = 'receipt' AND LOWER(COALESCE(payment_method,'')) IN ('upi','card','bank-transfer','neft','rtgs','imps','cheque','wallet')", "s", [$bid]);
      $bankOut = pos_q("SELECT COALESCE(SUM(amount),0) AS total FROM account_ledger WHERE business_id = ? AND LOWER(entry_type) = 'payment' AND LOWER(COALESCE(payment_method,'')) IN ('upi','card','bank-transfer','neft','rtgs','imps','cheque','wallet')", "s", [$bid]);
      $hub["bankBalance"] = (float) ($bankIn[0]["total"] ?? 0) - (float) ($bankOut[0]["total"] ?? 0);
      $hub["salesGraph"] = pos_q("SELECT DATE(created_at) AS day, COALESCE(SUM(total),0) AS sales, COUNT(*) AS bills FROM sales_orders WHERE business_id = ? AND " . pos_created_since_days(13) . " GROUP BY DATE(created_at) ORDER BY day", "s", [$bid]);
      $hub["topItems"] = pos_q("SELECT l.item_name AS name, SUM(l.amount) AS amount FROM sales_order_lines l JOIN sales_orders o ON o.id = l.order_id WHERE o.business_id = ? AND " . pos_created_today("o") . " AND COALESCE(l.cancelled,0) = 0 GROUP BY l.item_name ORDER BY amount DESC LIMIT 8", "s", [$bid]);
      $hub["recent"] = pos_q("SELECT id, order_number, customer_name, total, payment_method, payment_status, status, created_at FROM sales_orders WHERE business_id = ? ORDER BY created_at DESC LIMIT 10", "s", [$bid]);
      $ys = pos_q("SELECT COALESCE(SUM(total),0) AS takings FROM sales_orders WHERE business_id = ? AND " . pos_created_yesterday() . " AND LOWER(COALESCE(status,'')) <> 'cancelled'", "s", [$bid]);
      $hub["yesterdaySales"] = (float) ($ys[0]["takings"] ?? 0);
      $ms = pos_q("SELECT COALESCE(SUM(total),0) AS takings FROM sales_orders WHERE business_id = ? AND " . pos_created_this_month() . " AND LOWER(COALESCE(status,'')) <> 'cancelled'", "s", [$bid]);
      $hub["monthSales"] = (float) ($ms[0]["takings"] ?? 0);
      $pms = pos_q("SELECT COALESCE(SUM(total),0) AS takings FROM sales_orders WHERE business_id = ? AND " . pos_created_prev_month() . " AND LOWER(COALESCE(status,'')) <> 'cancelled'", "s", [$bid]);
      $hub["prevMonthSales"] = (float) ($pms[0]["takings"] ?? 0);
      $mp = pos_q("SELECT COALESCE(SUM(total),0) AS total FROM purchases WHERE business_id = ? AND DATE_FORMAT(purchase_date, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')", "s", [$bid]);
      $hub["monthPurchase"] = (float) ($mp[0]["total"] ?? 0);
      $tc = pos_q("SELECT COALESCE(SUM(total),0) AS takings FROM sales_orders WHERE business_id = ? AND " . pos_created_today() . " AND LOWER(COALESCE(status,'')) <> 'cancelled' AND LOWER(COALESCE(payment_method,'')) = 'cash'", "s", [$bid]);
      $hub["todayCash"] = (float) ($tc[0]["takings"] ?? 0);
      $mc = pos_q("SELECT COALESCE(SUM(total),0) AS takings FROM sales_orders WHERE business_id = ? AND " . pos_created_this_month() . " AND LOWER(COALESCE(status,'')) <> 'cancelled' AND LOWER(COALESCE(payment_method,'')) = 'cash'", "s", [$bid]);
      $hub["monthCash"] = (float) ($mc[0]["takings"] ?? 0);
      $hub["payModes"] = pos_q("SELECT LOWER(COALESCE(NULLIF(payment_method,''),'other')) AS method, COALESCE(SUM(total),0) AS amount FROM sales_orders WHERE business_id = ? AND " . pos_created_today() . " AND LOWER(COALESCE(status,'')) <> 'cancelled' GROUP BY LOWER(COALESCE(NULLIF(payment_method,''),'other')) ORDER BY amount DESC", "s", [$bid]);
      $hub["categories"] = pos_q("SELECT COALESCE(NULLIF(i.category,''),'Other') AS name, SUM(l.amount) AS amount FROM sales_order_lines l JOIN sales_orders o ON o.id = l.order_id LEFT JOIN items i ON i.id = l.item_id WHERE o.business_id = ? AND " . pos_created_today("o") . " AND COALESCE(l.cancelled,0) = 0 AND LOWER(COALESCE(o.status,'')) <> 'cancelled' GROUP BY COALESCE(NULLIF(i.category,''),'Other') ORDER BY amount DESC LIMIT 8", "s", [$bid]);
      $hub["monthGraph"] = pos_q("SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COALESCE(SUM(total),0) AS sales FROM sales_orders WHERE business_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH) AND LOWER(COALESCE(status,'')) <> 'cancelled' GROUP BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY month", "s", [$bid]);
      $to = pos_q("SELECT COUNT(*) AS n FROM sales_orders WHERE business_id = ? AND " . pos_created_today() . " AND LOWER(COALESCE(status,'')) <> 'cancelled'", "s", [$bid]);
      $hub["todayOrders"] = (int) ($to[0]["n"] ?? 0);
      $mpaid = pos_q(
        "SELECT COUNT(*) AS n FROM sales_orders WHERE business_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY) AND LOWER(COALESCE(status,'')) <> 'cancelled' AND (LOWER(COALESCE(payment_status,'')) IN ('paid','settled','completed') OR (LOWER(COALESCE(payment_status,'')) NOT IN ('unpaid','due','pending','partial','credit') AND LOWER(COALESCE(payment_method,'')) NOT IN ('credit','')))",
        "s",
        [$bid]
      );
      $hub["monthPaidOrders"] = (int) ($mpaid[0]["n"] ?? 0);
      $mpend = pos_q(
        "SELECT COUNT(*) AS n FROM sales_orders WHERE business_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY) AND LOWER(COALESCE(status,'')) <> 'cancelled' AND LOWER(COALESCE(payment_status,'')) NOT IN ('paid','settled','completed') AND (LOWER(COALESCE(payment_status,'')) IN ('unpaid','due','pending','partial','credit') OR LOWER(COALESCE(payment_method,'')) IN ('credit',''))",
        "s",
        [$bid]
      );
      $hub["monthPendingOrders"] = (int) ($mpend[0]["n"] ?? 0);
      try {
        $hub["recentExpenses"] = pos_q(
          "SELECT id, category AS customer_name, expense_number AS order_number, (amount + gst) AS total, expense_date AS created_at, 'expense' AS kind, 'paid' AS payment_status FROM expenses WHERE business_id = ? ORDER BY expense_date DESC, created_at DESC LIMIT 8",
          "s",
          [$bid]
        );
      } catch (Exception $e) {
        $hub["recentExpenses"] = [];
      }
      $yo = pos_q("SELECT COUNT(*) AS n FROM sales_orders WHERE business_id = ? AND " . pos_created_yesterday() . " AND LOWER(COALESCE(status,'')) <> 'cancelled'", "s", [$bid]);
      $hub["yesterdayOrders"] = (int) ($yo[0]["n"] ?? 0);
      $ws = pos_q("SELECT COALESCE(SUM(total),0) AS takings FROM sales_orders WHERE business_id = ? AND " . pos_created_since_days(6) . " AND LOWER(COALESCE(status,'')) <> 'cancelled'", "s", [$bid]);
      $hub["weekSales"] = (float) ($ws[0]["takings"] ?? 0);
      $cc = pos_q("SELECT COUNT(*) AS n FROM customers WHERE business_id = ?", "s", [$bid]);
      $hub["customersCount"] = (int) ($cc[0]["n"] ?? 0);
      $osx = pos_q("SELECT COUNT(*) AS n FROM items WHERE business_id = ? AND stock_gm <= 0", "s", [$bid]);
      $hub["outStock"] = (int) ($osx[0]["n"] ?? 0);
      $hub["hourly"] = pos_q("SELECT HOUR(created_at) AS hr, COALESCE(SUM(total),0) AS sales, COUNT(*) AS bills FROM sales_orders WHERE business_id = ? AND " . pos_created_today() . " AND LOWER(COALESCE(status,'')) <> 'cancelled' GROUP BY HOUR(created_at) ORDER BY hr", "s", [$bid]);
      $hub["topCustomers"] = pos_q("SELECT COALESCE(NULLIF(customer_name,''),'Walk-in') AS name, COALESCE(SUM(total),0) AS amount, COUNT(*) AS bills FROM sales_orders WHERE business_id = ? AND " . pos_created_today() . " AND LOWER(COALESCE(status,'')) <> 'cancelled' GROUP BY COALESCE(NULLIF(customer_name,''),'Walk-in') ORDER BY amount DESC LIMIT 5", "s", [$bid]);
      $es = pos_q("SELECT COUNT(*) AS n FROM stock_batches WHERE business_id = ? AND remaining_gm > 0 AND expiry_date IS NOT NULL AND expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 30 DAY)", "s", [$bid]);
      $hub["expirySoon"] = (int) ($es[0]["n"] ?? 0);
      $exb = pos_q("SELECT COUNT(*) AS n FROM stock_batches WHERE business_id = ? AND remaining_gm > 0 AND expiry_date IS NOT NULL AND expiry_date < CURDATE()", "s", [$bid]);
      $hub["expired"] = (int) ($exb[0]["n"] ?? 0);
    } catch (Exception $e) {
      /* hub extras are best-effort on older shops */
    }
    $branches = function_exists("pos_list_branches")
      ? pos_list_branches($bid)
      : pos_q("SELECT * FROM branches WHERE business_id = ? ORDER BY name", "s", [$bid]);
    if (function_exists("pos_ensure_notification_schema")) pos_ensure_notification_schema();
    if (!function_exists("pos_shop_notice_rows") && is_file(__DIR__ . "/pos-notify.php")) require_once __DIR__ . "/pos-notify.php";
    $notes = function_exists("pos_shop_notice_rows")
      ? pos_shop_notice_rows($bid)
      : pos_q(
        "SELECT * FROM notifications WHERE business_id IS NULL OR business_id = '' OR business_id = ? ORDER BY created_at DESC LIMIT 20",
        "s",
        [$bid]
      );
    pos_send(200, [
      "today" => $sales[0] ?? ["bills" => 0, "takings" => 0, "gst" => 0],
      "purchase" => $purchase[0]["total"] ?? 0,
      "stockValue" => $stock[0]["value"] ?? 0,
      "outstanding" => $out[0]["outstanding"] ?? 0,
      "hub" => $hub,
      "branches" => $branches,
      "notes" => $notes,
      "subscription" => function_exists("pos_subscription_snapshot") ? pos_subscription_snapshot($bid) : null,
      "user" => ["name" => $auth["user"]["email"], "role" => $auth["user"]["role"], "permissions" => pos_parse_perms($auth["user"])],
    ]);
  }

  if ($path === "today" && $method === "GET") {
    $today = pos_q(
      "SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS takings, COALESCE(SUM(gst),0) AS gst
       FROM sales_orders WHERE business_id = ? AND " . pos_created_today() . " AND " . pos_sale_not_void() . "",
      "s",
      [$bid]
    );
    pos_send(200, ["today" => $today[0] ?? ["bills" => 0, "takings" => 0, "gst" => 0]]);
  }

  if ($path === "settings" && $method === "POST") {
    $name = trim((string) ($body["name"] ?? ""));
    if ($name === "") pos_send(400, ["error" => "Shop name is required"]);
    pos_ensure_business_columns();
    $tz = pos_normalize_timezone($body["timezone"] ?? "");
    $tzOff = pos_tz_offset_for($tz);
    $address = $body["address"] ?? null;
    $phone = $body["phone"] ?? null;
    $email = $body["email"] ?? null;
    $gstin = $body["gstin"] ?? null;
    $city = $body["city"] ?? null;
    $state = $body["state"] ?? null;
    $pincode = $body["pincode"] ?? null;
    pos_ensure_i18n_columns();
    $logoSql = "";
    $langSql = "";
    $params = [$name, $address, $phone, $email, $gstin, $city, $state, $pincode, $tz, $tzOff];
    $types = "ssssssssss";
    if (array_key_exists("logo_url", $body)) {
      $logo = (string) ($body["logo_url"] ?? "");
      if ($logo !== "" && strpos($logo, "data:image/") !== 0) pos_send(400, ["error" => "Logo must be an uploaded image"]);
      if (strlen($logo) > 6000000) pos_send(400, ["error" => "Logo is too large"]);
      $logoSql = ", logo_url = ?";
      $params[] = $logo !== "" ? $logo : null;
      $types .= "s";
    }
    $paymentQrUrl = null;
    $paymentUpi = null;
    $hasPayQr = false;
    $hasPayUpi = false;
    if (array_key_exists("payment_qr_url", $body)) {
      $payQr = (string) ($body["payment_qr_url"] ?? "");
      if ($payQr !== "" && strpos($payQr, "data:image/") !== 0) pos_send(400, ["error" => "Payment QR must be an uploaded image"]);
      if (strlen($payQr) > 6000000) pos_send(400, ["error" => "Payment QR is too large"]);
      $paymentQrUrl = $payQr !== "" ? $payQr : null;
      $hasPayQr = true;
      $langSql .= ", payment_qr_url = ?";
      $params[] = $paymentQrUrl;
      $types .= "s";
    }
    if (array_key_exists("payment_upi", $body)) {
      $paymentUpi = pos_clip_invoice_text($body["payment_upi"], 160);
      $hasPayUpi = true;
      $langSql .= ", payment_upi = ?";
      $params[] = $paymentUpi;
      $types .= "s";
    }
    if (array_key_exists("drug_licence_no", $body)) {
      $langSql .= ", drug_licence_no = ?";
      $params[] = pos_clip_invoice_text($body["drug_licence_no"] ?? "", 80) ?: null;
      $types .= "s";
    }
    if (array_key_exists("fssai_licence_no", $body)) {
      $langSql .= ", fssai_licence_no = ?";
      $params[] = pos_clip_invoice_text($body["fssai_licence_no"] ?? "", 32) ?: null;
      $types .= "s";
    }
    if (array_key_exists("ndps_licence_no", $body)) {
      $langSql .= ", ndps_licence_no = ?";
      $params[] = pos_clip_invoice_text($body["ndps_licence_no"] ?? "", 80) ?: null;
      $types .= "s";
    }
    if (array_key_exists("table_shifting_enabled", $body)) {
      $langSql .= ", table_shifting_enabled = ?";
      $params[] = ((int) ($body["table_shifting_enabled"] ?? 0) === 1) ? "1" : "0";
      $types .= "s";
    }
    if (array_key_exists("purchase_barcode_enabled", $body)) {
      $langSql .= ", purchase_barcode_enabled = ?";
      $params[] = ((int) ($body["purchase_barcode_enabled"] ?? 0) === 1) ? "1" : "0";
      $types .= "s";
    }
    if (array_key_exists("recurring_invoices_enabled", $body)) {
      $langSql .= ", recurring_invoices_enabled = ?";
      $params[] = ((int) ($body["recurring_invoices_enabled"] ?? 0) === 1) ? "1" : "0";
      $types .= "s";
    }
    if (array_key_exists("quotations_enabled", $body)) {
      $langSql .= ", quotations_enabled = ?";
      $params[] = ((int) ($body["quotations_enabled"] ?? 0) === 1) ? "1" : "0";
      $types .= "s";
    }
    if (array_key_exists("crm_enabled", $body)) {
      $langSql .= ", crm_enabled = ?";
      $params[] = ((int) ($body["crm_enabled"] ?? 0) === 1) ? "1" : "0";
      $types .= "s";
    }
    if (array_key_exists("quotation_valid_days", $body)) {
      $langSql .= ", quotation_valid_days = ?";
      $params[] = (string) max(1, min(365, (int) ($body["quotation_valid_days"] ?? 15)));
      $types .= "s";
    }
    if (array_key_exists("quotation_terms", $body)) {
      $langSql .= ", quotation_terms = ?";
      $params[] = function_exists("pos_clip_invoice_text") ? (pos_clip_invoice_text($body["quotation_terms"] ?? "", 4000) ?: null) : ($body["quotation_terms"] ?? null);
      $types .= "s";
    }
    foreach (["invoice_signature_url" => "Signature", "invoice_stamp_url" => "Stamp"] as $markKey => $markLabel) {
      if (!array_key_exists($markKey, $body)) continue;
      $langSql .= ", {$markKey} = ?";
      $params[] = pos_invoice_mark_url($body[$markKey] ?? "", $markLabel);
      $types .= "s";
    }
    foreach (["invoice_signature_enabled", "invoice_stamp_enabled"] as $markFlag) {
      if (!array_key_exists($markFlag, $body)) continue;
      $langSql .= ", {$markFlag} = ?";
      $params[] = ((int) ($body[$markFlag] ?? 0) === 1) ? "1" : "0";
      $types .= "s";
    }
    foreach (["scale_enabled", "camera_scanner_enabled", "receipt_printer_enabled", "cash_drawer_enabled"] as $col) {
      if (array_key_exists($col, $body)) {
        $langSql .= ", $col = ?";
        $params[] = ((int) ($body[$col] ?? 0) === 1) ? "1" : "0";
        $types .= "s";
      }
    }
    if (array_key_exists("quick_add_enabled", $body)) {
      $langSql .= ", quick_add_enabled = ?";
      $hide = (int) ($body["quick_add_enabled"] ?? 1);
      $params[] = ($hide === 0 || $hide === 2) ? "0" : "1";
      $types .= "s";
    }
    if (array_key_exists("fast_mode_enabled", $body)) {
      $langSql .= ", fast_mode_enabled = ?";
      $fast = (int) ($body["fast_mode_enabled"] ?? 1);
      $params[] = ($fast === 0 || $fast === 2) ? "0" : "1";
      $types .= "s";
    }
    if (array_key_exists("low_stock_threshold", $body)) {
      $langSql .= ", low_stock_threshold = ?";
      $n = (int) ($body["low_stock_threshold"] ?? 5);
      if ($n < 1) $n = 1;
      if ($n > 9999) $n = 9999;
      $params[] = (string) $n;
      $types .= "s";
    }
    if (array_key_exists("locale", $body)) {
      $langSql .= ", locale = ?";
      $params[] = pos_normalize_locale($body["locale"]) ?: "en";
      $types .= "s";
    }
    if (array_key_exists("invoice_language", $body)) {
      $langSql .= ", invoice_language = ?";
      $params[] = pos_normalize_invoice_language($body["invoice_language"]);
      $types .= "s";
    }
    if (array_key_exists("whatsapp_language", $body)) {
      $langSql .= ", whatsapp_language = ?";
      $params[] = pos_normalize_whatsapp_language($body["whatsapp_language"]);
      $types .= "s";
    }
    if (array_key_exists("email_language", $body)) {
      $langSql .= ", email_language = ?";
      $params[] = pos_normalize_locale($body["email_language"]) ?: "en";
      $types .= "s";
    }
    if (array_key_exists("ai_language", $body)) {
      $langSql .= ", ai_language = ?";
      $params[] = pos_normalize_locale($body["ai_language"]) ?: "en";
      $types .= "s";
    }
    $invoiceFooter = null;
    $invoiceTerms = null;
    if (array_key_exists("invoice_footer", $body)) {
      $invoiceFooter = pos_clip_invoice_text($body["invoice_footer"]);
      $langSql .= ", invoice_footer = ?";
      $params[] = $invoiceFooter;
      $types .= "s";
    }
    if (array_key_exists("invoice_terms", $body)) {
      $invoiceTerms = pos_clip_invoice_text($body["invoice_terms"]);
      $langSql .= ", invoice_terms = ?";
      $params[] = $invoiceTerms;
      $types .= "s";
    }
    $params[] = $bid;
    $types .= "s";
    pos_q(
      "UPDATE company_settings SET name = ?, address = ?, phone = ?, email = ?, gstin = ?, city = ?, state = ?, pincode = ?, timezone = ?, tz_offset = ?{$logoSql}{$langSql} WHERE business_id = ?",
      $types,
      $params
    );
    pos_q(
      "UPDATE businesses SET name = ?, address = COALESCE(?, address), mobile = COALESCE(?, mobile),
         email = COALESCE(?, email), gstin = COALESCE(?, gstin),
         city = COALESCE(?, city), state = COALESCE(?, state), pin_code = COALESCE(?, pin_code) WHERE id = ?",
      "sssssssss",
      [$name, $address, $phone, $email, $gstin, $city, $state, $pincode, $bid]
    );
    if ($invoiceFooter !== null || $invoiceTerms !== null || $hasPayQr || $hasPayUpi) {
      pos_ensure_business_columns();
      $bizSql = [];
      $bizParams = [];
      $bizTypes = "";
      if ($invoiceFooter !== null) {
        $bizSql[] = "invoice_footer = ?";
        $bizParams[] = $invoiceFooter;
        $bizTypes .= "s";
      }
      if ($invoiceTerms !== null) {
        $bizSql[] = "invoice_terms = ?";
        $bizParams[] = $invoiceTerms;
        $bizTypes .= "s";
      }
      if ($hasPayQr) {
        $bizSql[] = "payment_qr_url = ?";
        $bizParams[] = $paymentQrUrl;
        $bizTypes .= "s";
      }
      if ($hasPayUpi) {
        $bizSql[] = "payment_upi = ?";
        $bizParams[] = $paymentUpi;
        $bizTypes .= "s";
      }
      $bizParams[] = $bid;
      $bizTypes .= "s";
      pos_q("UPDATE businesses SET " . implode(", ", $bizSql) . " WHERE id = ?", $bizTypes, $bizParams);
    }
    $rows = pos_q("SELECT * FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]);
    $bizInv = pos_q("SELECT invoice_footer, invoice_terms, payment_qr_url, payment_upi FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
    $co = pos_attach_invoice_text($rows[0] ?? ["name" => $name], $bizInv[0] ?? []);
    $meta = pos_company_timezone($co);
    $co["timezone"] = $meta["timezone"];
    $co["tz_offset"] = $meta["tz_offset"];
    pos_apply_business_timezone($bid);
    pos_send(200, ["ok" => true, "company" => $co]);
  }

  if ($path === "tables/shift" || $path === "tables/shifts" || $path === "table-shift" || $path === "table-shifts" || $path === "tables/vacate" || $path === "tables/reconcile") {
    require_once __DIR__ . "/pos-table-shift.php";
    pos_require_holds();
    pos_dispatch_table_shift($path, $method, $body, $bid, $auth);
    pos_send(404, ["error" => "Not found", "php" => true]);
  }

  if ($path === "dining-tables" && $method === "POST") {
    if (($auth["user"]["role"] ?? "") !== "business_admin") {
      pos_send(403, ["error" => "Only the business admin can manage tables and floors"]);
    }
    pos_ensure_i18n_columns();
    $json = pos_clip_dining_tables_json($body["dining_tables_json"] ?? $body["tables"] ?? "[]");
    pos_q("UPDATE company_settings SET dining_tables_json = ? WHERE business_id = ?", "ss", [$json, $bid]);
    $rows = pos_q("SELECT * FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]);
    pos_send(200, ["ok" => true, "dining_tables_json" => $json, "company" => $rows[0] ?? ["dining_tables_json" => $json]]);
  }

  if ($path === "kots" || strpos($path, "kots/") === 0) {
    pos_require_kots();
    pos_dispatch_kots($path, $method, $body, $bid, $auth);
    return true;
  }

  if ($path === "suppliers" && $method === "GET") {
    pos_ensure_accounts_schema();
    if (function_exists("pos_ensure_supplier_profile_columns")) pos_ensure_supplier_profile_columns();
    pos_send(200, pos_q("SELECT * FROM suppliers WHERE business_id = ? ORDER BY name", "s", [$bid]));
  }

  if (preg_match('#^items/([a-zA-Z0-9-]+)$#', $path, $m) && $method === "GET") {
    $rows = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$m[1], $bid]);
    if (!$rows) pos_send(404, ["error" => "Item not found"]);
    pos_send(200, ["item" => $rows[0]]);
  }

  if ($path === "items" && $method === "GET") {
    pos_send(200, pos_catalog_items($bid));
  }

  if ($path === "customers/duplicates" || $path === "customers/match" || $path === "customers/merge") {
    if (is_file(__DIR__ . "/pos-customers-dedupe.php")) require_once __DIR__ . "/pos-customers-dedupe.php";
    if (function_exists("pos_customers_dedupe_dispatch") && pos_customers_dedupe_dispatch($path, $method, $body, $bid, $auth)) return true;
  }

  if ($path === "customers" && $method === "GET") {
    $rows = pos_q("SELECT * FROM customers WHERE business_id = ? ORDER BY name", "s", [$bid]);
    if (is_file(__DIR__ . "/pos-customers-dedupe.php")) require_once __DIR__ . "/pos-customers-dedupe.php";
    if (function_exists("pos_active_customers")) $rows = pos_active_customers($rows);
    if (function_exists("pos_hydrate_customer_outstanding_rows")) {
      $rows = pos_hydrate_customer_outstanding_rows($bid, $rows);
    }
    pos_send(200, $rows);
  }

  if ($path === "packs" && $method === "GET") {
    $packs = pos_q("SELECT * FROM packs WHERE business_id = ? ORDER BY name", "s", [$bid]);
    $ids = array_column($packs, "id");
    $packItems = [];
    if ($ids) {
      $ph = implode(",", array_fill(0, count($ids), "?"));
      $packItems = pos_q(
        "SELECT pi.*, i.name AS spice_name, i.local_name, i.code AS item_code
         FROM pack_items pi JOIN items i ON i.id = pi.item_id
         WHERE pi.pack_id IN ($ph) ORDER BY pi.sort_order",
        str_repeat("s", count($ids)),
        $ids
      );
    }
    $outPacks = [];
    foreach ($packs as $p) {
      $p["items"] = [];
      foreach ($packItems as $row) {
        if ($row["pack_id"] === $p["id"]) $p["items"][] = $row;
      }
      $outPacks[] = $p;
    }
    pos_send(200, $outPacks);
  }

  if ($path === "stock/excel" && $method === "GET") {
    require_once __DIR__ . "/pos-stock-excel.php";
    pos_stock_excel_response($bid);
  }

  if ($path === "stock" && $method === "GET") {
    $rows = pos_q(
      "SELECT id, code, name, unit, base_unit, stock_gm, reorder_level_gm, purchase_rate, retail_rate, barcode, category, subcategory, batch_no,
              color, size, wearer_type, hsn, status, mrp,
              DATE_FORMAT(default_expiry, '%Y-%m-%d') AS default_expiry
       FROM items WHERE business_id = ? ORDER BY name",
      "s",
      [$bid]
    );
    if (!is_array($rows)) $rows = [];
    $suppliers = [];
    try {
      $suppliers = pos_q(
        "SELECT pl.item_id, s.name AS supplier_name
         FROM purchase_lines pl
         JOIN purchases p ON p.id = pl.purchase_id
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         WHERE pl.business_id = ?
         ORDER BY p.purchase_date DESC, p.created_at DESC
         LIMIT 8000",
        "s",
        [$bid]
      );
    } catch (Exception $e) {
      $suppliers = [];
    }
    $named = [];
    foreach (is_array($suppliers) ? $suppliers : [] as $sup) {
      $id = (string) ($sup["item_id"] ?? "");
      if ($id !== "" && !isset($named[$id]) && trim((string) ($sup["supplier_name"] ?? "")) !== "") {
        $named[$id] = $sup["supplier_name"];
      }
    }
    foreach ($rows as &$row) {
      $row["supplier_name"] = $named[$row["id"] ?? ""] ?? "";
    }
    unset($row);
    pos_send(200, $rows);
  }

  if ($path === "staff" && $method === "GET") {
    pos_send(200, pos_q(
      "SELECT id, email, first_name, last_name, role, status, username, mobile FROM staff_users WHERE business_id = ? AND status <> 'deleted' ORDER BY email",
      "s",
      [$bid]
    ));
  }

  if ($path === "branches" && $method === "GET") {
    pos_send(200, function_exists("pos_list_branches")
      ? pos_list_branches($bid)
      : pos_q("SELECT * FROM branches WHERE business_id = ? ORDER BY name", "s", [$bid]));
  }

  if ($path === "devices" && $method === "GET") {
    pos_send(200, pos_q(
      "SELECT d.*, br.name AS branch_name FROM pos_devices d
       LEFT JOIN branches br ON br.id = d.branch_id
       WHERE d.business_id = ? ORDER BY d.code",
      "s",
      [$bid]
    ));
  }

  if ($path === "orders" && $method === "GET") {
    $orders = pos_q(
      "SELECT o.*, c.outstanding AS customer_outstanding, COALESCE(
         NULLIF(TRIM(o.customer_name), ''),
         NULLIF(TRIM(c.business_name), ''),
         NULLIF(TRIM(c.name), ''),
         'Walk-in'
       ) AS customer_name
       FROM sales_orders o
       LEFT JOIN customers c ON c.id = o.customer_id AND c.business_id = o.business_id
       WHERE o.business_id = ?
       ORDER BY CAST(SUBSTRING(o.order_number, 4) AS UNSIGNED) DESC, o.created_at DESC
       LIMIT 80",
      "s",
      [$bid]
    );
    $ids = array_column($orders, "id");
    $lines = [];
    if ($ids) {
      $ph = implode(",", array_fill(0, count($ids), "?"));
      try {
        $lines = pos_q("SELECT * FROM sales_order_lines WHERE order_id IN ($ph) ORDER BY created_at", str_repeat("s", count($ids)), $ids);
      } catch (Throwable $e) {
        $lines = pos_q("SELECT * FROM sales_order_lines WHERE order_id IN ($ph)", str_repeat("s", count($ids)), $ids);
      }
    }
    foreach ($orders as &$o) {
      $o["lines"] = [];
      foreach ($lines as $l) {
        if ($l["order_id"] === $o["id"]) $o["lines"][] = $l;
      }
    }
    unset($o);
    if (is_file(__DIR__ . "/pos-print.php")) {
      require_once __DIR__ . "/pos-print.php";
      if (function_exists("pos_print_attach_sale_lines")) $orders = pos_print_attach_sale_lines($orders, $bid);
    }
    if (function_exists("pos_attach_order_payments")) {
      $orders = pos_attach_order_payments($bid, $orders);
    }
    pos_send(200, $orders);
  }

  if (preg_match('#^orders/([^/]+)(/payments)?$#', $path, $m)) {
    require_once __DIR__ . "/pos-orders.php";
    pos_dispatch_order_route($path, $method, $body, $bid, $auth);
    return true;
  }

  if ($path === "purchases" && $method === "GET") {
    $purchases = pos_q("SELECT * FROM purchases WHERE business_id = ? ORDER BY purchase_date DESC, created_at DESC LIMIT 80", "s", [$bid]);
    $ids = array_column($purchases, "id");
    $lines = [];
    if ($ids) {
      $ph = implode(",", array_fill(0, count($ids), "?"));
      $lines = pos_q("SELECT * FROM purchase_lines WHERE purchase_id IN ($ph) ORDER BY created_at", str_repeat("s", count($ids)), $ids);
    }
    foreach ($purchases as &$p) {
      $p["lines"] = [];
      foreach ($lines as $l) {
        if ($l["purchase_id"] === $p["id"]) $p["lines"][] = $l;
      }
    }
    unset($p);
    pos_send(200, $purchases);
  }

  if ($path === "holds" || preg_match('#^holds/#', $path)) {
    pos_require_holds();
    pos_dispatch_holds($path, $method, $body, $bid, $branchId, $uid, $auth);
    return true;
  }

  if ($path === "audit" && $method === "GET") {
    pos_send(200, pos_q("SELECT * FROM staff_audit_logs WHERE business_id = ? ORDER BY created_at DESC LIMIT 100", "s", [$bid]));
  }

  require_once __DIR__ . "/pos-accounting.php";
  if (pos_accounts_dispatch($path, $method, $body, $bid, $auth, $branchId, $uid)) {
    return;
  }

  require_once __DIR__ . "/pos-crud.php";
  if (pos_crud_dispatch($path, $method, $body, $bid, $auth, $branchId, $uid)) {
    return;
  }

  if ($path === "combos" || str_starts_with($path, "combos/")) {
    require_once __DIR__ . "/pos-combos.php";
    if (pos_combos_dispatch($path, $method, $body, $bid)) return true;
  }

  if ($path === "offers" || str_starts_with($path, "offers/")) {
    require_once __DIR__ . "/pos-offers.php";
    if (pos_offers_dispatch($path, $method, $body, $bid)) return true;
  }

  if ($path === "jarvis/session" && $method === "POST") {
    require_once __DIR__ . "/pos-jarvis.php";
    pos_jarvis_session($bid);
  }

  if ($path === "jarvis-google/session" && $method === "POST") {
    require_once __DIR__ . "/pos-jarvis-google.php";
    pos_jarvis_google_session($bid);
  }

  if ($path === "growth" && $method === "GET") {
    require_once __DIR__ . "/pos-growth.php";
    pos_send(200, pos_build_growth($bid));
  }
  if ($path === "growth/ask" && $method === "POST") {
    require_once __DIR__ . "/pos-growth.php";
    $data = pos_build_growth($bid);
    $q = (string) ($body["question"] ?? "");
    pos_send(200, ["ok" => true, "engine" => "advanced", "answer" => pos_growth_ask($q, $data), "brief" => $data["brief"] ?? null, "question" => $q]);
  }
  if ($path === "growth/excel" && $method === "GET") {
    require_once __DIR__ . "/pos-growth.php";
    pos_growth_excel_response($bid);
  }

  if ($method === "GET" && ($path === "reports/offer-profit" || $path === "reports/offer-profit/excel" || $path === "reports/offer-profit/pdf")) {
    require_once __DIR__ . "/pos-offer-profit.php";
    pos_offer_profit_shop($path, $bid, $auth);
    return true;
  }

  if ($method === "GET" && ($path === "reports/item-purchases" || $path === "reports/item-purchases/excel" || $path === "reports/item-purchases/pdf" || $path === "reports/item-purchases/csv")) {
    require_once __DIR__ . "/pos-item-purchases.php";
    pos_item_purchases_shop($path, $bid, $auth);
    return true;
  }

  if ($method === "GET" && ($path === "reports/item-sales" || $path === "reports/item-sales/excel" || $path === "reports/item-sales/pdf" || $path === "reports/item-sales/csv")) {
    require_once __DIR__ . "/pos-sales-item-report.php";
    pos_sales_item_report_shop($path, $bid, $auth);
    return true;
  }

  if ($method === "GET" && ($path === "reports/item-oversells" || $path === "reports/item-oversells/excel" || $path === "reports/item-oversells/pdf" || $path === "reports/item-oversells/csv")) {
    require_once __DIR__ . "/pos-item-oversell.php";
    pos_item_oversell_shop($path, $bid, $auth);
    return true;
  }

  if (($path === "reports" || $path === "reports/excel") && $method === "GET") {
    require_once __DIR__ . "/pos-reports.php";
    $from = $_GET["from"] ?? (function_exists("pos_indian_fy") ? pos_indian_fy()["from"] : date("Y-m-d"));
    $to = $_GET["to"] ?? date("Y-m-d");
    if ($path === "reports/excel") {
      pos_reports_excel_response($bid, $from, $to, trim((string) ($_GET["sheet"] ?? "")));
    }
    pos_send(200, pos_build_reports($bid, $from, $to));
  }

  return false;
}
