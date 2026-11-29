import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function read(name) {
  return readFileSync(path.join(root, name), "utf8");
}

test("Purchases page can edit a saved bill", () => {
  const index = read("index.html");
  const app = read("js/app.js");
  const crud = read("server/crud.js");
  const accounts = read("server/accounts.js");
  const php = read("pos-crud.php");
  const core = read("pos-php-core.php");

  assert.match(index, /id="po-save"/);
  assert.match(index, /id="po-cancel-edit"/);
  assert.match(index, /id="po-supplier-name"/);
  assert.match(app, /data-edit-purchase/);
  assert.match(app, /function beginPurchaseEdit/);
  assert.match(app, /function fillPurchaseSupplierName/);
  assert.match(app, /supplier_name: \$\("po-supplier-name"\)\?\.value/);
  assert.match(app, /\/api\/purchases\/\$\{encodeURIComponent\(editingId\)\}/);
  assert.match(app, /method: editingId \? "PUT" : "POST"/);
  assert.match(crud, /app\.put\("\/api\/purchases\/:id"/);
  assert.match(crud, /function unwindPurchase/);
  assert.match(crud, /function purchaseSupplierName/);
  assert.match(crud, /function cleanSupplierInvoice/);
  assert.match(crud, /NULLIF\(\?, ''\)/);
  assert.match(crud, /Supplier bill \$\{invoiceNo\} is already saved/);
  assert.match(crud, /relaxPurchaseSupplierInvoiceKey/);
  assert.match(php, /NULLIF\(\?, ''\)/);
  assert.match(php, /pos_clean_supplier_invoice/);
  assert.match(core, /function pos_clean_supplier_invoice/);
  assert.match(core, /function pos_relax_purchase_invoice_key/);
  assert.match(core, /DROP INDEX purchases_business_supplier_invoice_unique/);
  assert.match(read("server/sync-engine.js"), /purchases_business_supplier_invoice_unique/);
  assert.match(read("server/schema.js"), /relaxPurchaseSupplierInvoiceKey/);
  assert.match(crud, /function samePurchaseLines/);
  assert.match(crud, /function renameSupplierOnPurchases/);
  assert.match(crud, /remaining_gm\) \+ 0\.0001 < Number\(row\.qty_gm\)/);
  assert.match(crud, /stock_gm = stock_gm - \?/);
  assert.match(accounts, /function reverseCreditPurchase/);
  assert.match(accounts, /payable_balance = COALESCE\(payable_balance, 0\) - \?/);
  assert.match(php, /purchases\/\(\[A-Za-z0-9-\]\+\)/);
  assert.match(php, /function pos_unwind_purchase/);
  assert.match(php, /function pos_purchase_supplier_name/);
  assert.match(php, /function pos_purchase_same_lines/);
  assert.match(php, /function pos_rename_supplier_on_purchases/);
  assert.match(core, /function pos_reverse_credit_purchase/);
});
