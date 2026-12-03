import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query } from "./db.js";
import { hashPassword } from "./password.js";
import { defaultPerms } from "./roles.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

async function hasTable(table) {
  const rows = await query(
    `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table],
  );
  return rows.length > 0;
}

async function hasColumn(table, column) {
  const rows = await query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  return rows.length > 0;
}

async function addColumn(table, column, def) {
  if (!(await hasTable(table))) return;
  if (!(await hasColumn(table, column))) {
    await query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${def}`);
  }
}

async function widenDecimal(table, column, def) {
  if (!(await hasTable(table))) return;
  if (!(await hasColumn(table, column))) return;
  const rows = await query(
    `SELECT NUMERIC_SCALE AS scale FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  const scale = Number(rows[0]?.scale);
  if (Number.isFinite(scale) && scale >= 8) return;
  await query(`ALTER TABLE \`${table}\` MODIFY COLUMN \`${column}\` ${def}`);
}

async function hasIndex(table, name) {
  const rows = await query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [table, name],
  );
  return rows.length > 0;
}

async function addIndex(table, name, cols) {
  if (!(await hasTable(table))) return;
  if (await hasIndex(table, name)) return;
  try {
    await query(`ALTER TABLE \`${table}\` ADD INDEX \`${name}\` (${cols})`);
  } catch {
    /* duplicate or unsupported engine */
  }
}

let purchaseInvoiceKeyRelaxed = false;

/** Blank supplier bills must not share one unique key. A real bill number stays unique in the purchase save. */
export async function relaxPurchaseSupplierInvoiceKey() {
  if (purchaseInvoiceKeyRelaxed) return;
  try {
    await query("ALTER TABLE purchases MODIFY COLUMN supplier_invoice_number VARCHAR(64) NULL");
  } catch {
    /* already nullable */
  }
  try {
    await query(
      "UPDATE purchases SET supplier_invoice_number = NULL WHERE supplier_invoice_number IS NOT NULL AND CHAR_LENGTH(TRIM(supplier_invoice_number)) = 0",
    );
  } catch {
    /* optional */
  }
  try {
    await query("ALTER TABLE purchases DROP INDEX purchases_business_supplier_invoice_unique");
  } catch {
    /* index already gone */
  }
  purchaseInvoiceKeyRelaxed = true;
}

async function ensureHotIndexes() {
  await addIndex("sales_orders", "idx_so_biz_created", "business_id, created_at");
  await addIndex("sales_orders", "idx_so_biz_customer", "business_id, customer_id");
  await addIndex("sales_order_lines", "idx_sol_biz_order", "business_id, order_id");
  await addIndex("items", "idx_items_biz_name", "business_id, name");
  await addIndex("customers", "idx_cust_biz_name", "business_id, name");
  await addIndex("purchases", "idx_po_biz_date", "business_id, purchase_date");
  await addIndex("purchase_lines", "idx_pl_purchase", "purchase_id");
  await addIndex("stock_movements", "idx_sm_biz_created", "business_id, created_at");
  await addIndex("notifications", "idx_notes_biz_created", "business_id, created_at");
  await addIndex("item_barcodes", "idx_ib_biz_item", "business_id, item_id");
  await addIndex("stock_batches", "idx_sb_biz_item", "business_id, item_id");
  await addIndex("account_ledger", "idx_al_biz_created", "business_id, created_at");
}

async function create(sql) {
  await query(sql);
}

async function ensureBaseSchema() {
  const file = path.join(root, "scripts", "base-schema.sql");
  if (!fs.existsSync(file)) return;
  const withoutComments = fs.readFileSync(file, "utf8").replace(/--.*$/gm, "");
  const statements = withoutComments
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !/^SET\s+NAMES\b/i.test(part));
  for (const part of statements) {
    await create(`${part};`);
  }
}

export async function ensureSchema() {
  await ensureBaseSchema();
  await addColumn("businesses", "mobile", "VARCHAR(32) NULL");
  await addColumn("businesses", "email", "VARCHAR(255) NULL");
  await addColumn("businesses", "address", "TEXT NULL");
  await addColumn("businesses", "gstin", "VARCHAR(32) NULL");
  await addColumn("businesses", "business_type", "VARCHAR(64) NULL");
  await addColumn("businesses", "logo_url", "MEDIUMTEXT NULL");
  await addColumn("businesses", "plan_id", "VARCHAR(255) NULL");
  await addColumn("businesses", "subscription_expires_at", "DATE NULL");
  await addColumn("businesses", "invoice_footer", "TEXT NULL");
  await addColumn("businesses", "invoice_terms", "TEXT NULL");
  await addColumn("businesses", "payment_qr_url", "MEDIUMTEXT NULL");
  await addColumn("businesses", "payment_upi", "VARCHAR(160) NULL");
  await addColumn("businesses", "max_branches", "INT NULL");
  await addColumn("businesses", "max_users", "INT NULL");
  await addColumn("businesses", "max_devices", "INT NULL");
  await addColumn("businesses", "category", "VARCHAR(128) NULL");
  await addColumn("businesses", "pan", "VARCHAR(16) NULL");
  await addColumn("businesses", "city", "VARCHAR(128) NULL");
  await addColumn("businesses", "state", "VARCHAR(64) NULL");
  await addColumn("businesses", "pin_code", "VARCHAR(12) NULL");
  await addColumn("businesses", "account_manager_id", "VARCHAR(255) NULL");
  await addColumn("businesses", "dsa_code", "VARCHAR(32) NULL");
  await addColumn("businesses", "bar_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("businesses", "resort_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("businesses", "whatsapp_consent", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("businesses", "whatsapp_opt_out", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("businesses", "created_at", "TIMESTAMP(3) NULL");
  await addColumn("businesses", "updated_at", "TIMESTAMP(3) NULL");

  await addColumn("company_settings", "gstin", "VARCHAR(32) NULL");
  await addColumn("company_settings", "logo_url", "MEDIUMTEXT NULL");
  await addColumn("company_settings", "pan", "VARCHAR(16) NULL");
  await addColumn("company_settings", "city", "VARCHAR(128) NULL");
  await addColumn("company_settings", "state", "VARCHAR(64) NULL");
  await addColumn("company_settings", "pincode", "VARCHAR(12) NULL");
  await addColumn("company_settings", "timezone", "VARCHAR(64) NULL");
  await addColumn("company_settings", "tz_offset", "VARCHAR(8) NULL");
  await addColumn("company_settings", "locale", "VARCHAR(16) NULL");
  await addColumn("company_settings", "invoice_language", "VARCHAR(16) NULL");
  await addColumn("company_settings", "whatsapp_language", "VARCHAR(16) NULL");
  await addColumn("company_settings", "email_language", "VARCHAR(16) NULL");
  await addColumn("company_settings", "ai_language", "VARCHAR(16) NULL");
  await addColumn("company_settings", "invoice_footer", "TEXT NULL");
  await addColumn("company_settings", "invoice_terms", "TEXT NULL");
  await addColumn("company_settings", "payment_qr_url", "MEDIUMTEXT NULL");
  await addColumn("company_settings", "payment_upi", "VARCHAR(160) NULL");
  await addColumn("company_settings", "dining_tables_json", "TEXT NULL");
  await addColumn("businesses", "zomato_allowed", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("businesses", "swiggy_allowed", "TINYINT(1) NOT NULL DEFAULT 0");
  const qrModuleWasNew = !(await hasColumn("businesses", "qr_module"));
  await addColumn("businesses", "qr_module", "TINYINT(1) NOT NULL DEFAULT 0");
  if (qrModuleWasNew && (await hasColumn("businesses", "qr_module"))) {
    await query("UPDATE businesses SET qr_module = 1");
  }
  await addColumn("businesses", "online_store", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("businesses", "ecommerce_store", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("businesses", "store_banner_allowed", "TINYINT(1) NOT NULL DEFAULT 1");
  await addColumn("company_settings", "table_shifting_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "scale_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "camera_scanner_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "purchase_barcode_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "invoice_signature_url", "MEDIUMTEXT NULL");
  await addColumn("company_settings", "invoice_stamp_url", "MEDIUMTEXT NULL");
  await addColumn("company_settings", "invoice_signature_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "invoice_stamp_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "recurring_invoices_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "quotations_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "crm_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "quotation_valid_days", "INT NOT NULL DEFAULT 15");
  await addColumn("company_settings", "quotation_terms", "TEXT NULL");
  await addColumn("sales_orders", "quotation_id", "VARCHAR(36) NULL");
  await addColumn("company_settings", "receipt_printer_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "cash_drawer_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "zomato_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "swiggy_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "aggregator_auto_accept", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("company_settings", "aggregator_prep_minutes", "INT NULL");
  await addColumn("company_settings", "zomato_restaurant_id", "VARCHAR(80) NULL");
  await addColumn("company_settings", "zomato_api_key", "VARCHAR(180) NULL");
  await addColumn("company_settings", "zomato_webhook_secret", "VARCHAR(180) NULL");
  await addColumn("company_settings", "zomato_api_base", "VARCHAR(180) NULL");
  await addColumn("company_settings", "swiggy_outlet_id", "VARCHAR(80) NULL");
  await addColumn("company_settings", "swiggy_api_key", "VARCHAR(180) NULL");
  await addColumn("company_settings", "swiggy_webhook_secret", "VARCHAR(180) NULL");
  await addColumn("company_settings", "swiggy_api_base", "VARCHAR(180) NULL");
  await addColumn("company_settings", "quick_add_enabled", "TINYINT(1) NOT NULL DEFAULT 1");
  await addColumn("company_settings", "fast_mode_enabled", "TINYINT(1) NOT NULL DEFAULT 1");
  await addColumn("company_settings", "low_stock_threshold", "INT NOT NULL DEFAULT 5");
  await query(`CREATE TABLE IF NOT EXISTS table_shift_history (
    id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL,
    order_number VARCHAR(180) NULL,
    old_table VARCHAR(64) NOT NULL,
    new_table VARCHAR(64) NOT NULL,
    shifted_by VARCHAR(180) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX (business_id), INDEX (created_at)
  )`);
  await query(`CREATE TABLE IF NOT EXISTS pos_idempotency (
    business_id VARCHAR(36) NOT NULL,
    idempotency_key VARCHAR(80) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    ref_id VARCHAR(64) NOT NULL,
    payload_json MEDIUMTEXT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (business_id, idempotency_key)
  )`);
  await addColumn("company_settings", "drug_licence_no", "VARCHAR(80) NULL");
  await addColumn("company_settings", "fssai_licence_no", "VARCHAR(32) NULL");
  await addColumn("company_settings", "ndps_licence_no", "VARCHAR(80) NULL");
  try {
    await query(
      `UPDATE company_settings cs
       INNER JOIN businesses b ON b.id = cs.business_id
       SET cs.invoice_footer = COALESCE(cs.invoice_footer, b.invoice_footer),
           cs.invoice_terms = COALESCE(cs.invoice_terms, b.invoice_terms),
           cs.payment_qr_url = COALESCE(cs.payment_qr_url, b.payment_qr_url),
           cs.payment_upi = COALESCE(cs.payment_upi, b.payment_upi)`,
    );
  } catch {
    /* businesses invoice columns are ensured above */
  }

  await addColumn("staff_users", "mobile", "VARCHAR(32) NULL");
  await addColumn("staff_users", "username", "VARCHAR(64) NULL");
  await addColumn("staff_users", "branch_id", "VARCHAR(255) NULL");
  await addColumn("staff_users", "permissions_json", "TEXT NULL");
  await addColumn("staff_users", "failed_logins", "INT NOT NULL DEFAULT 0");
  await addColumn("staff_users", "locked_until", "TIMESTAMP(3) NULL");
  await addColumn("staff_users", "password_reset_hash", "VARCHAR(128) NULL");
  await addColumn("staff_users", "password_reset_expires", "TIMESTAMP(3) NULL");
  await addColumn("staff_users", "locale", "VARCHAR(16) NULL");

  await addColumn("staff_sessions", "ip", "VARCHAR(64) NULL");
  await addColumn("staff_sessions", "user_agent", "VARCHAR(255) NULL");
  await addColumn("staff_sessions", "branch_id", "VARCHAR(255) NULL");
  await addColumn("staff_sessions", "impersonator_admin_id", "VARCHAR(255) NULL");
  await addColumn("staff_sessions", "last_seen_at", "TIMESTAMP(3) NULL");

  await addColumn("staff_audit_logs", "branch_id", "VARCHAR(255) NULL");
  await addColumn("staff_audit_logs", "ip", "VARCHAR(64) NULL");

  await addColumn("sales_orders", "branch_id", "VARCHAR(255) NULL");
  await addColumn("sales_orders", "device_id", "VARCHAR(255) NULL");
  await addColumn("sales_orders", "cashier_id", "VARCHAR(255) NULL");
  await addColumn("sales_orders", "held", "TINYINT NOT NULL DEFAULT 0");
  await addColumn("purchases", "branch_id", "VARCHAR(255) NULL");
  await addColumn("items", "hsn", "VARCHAR(32) NULL");
  await addColumn("items", "barcode", "VARCHAR(64) NULL");
  await addColumn("items", "barcode_tracked", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("items", "mrp", "DECIMAL(12,2) NULL");
  await addColumn("items", "brand", "VARCHAR(128) NULL");
  await addColumn("items", "brand_id", "VARCHAR(255) NULL");
  await addColumn("items", "image_url", "MEDIUMTEXT NULL");
  await addColumn("items", "unit", "VARCHAR(32) NULL");
  await addColumn("items", "base_unit", "VARCHAR(32) NOT NULL DEFAULT 'GM'");
  await addColumn("items", "color", "VARCHAR(64) NULL");
  await addColumn("items", "size", "VARCHAR(32) NULL");
  await addColumn("items", "wearer_type", "VARCHAR(16) NULL");
  await addColumn("items", "local_name", "VARCHAR(255) NULL");
  await addColumn("items", "min_billing_qty", "DECIMAL(12,4) NOT NULL DEFAULT 0");
  await addColumn("items", "custom_unit", "VARCHAR(32) NULL");
  await addColumn("customers", "state", "VARCHAR(64) NULL");
  await addColumn("customers", "dob", "DATE NULL");
  await addColumn("customers", "referred_by", "VARCHAR(255) NULL");
  await addColumn("customers", "locale", "VARCHAR(16) NULL");
  await addColumn("customers", "address", "VARCHAR(500) NULL");
  await addColumn("customers", "doctor_rx", "VARCHAR(180) NULL");
  await addColumn("customers", "email", "VARCHAR(160) NULL");
  await addColumn("customers", "merged_into", "VARCHAR(255) NULL");
  await addColumn("customers", "status", "VARCHAR(16) NOT NULL DEFAULT 'active'");
  await addColumn("customers", "mobile_norm", "VARCHAR(16) NULL");
  await addColumn("customers", "email_norm", "VARCHAR(160) NULL");
  await addColumn("customers", "gstin_norm", "VARCHAR(32) NULL");
  await addColumn("prescription_orders", "customer_address", "VARCHAR(500) NULL");
  await addColumn("prescription_orders", "doctor_name", "VARCHAR(160) NULL");
  await addColumn("prescription_orders", "clinic_name", "VARCHAR(180) NULL");
  await addColumn("sales_orders", "discount_type", "VARCHAR(16) NOT NULL DEFAULT 'amt'");
  await addColumn("sales_orders", "discount_value", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_orders", "loyalty_points_redeemed", "INT NOT NULL DEFAULT 0");
  await addColumn("sales_orders", "loyalty_points_earned", "INT NOT NULL DEFAULT 0");
  await addColumn("sales_orders", "loyalty_discount", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_orders", "qr_order_id", "VARCHAR(255) NULL");
  await addColumn("sales_orders", "table_no", "VARCHAR(64) NULL");
  await addColumn("sales_orders", "doctor_rx", "VARCHAR(180) NULL");
  await addColumn("sales_orders", "customer_address", "VARCHAR(500) NULL");
  await addColumn("sales_orders", "customer_mobile", "VARCHAR(20) NULL");
  await addColumn("sales_orders", "previous_due", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_orders", "amount_paid", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_orders", "current_due", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_orders", "payment_reference", "VARCHAR(80) NULL");
  await addColumn("sales_orders", "payment_date", "DATE NULL");
  await addColumn("sales_orders", "due_date", "DATE NULL");
  await addColumn("sales_orders", "recurring_schedule_id", "VARCHAR(36) NULL");
  await addColumn("sales_order_lines", "mrp", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_order_lines", "discount_type", "VARCHAR(16) NOT NULL DEFAULT 'amt'");
  await addColumn("sales_order_lines", "discount_value", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_order_lines", "barcode", "VARCHAR(64) NULL");
  await addColumn("sales_order_lines", "batch_id", "VARCHAR(255) NULL");
  await addColumn("sales_order_lines", "cost", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_order_lines", "profit", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("sales_order_lines", "batch_no", "VARCHAR(64) NULL");
  await addColumn("sales_order_lines", "expiry_date", "DATE NULL");
  await addColumn("sales_order_lines", "pack_label", "VARCHAR(64) NULL");
  await addColumn("sales_order_lines", "notes", "TEXT NULL");
  await addColumn("sales_order_lines", "unit", "VARCHAR(32) NULL");
  await addColumn("sales_order_lines", "print_width", "DECIMAL(12,4) NOT NULL DEFAULT 0");
  await addColumn("sales_order_lines", "print_height", "DECIMAL(12,4) NOT NULL DEFAULT 0");
  await addColumn("sales_order_lines", "print_dim_unit", "VARCHAR(16) NULL");
  await addColumn("sales_order_lines", "print_copies", "INT NOT NULL DEFAULT 1");
  await addColumn("sales_order_lines", "print_file_id", "VARCHAR(255) NULL");
  await addColumn("sales_order_lines", "print_file_name", "VARCHAR(255) NULL");
  await addColumn("sales_order_lines", "print_area", "DECIMAL(14,4) NOT NULL DEFAULT 0");
  await addColumn("sales_order_lines", "print_custom_unit", "VARCHAR(32) NULL");
  await addColumn("sales_order_lines", "size", "VARCHAR(32) NULL");
  await addColumn("sales_order_lines", "color", "VARCHAR(64) NULL");
  await addColumn("items", "color_image", "MEDIUMTEXT NULL");
  await addColumn("sales_orders", "extra_charges", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await addColumn("purchase_lines", "batch_no", "VARCHAR(64) NULL");
  await addColumn("purchase_lines", "barcode", "VARCHAR(64) NULL");
  await addColumn("purchase_lines", "expiry_date", "DATE NULL");
  await addColumn("purchase_lines", "mrp", "DECIMAL(12,2) NULL");
  await addColumn("purchase_lines", "size", "VARCHAR(32) NULL");
  await addColumn("purchase_lines", "color", "VARCHAR(64) NULL");
  await addColumn("purchase_lines", "discount", "DECIMAL(20,8) NOT NULL DEFAULT 0");
  await addColumn("purchase_lines", "free_qty", "DECIMAL(14,3) NOT NULL DEFAULT 0");
  await addColumn("purchase_lines", "purchase_unit", "VARCHAR(32) NULL");
  await addColumn("purchase_lines", "conversion", "DECIMAL(14,3) NOT NULL DEFAULT 1");
  await addColumn("purchase_lines", "purchase_qty", "DECIMAL(14,3) NOT NULL DEFAULT 0");
  await addColumn("purchases", "status", "VARCHAR(32) NOT NULL DEFAULT 'posted'");
  await relaxPurchaseSupplierInvoiceKey();
  await addColumn("item_barcodes", "purchase_id", "VARCHAR(255) NULL");
  await addColumn("item_barcodes", "size", "VARCHAR(32) NULL");
  await addColumn("item_barcodes", "color", "VARCHAR(64) NULL");
  await addColumn("stock_movements", "barcode", "VARCHAR(64) NULL");
  await addColumn("stock_movements", "batch_id", "VARCHAR(255) NULL");
  await addColumn("stock_movements", "unit_cost", "DECIMAL(12,4) NOT NULL DEFAULT 0");
  await addColumn("stock_movements", "reason", "VARCHAR(64) NULL");
  await addColumn("stock_movements", "ref_type", "VARCHAR(32) NULL");
  await addColumn("stock_movements", "ref_id", "VARCHAR(255) NULL");
  const money8 = "DECIMAL(20,8) NOT NULL DEFAULT 0";
  const money8Null = "DECIMAL(20,8) NULL";
  await widenDecimal("items", "purchase_rate", money8);
  await widenDecimal("items", "retail_rate", money8);
  await widenDecimal("items", "b2b_rate", money8);
  await widenDecimal("items", "mrp", money8Null);
  await widenDecimal("pack_items", "retail_rate", money8);
  await widenDecimal("pack_items", "b2b_rate", money8);
  await widenDecimal("purchase_lines", "rate_per_kg", money8);
  await widenDecimal("purchase_lines", "amount", money8);
  await widenDecimal("purchase_lines", "gst_amount", money8);
  await widenDecimal("purchase_lines", "total_amount", money8);
  await widenDecimal("purchase_lines", "mrp", money8Null);
  await widenDecimal("purchases", "subtotal", money8);
  await widenDecimal("purchases", "gst", money8);
  await widenDecimal("purchases", "total", money8);
  await widenDecimal("sales_order_lines", "rate_per_kg", money8);
  await widenDecimal("sales_order_lines", "amount", money8);
  await widenDecimal("sales_order_lines", "discount", money8);
  await widenDecimal("sales_order_lines", "discount_value", money8);
  await widenDecimal("sales_order_lines", "mrp", money8);
  await widenDecimal("sales_order_lines", "cost", money8);
  await widenDecimal("sales_order_lines", "profit", money8);
  await widenDecimal("sales_orders", "subtotal", money8);
  await widenDecimal("sales_orders", "discount", money8);
  await widenDecimal("sales_orders", "discount_value", money8);
  await widenDecimal("sales_orders", "gst", money8);
  await widenDecimal("sales_orders", "total", money8);
  await widenDecimal("sales_orders", "extra_charges", money8);
  await widenDecimal("sales_orders", "loyalty_discount", money8);
  await widenDecimal("stock_batches", "unit_cost", money8);
  await widenDecimal("stock_batches", "mrp", money8Null);
  await widenDecimal("stock_movements", "unit_cost", money8);
  await widenDecimal("qr_order_lines", "rate_per_kg", money8);
  await widenDecimal("qr_order_lines", "amount", money8);
  await widenDecimal("qr_order_lines", "gst_amount", money8);
  await widenDecimal("qr_orders", "subtotal", money8);
  await widenDecimal("qr_orders", "gst", money8);
  await widenDecimal("qr_orders", "total", money8);

  await create(`CREATE TABLE IF NOT EXISTS brands (
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    company VARCHAR(160) NULL,
    notes VARCHAR(255) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    business_id VARCHAR(255) NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_brands_biz_name (business_id, name),
    INDEX idx_brands_biz (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS customer_merge_backups (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    primary_id VARCHAR(255) NOT NULL,
    loser_ids TEXT NOT NULL,
    snapshot MEDIUMTEXT NULL,
    created_by VARCHAR(255) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_cmb_biz (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS inventory_units (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    code VARCHAR(32) NOT NULL,
    name VARCHAR(128) NOT NULL,
    family VARCHAR(16) NOT NULL DEFAULT 'count',
    rate_suffix VARCHAR(16) NOT NULL DEFAULT '/pc',
    stock_suffix VARCHAR(16) NOT NULL DEFAULT 'pcs',
    step DECIMAL(14,3) NOT NULL DEFAULT 1,
    receive_qty DECIMAL(14,3) NOT NULL DEFAULT 1,
    display_div DECIMAL(14,3) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    UNIQUE KEY uniq_unit_biz_code (business_id, code),
    INDEX (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS tax_rates (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    code VARCHAR(16) NOT NULL,
    name VARCHAR(80) NOT NULL,
    tax_type VARCHAR(16) NOT NULL DEFAULT 'gst',
    rate DECIMAL(6,2) NOT NULL DEFAULT 0,
    cgst_rate DECIMAL(6,2) NOT NULL DEFAULT 0,
    sgst_rate DECIMAL(6,2) NOT NULL DEFAULT 0,
    igst_rate DECIMAL(6,2) NOT NULL DEFAULT 0,
    hsn VARCHAR(32) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    sort_order INT NOT NULL DEFAULT 0,
    UNIQUE KEY uniq_tax_biz_code (business_id, code),
    INDEX (business_id)
  )`);

  await addColumn("suppliers", "email", "VARCHAR(255) NULL");
  await addColumn("suppliers", "address", "TEXT NULL");
  await addColumn("suppliers", "city", "VARCHAR(80) NULL");
  await addColumn("suppliers", "district", "VARCHAR(80) NULL");
  await addColumn("suppliers", "state", "VARCHAR(64) NULL");
  await addColumn("suppliers", "supplier_type", "VARCHAR(32) NULL");
  await addColumn("suppliers", "payable_balance", "DECIMAL(12,2) NOT NULL DEFAULT 0");

  await create(`CREATE TABLE IF NOT EXISTS account_ledger (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    entry_no VARCHAR(32) NOT NULL,
    entry_type VARCHAR(32) NOT NULL,
    party_type VARCHAR(16) NOT NULL,
    party_id VARCHAR(255) NOT NULL,
    party_name VARCHAR(255) NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(32) NULL,
    reference_type VARCHAR(32) NULL,
    reference_id VARCHAR(255) NULL,
    notes TEXT NULL,
    created_by VARCHAR(255) NULL,
    created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_account_ledger_biz_date (business_id, created_at),
    INDEX idx_account_ledger_party (business_id, party_type, party_id)
  )`);
  await addColumn("account_ledger", "payment_reference", "VARCHAR(80) NULL");
  await addColumn("account_ledger", "invoice_no", "VARCHAR(32) NULL");
  await addColumn("account_ledger", "invoice_amount", "DECIMAL(12,2) NULL");
  await addColumn("account_ledger", "previous_due", "DECIMAL(12,2) NULL");
  await addColumn("account_ledger", "remaining_due", "DECIMAL(12,2) NULL");
  await addColumn("account_ledger", "payment_date", "DATE NULL");

  await create(`CREATE TABLE IF NOT EXISTS chart_of_accounts (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    code VARCHAR(16) NOT NULL,
    name VARCHAR(255) NOT NULL,
    account_group VARCHAR(32) NOT NULL,
    parent_id VARCHAR(255) NULL,
    is_system TINYINT NOT NULL DEFAULT 0,
    active TINYINT NOT NULL DEFAULT 1,
    created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_coa_biz_code (business_id, code),
    INDEX idx_coa_biz_group (business_id, account_group)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS journal_entries (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    voucher_no VARCHAR(32) NOT NULL,
    voucher_date DATE NOT NULL,
    voucher_type VARCHAR(32) NOT NULL,
    narration TEXT NULL,
    reference_type VARCHAR(32) NULL,
    reference_id VARCHAR(255) NULL,
    created_by VARCHAR(255) NULL,
    created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_journal_biz_date (business_id, voucher_date),
    INDEX idx_journal_ref (business_id, reference_type, reference_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS journal_lines (
    id VARCHAR(255) PRIMARY KEY,
    journal_id VARCHAR(255) NOT NULL,
    account_id VARCHAR(255) NOT NULL,
    debit DECIMAL(12,2) NOT NULL DEFAULT 0,
    credit DECIMAL(12,2) NOT NULL DEFAULT 0,
    business_id VARCHAR(255) NOT NULL,
    INDEX idx_jline_journal (journal_id),
    INDEX idx_jline_account (business_id, account_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS expenses (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    expense_number VARCHAR(32) NOT NULL,
    expense_date DATE NOT NULL,
    category VARCHAR(64) NOT NULL,
    account_code VARCHAR(16) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    gst DECIMAL(12,2) NOT NULL DEFAULT 0,
    payment_method VARCHAR(32) NOT NULL DEFAULT 'cash',
    notes TEXT NULL,
    created_by VARCHAR(255) NULL,
    created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_exp_biz_date (business_id, expense_date)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS platform_admins (
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    mobile VARCHAR(32) NULL,
    designation VARCHAR(80) NULL,
    company VARCHAR(120) NULL,
    address VARCHAR(500) NULL,
    city VARCHAR(80) NULL,
    district VARCHAR(80) NULL,
    state VARCHAR(64) NULL,
    timezone VARCHAR(64) NULL,
    locale VARCHAR(16) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  )`);
  await addColumn("platform_admins", "mobile", "VARCHAR(32) NULL");
  await addColumn("platform_admins", "designation", "VARCHAR(80) NULL");
  await addColumn("platform_admins", "company", "VARCHAR(120) NULL");
  await addColumn("platform_admins", "address", "VARCHAR(500) NULL");
  await addColumn("platform_admins", "city", "VARCHAR(80) NULL");
  await addColumn("platform_admins", "district", "VARCHAR(80) NULL");
  await addColumn("platform_admins", "state", "VARCHAR(64) NULL");
  await addColumn("platform_admins", "timezone", "VARCHAR(64) NULL");
  await addColumn("platform_admins", "locale", "VARCHAR(16) NULL");

  await create(`CREATE TABLE IF NOT EXISTS platform_sessions (
    id VARCHAR(255) PRIMARY KEY,
    admin_id VARCHAR(255) NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    ip VARCHAR(64) NULL,
    user_agent VARCHAR(255) NULL,
    expires_at TIMESTAMP(3) NOT NULL,
    revoked_at TIMESTAMP(3) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS subscription_plans (
    id VARCHAR(255) PRIMARY KEY,
    code VARCHAR(32) NOT NULL UNIQUE,
    name VARCHAR(64) NOT NULL,
    max_branches INT NOT NULL DEFAULT 1,
    max_users INT NOT NULL DEFAULT 3,
    max_devices INT NOT NULL DEFAULT 2,
    max_products INT NOT NULL DEFAULT 500,
    max_invoices INT NOT NULL DEFAULT 1000,
    fee_monthly DECIMAL(12,2) NOT NULL DEFAULT 0,
    features_json TEXT NULL,
    active TINYINT NOT NULL DEFAULT 1,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  )`);
  await addColumn("subscription_plans", "fee_monthly", "DECIMAL(12,2) NOT NULL DEFAULT 0");

  await create(`CREATE TABLE IF NOT EXISTS branches (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    address TEXT NULL,
    phone VARCHAR(32) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS pos_devices (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    branch_id VARCHAR(255) NULL,
    name VARCHAR(255) NOT NULL,
    code VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    last_seen TIMESTAMP(3) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX (business_id),
    INDEX (branch_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS branch_stocks (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    branch_id VARCHAR(255) NOT NULL,
    item_id VARCHAR(255) NOT NULL,
    stock_gm DECIMAL(14,3) NOT NULL DEFAULT 0,
    UNIQUE KEY uniq_branch_item (branch_id, item_id),
    INDEX (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS stock_movements (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    branch_id VARCHAR(255) NULL,
    item_id VARCHAR(255) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    quantity_gm DECIMAL(14,3) NOT NULL,
    note VARCHAR(255) NULL,
    created_by VARCHAR(255) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX (business_id),
    INDEX (item_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS kitchen_tickets (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    table_no VARCHAR(64) NULL,
    kind VARCHAR(16) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'new',
    notes VARCHAR(250) NULL,
    lines_json MEDIUMTEXT NULL,
    qr_order_id VARCHAR(255) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NULL,
    INDEX (business_id),
    INDEX (business_id, status)
  )`);
  await addColumn("kitchen_tickets", "notes", "VARCHAR(250) NULL");
  await addColumn("kitchen_tickets", "lines_json", "MEDIUMTEXT NULL");
  await addColumn("kitchen_tickets", "qr_order_id", "VARCHAR(255) NULL");
  await addColumn("kitchen_tickets", "kot_number", "VARCHAR(32) NULL");
  for (const col of ["accepted_at", "kot_created_at", "preparing_at", "ready_at", "served_at", "completed_at", "cancelled_at", "rejected_at"]) {
    await addColumn("qr_orders", col, "TIMESTAMP(3) NULL");
  }

  await create(`CREATE TABLE IF NOT EXISTS held_bills (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    branch_id VARCHAR(255) NULL,
    user_id VARCHAR(255) NULL,
    label VARCHAR(128) NULL,
    payload_json MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NULL,
    title VARCHAR(255) NOT NULL,
    body TEXT NULL,
    image_url MEDIUMTEXT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  )`);
  await addColumn("notifications", "image_url", "MEDIUMTEXT NULL");
  await addColumn("notifications", "locale", "VARCHAR(16) NULL");

  await create(`CREATE TABLE IF NOT EXISTS alert_sends (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    item_id VARCHAR(255) NOT NULL DEFAULT '',
    send_day DATE NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uniq_alert_send (business_id, kind, item_id, send_day)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS alert_delivery_logs (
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
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_adl_created (created_at),
    INDEX idx_adl_channel (channel),
    INDEX idx_adl_biz (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS signup_whatsapp_alerts (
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

  await create(`CREATE TABLE IF NOT EXISTS due_whatsapp_reminders (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    customer_id VARCHAR(255) NOT NULL,
    order_id VARCHAR(255) NOT NULL DEFAULT '',
    invoice_number VARCHAR(255) NOT NULL DEFAULT '',
    recipient VARCHAR(32) NOT NULL DEFAULT '',
    outstanding DECIMAL(12,2) NOT NULL DEFAULT 0,
    message TEXT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'pending',
    provider_message_id VARCHAR(128) NULL,
    error VARCHAR(255) NULL,
    http_status INT NULL,
    attempts INT NOT NULL DEFAULT 0,
    dedupe_key VARCHAR(191) NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    sent_at TIMESTAMP(3) NULL,
    INDEX idx_due_wa_biz (business_id, created_at),
    INDEX idx_due_wa_key (business_id, dedupe_key)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS business_subscription_events (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    action VARCHAR(32) NOT NULL,
    status VARCHAR(32) NULL,
    plan_id VARCHAR(255) NULL,
    expires_at DATE NULL,
    note VARCHAR(255) NULL,
    actor_email VARCHAR(255) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_bse_biz (business_id, created_at)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS platform_settings (
    setting_key VARCHAR(64) PRIMARY KEY,
    setting_value TEXT NULL,
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS promo_offers (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    name VARCHAR(180) NOT NULL,
    offer_type VARCHAR(32) NOT NULL DEFAULT 'product',
    description TEXT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'draft',
    start_date DATE NULL,
    end_date DATE NULL,
    start_time VARCHAR(8) NULL,
    end_time VARCHAR(8) NULL,
    days_of_week VARCHAR(32) NULL,
    min_qty DECIMAL(12,2) NULL,
    max_qty DECIMAL(12,2) NULL,
    min_spend DECIMAL(12,2) NULL,
    discount_type VARCHAR(16) NOT NULL DEFAULT 'pct',
    discount_value DECIMAL(12,2) NOT NULL DEFAULT 0,
    offer_price DECIMAL(12,2) NULL,
    usage_limit INT NULL,
    used_count INT NOT NULL DEFAULT 0,
    customer_eligibility VARCHAR(32) NOT NULL DEFAULT 'all',
    branch_id VARCHAR(255) NULL,
    stacking VARCHAR(24) NOT NULL DEFAULT 'stack',
    priority INT NOT NULL DEFAULT 50,
    loyalty_multiplier DECIMAL(6,2) NOT NULL DEFAULT 1,
    conditions_json TEXT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX idx_promo_biz (business_id),
    INDEX idx_promo_status (business_id, status)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS promo_offer_redemptions (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    offer_id VARCHAR(255) NOT NULL,
    order_id VARCHAR(255) NULL,
    customer_id VARCHAR(255) NULL,
    discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    bill_total DECIMAL(12,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_por_offer (offer_id),
    INDEX idx_por_biz (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS promo_settings (
    business_id VARCHAR(255) PRIMARY KEY,
    stacking VARCHAR(24) NOT NULL DEFAULT 'product_and_bill',
    allow_loyalty TINYINT(1) NOT NULL DEFAULT 1,
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS combo_offers (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    name VARCHAR(180) NOT NULL,
    item_a_id VARCHAR(255) NOT NULL,
    item_b_id VARCHAR(255) NOT NULL,
    discount_type VARCHAR(8) NOT NULL DEFAULT 'pct',
    discount_value DECIMAL(12,2) NOT NULL DEFAULT 8,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_combo_biz (business_id)
  )`);

  await create(`CREATE TABLE IF NOT EXISTS account_managers (
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    mobile VARCHAR(32) NULL,
    email VARCHAR(255) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    notes VARCHAR(255) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX (status)
  )`);

  await query(
    `INSERT INTO platform_settings (setting_key, setting_value) VALUES ('support_phone', '')
     ON DUPLICATE KEY UPDATE setting_key = setting_key`,
  );
  await query(
    `INSERT INTO platform_settings (setting_key, setting_value) VALUES ('support_email', '')
     ON DUPLICATE KEY UPDATE setting_key = setting_key`,
  );

  await seedPlans();
  const { ensureAlertSettings } = await import("./alerts.js");
  await ensureAlertSettings();
  try {
    const { ensureAnalyticsSchema } = await import("./analytics.js");
    await ensureAnalyticsSchema();
  } catch {
    /* analytics tables optional during early setup */
  }
  try {
    const { ensureSeoSchema } = await import("./seo.js");
    await ensureSeoSchema();
  } catch {
    /* seo tables optional during early setup */
  }
  try {
    const { ensureLoginPageSchema } = await import("./login-page.js");
    await ensureLoginPageSchema();
  } catch {
    /* login page tables optional during early setup */
  }
  try {
    const { ensureAdvancedSchema } = await import("./advanced.js");
    await ensureAdvancedSchema();
  } catch {
    /* advanced tables optional during early setup */
  }
  await addColumn("customers", "whatsapp_consent", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("customers", "whatsapp_opt_out", "TINYINT(1) NOT NULL DEFAULT 0");
  await create(`CREATE TABLE IF NOT EXISTS automation_jobs (
    job_key VARCHAR(32) PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    schedule VARCHAR(64) NOT NULL,
    enabled TINYINT NOT NULL DEFAULT 0,
    channels VARCHAR(32) NOT NULL DEFAULT 'whatsapp,in_app',
    last_run_at DATETIME NULL,
    last_status VARCHAR(16) NOT NULL DEFAULT 'pending',
    last_error VARCHAR(255) NOT NULL DEFAULT '',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  await create(`CREATE TABLE IF NOT EXISTS automation_runs (
    id VARCHAR(64) PRIMARY KEY,
    job_key VARCHAR(32) NOT NULL,
    started_at DATETIME NOT NULL,
    finished_at DATETIME NULL,
    status VARCHAR(16) NOT NULL,
    enqueued INT NOT NULL DEFAULT 0,
    sent INT NOT NULL DEFAULT 0,
    failed INT NOT NULL DEFAULT 0,
    error VARCHAR(255) NOT NULL DEFAULT '',
    INDEX (job_key, started_at)
  )`);
  await create(`CREATE TABLE IF NOT EXISTS automation_queue (
    id VARCHAR(64) PRIMARY KEY,
    job_key VARCHAR(32) NOT NULL,
    business_id VARCHAR(64) NOT NULL,
    idempotency_key VARCHAR(191) NOT NULL,
    channel VARCHAR(16) NOT NULL,
    recipient VARCHAR(32) NOT NULL DEFAULT '',
    title VARCHAR(180) NOT NULL DEFAULT '',
    body MEDIUMTEXT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'pending',
    attempts INT NOT NULL DEFAULT 0,
    next_attempt_at DATETIME NULL,
    last_error VARCHAR(255) NOT NULL DEFAULT '',
    provider_note VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at DATETIME NULL,
    UNIQUE KEY uniq_auto_msg (idempotency_key),
    INDEX idx_auto_due (status, next_attempt_at)
  )`);
  await create(`CREATE TABLE IF NOT EXISTS automation_shop (
    business_id VARCHAR(64) PRIMARY KEY,
    low_stock TINYINT NOT NULL DEFAULT 0,
    daily_sales TINYINT NOT NULL DEFAULT 0,
    collections TINYINT NOT NULL DEFAULT 0,
    overdue TINYINT NOT NULL DEFAULT 0,
    eod TINYINT NOT NULL DEFAULT 0,
    channel_whatsapp TINYINT NOT NULL DEFAULT 1,
    channel_in_app TINYINT NOT NULL DEFAULT 1,
    close_time CHAR(5) NOT NULL DEFAULT '21:00',
    report_time CHAR(5) NOT NULL DEFAULT '21:00',
    low_stock_hours INT NOT NULL DEFAULT 24,
    low_signature VARCHAR(191) NOT NULL DEFAULT '',
    low_sent_at DATETIME NULL,
    low_checked_at DATETIME NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  await ensureHotIndexes();
}

async function seedPlans() {
  const plans = [
    ["trial", "TRIAL", 1, 2, 1, 50, 100, 0],
    ["basic", "BASIC", 1, 5, 2, 500, 1000, 999],
    ["standard", "STANDARD", 3, 15, 5, 2000, 5000, 2499],
    ["premium", "PREMIUM", 10, 40, 15, 10000, 20000, 4999],
    ["enterprise", "ENTERPRISE", 100, 500, 200, 100000, 1000000, 14999],
  ];
  for (const [id, name, b, u, d, p, inv, fee] of plans) {
    await query(
      `INSERT INTO subscription_plans
         (id, code, name, max_branches, max_users, max_devices, max_products, max_invoices, fee_monthly, active)
       VALUES (?,?,?,?,?,?,?,?,?,1)
       ON DUPLICATE KEY UPDATE name=VALUES(name), max_branches=VALUES(max_branches),
         max_users=VALUES(max_users), max_devices=VALUES(max_devices),
         max_products=VALUES(max_products), max_invoices=VALUES(max_invoices),
         fee_monthly = IF(fee_monthly = 0 AND VALUES(fee_monthly) > 0, VALUES(fee_monthly), fee_monthly)`,
      [id, name, name, b, u, d, p, inv, fee],
    );
  }
}

export async function seedPlatform() {
  const masterEmail = (process.env.MASTER_ADMIN_EMAIL || "master@atavpos.local").toLowerCase();
  const masterPass = process.env.MASTER_ADMIN_PASSWORD || "Master@12345";
  const [existing] = await query("SELECT id FROM platform_admins WHERE email = ?", [masterEmail]);
  if (!existing) {
    await query(
      `INSERT INTO platform_admins (id, name, email, password_hash, status)
       VALUES (?,?,?,?, 'active')`,
      [crypto.randomUUID(), "Platform Owner", masterEmail, await hashPassword(masterPass)],
    );
  }

  const swamiId = process.env.BUSINESS_ID || "00000000-0000-4000-8000-000000000001";
  await query(
    `UPDATE businesses b
     JOIN company_settings c ON c.business_id = b.id
     SET b.name = c.name,
         b.address = COALESCE(b.address, c.address),
         b.email = COALESCE(b.email, c.email),
         b.mobile = COALESCE(b.mobile, c.phone),
         b.gstin = COALESCE(b.gstin, c.gstin),
         b.business_type = COALESCE(b.business_type, 'spice'),
         b.plan_id = COALESCE(b.plan_id, 'premium'),
         b.subscription_expires_at = COALESCE(b.subscription_expires_at, DATE_ADD(CURDATE(), INTERVAL 365 DAY)),
         b.status = COALESCE(NULLIF(b.status,''), 'active')
     WHERE b.id = ?`,
    [swamiId],
  );

  const branches = await query("SELECT id FROM branches WHERE business_id = ?", [swamiId]);
  let mainBranch = branches[0]?.id;
  if (!mainBranch) {
    mainBranch = crypto.randomUUID();
    await query(
      `INSERT INTO branches (id, business_id, name, address, status)
       VALUES (?,?,?,?, 'active')`,
      [mainBranch, swamiId, "Main Branch", "Saswad Baji Market, Purandhar, Pune 412301"],
    );
  }

  const devices = await query("SELECT id FROM pos_devices WHERE business_id = ?", [swamiId]);
  if (!devices.length) {
    await query(
      `INSERT INTO pos_devices (id, business_id, branch_id, name, code, status)
       VALUES (?,?,?,?,?, 'active')`,
      [crypto.randomUUID(), swamiId, mainBranch, "POS 01", "POS-01"],
    );
  }

  await query(
    `UPDATE staff_users SET role = 'business_admin'
     WHERE business_id = ? AND role = 'master_admin'`,
    [swamiId],
  );
  const perms = JSON.stringify(defaultPerms("business_admin"));
  await query(
    `UPDATE staff_users SET permissions_json = COALESCE(permissions_json, ?), branch_id = COALESCE(branch_id, ?)
     WHERE business_id = ?`,
    [perms, mainBranch, swamiId],
  );

  try {
  const demoBizId = "10000000-0000-4000-8000-000000000002";
  const [demo] = await query("SELECT id FROM businesses WHERE id = ?", [demoBizId]);
  if (!demo) {
    await query(
      `INSERT INTO businesses (id, code, name, status, owner_name, mobile, email, address, gstin, business_type, plan_id, subscription_expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?, DATE_ADD(CURDATE(), INTERVAL 30 DAY))`,
      [
        demoBizId,
        "DEMO002",
        "ABC Super Mart (Demo Tenant)",
        "active",
        "Demo Owner",
        "9999990002",
        "owner@abc-supermart.local",
        "Pune",
        null,
        "grocery",
        "trial",
      ],
    );
    await query(
      `INSERT INTO company_settings (id, name, address, phone, email, business_id)
       VALUES (?,?,?,?,?,?)`,
      [crypto.randomUUID(), "ABC Super Mart", "Pune", "9999990002", "owner@abc-supermart.local", demoBizId],
    );
    const demoBranch = crypto.randomUUID();
    await query(
      `INSERT INTO branches (id, business_id, name, status) VALUES (?,?,?, 'active')`,
      [demoBranch, demoBizId, "Main Branch"],
    );
    const adminId = crypto.randomUUID();
    const demoPass = process.env.DEMO_TENANT_PASSWORD || "Demo@12345";
    await query(
      `INSERT INTO staff_users (
         id, clerk_user_id, email, first_name, last_name, role, status, password_hash,
         business_id, branch_id, permissions_json, username
       ) VALUES (?,?,?,?,?,?, 'active', ?,?,?,?,?)`,
      [
        adminId,
        `local:${adminId}`,
        "admin@abc-supermart.local",
        "ABC",
        "Admin",
        "business_admin",
        await hashPassword(demoPass),
        demoBizId,
        demoBranch,
        JSON.stringify(defaultPerms("business_admin")),
        "abcadmin",
      ],
    );
    const itemId = crypto.randomUUID();
    await query(
      `INSERT INTO items (
         id, code, name, category, subcategory, base_unit, purchase_rate, retail_rate, b2b_rate,
         gst_rate, stock_gm, reorder_level_gm, status, business_id, unit, barcode
       ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?,?,?)`,
      [
        itemId,
        "GR-001",
        "Sugar",
        "Grocery",
        "Staples",
        "GM",
        40,
        48,
        44,
        5,
        500000,
        10000,
        demoBizId,
        "kg",
        "890000000001",
      ],
    );
    await query(
      `INSERT INTO customers (id, code, name, mobile, type, outstanding, business_id)
       VALUES (?,?,?,?, 'b2c', 0, ?)`,
      [crypto.randomUUID(), "CUS-001", "Walk-in", "0000000002", demoBizId],
    );
    await query(
      `INSERT INTO number_sequences (name, next_value, business_id) VALUES ('order', 10001, ?), ('customer', 2, ?), ('item', 2, ?)`,
      [demoBizId, demoBizId, demoBizId],
    );
    }
  } catch (err) {
    console.error("demo tenant seed", err.message);
  }

  const cashierEmail = "cashier@swamimasale.local";
  const [cashier] = await query("SELECT id FROM staff_users WHERE email = ?", [cashierEmail]);
  if (!cashier) {
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO staff_users (
         id, clerk_user_id, email, first_name, last_name, role, status, password_hash,
         business_id, branch_id, permissions_json, username
       ) VALUES (?,?,?,?,?,?, 'active', ?,?,?,?,?)`,
      [
        id,
        `local:${id}`,
        cashierEmail,
        "Till",
        "Cashier",
        "cashier",
        await hashPassword(process.env.CASHIER_PASSWORD || "Cashier@12345"),
        swamiId,
        mainBranch,
        JSON.stringify(defaultPerms("cashier")),
        "cashier",
      ],
    );
  }

  const stocks = await query("SELECT id FROM branch_stocks WHERE business_id = ? LIMIT 1", [swamiId]);
  if (!stocks.length) {
    const items = await query("SELECT id, stock_gm FROM items WHERE business_id = ?", [swamiId]);
    for (const item of items) {
      await query(
        `INSERT INTO branch_stocks (id, business_id, branch_id, item_id, stock_gm)
         VALUES (?,?,?,?,?)`,
        [crypto.randomUUID(), swamiId, mainBranch, item.id, item.stock_gm || 0],
      );
    }
  }
}
