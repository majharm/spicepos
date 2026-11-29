import "../js/payment-methods.js";
import "../js/units.js";
import "../js/unit-convert.js";
import "../js/footwear.js";
import "../js/garment-purchase.js";
import "../js/garment-counter.js";
import { query, withTransaction } from "./db.js";
import { relaxPurchaseSupplierInvoiceKey } from "./schema.js";
import { clipIdempotencyKey, ensureIdempotencyTable, findIdempotent, parseIdempotentPayload, saveIdempotent } from "./idempotency.js";
import { bid, authUser } from "./context.js";
import { recordCreditPurchase, reverseCreditPurchase, reverseCreditSale, recomputeCustomerOutstanding, settleCustomerInvoice, invoiceOpenDueByCustomer, hydrateCustomerOutstandingRows, persistHydratedOutstanding, collectOrderPayment } from "./accounts.js";
import { postPurchaseJournal, deleteJournalRef } from "./accounting.js";
import { audit } from "./audit.js";
import { onItemSaved, onPurchaseLineSaved, pharmacyLineSnapshot, computeSaleLine, saleStockQty, persistSaleLineNote, persistPrintSaleLine, reverseLoyaltyOnSale, applyLoyaltyOnSale, assertApparelSaleStock } from "./advanced.js";
import {
  decodeImportUpload,
  itemBodyFromImportRow,
  itemImportTemplateXml,
  mapItemImportRows,
  parseItemImportGrid,
} from "./item-import.js";

const POSUnits = globalThis.POSUnits;
const POSUnitConvert = globalThis.POSUnitConvert;
const POSFootwear = globalThis.POSFootwear;
const POSGarmentPurchase = globalThis.POSGarmentPurchase;
const POSGarmentCounter = globalThis.POSGarmentCounter;

function rate4(n) {
  return POSUnits?.roundRate8 ? POSUnits.roundRate8(n) : Math.round((Number(n) || 0) * 1e8) / 1e8;
}

function itemStatus(raw) {
  return String(raw || "active").toLowerCase() === "inactive" ? "inactive" : "active";
}

export function itemBillName(item) {
  return POSFootwear.billName(item);
}

export async function stampSaleLineVariant(conn, lineId, item) {
  const size = POSGarmentPurchase?.normalizeSize?.(item?.size) || String(item?.size || "").trim();
  const color = String(item?.color || "").trim();
  if (!lineId || (!size && !color)) return;
  try {
    await conn.query("UPDATE sales_order_lines SET size=?, color=? WHERE id=?", [size || null, color || null, lineId]);
  } catch {
    /* optional columns */
  }
}

function apparelVariantMatrix(biz, body) {
  if (!POSFootwear?.isApparelShop?.(biz)) return null;
  if (!Array.isArray(body?.variants) || !body.variants.length) return null;
  return POSGarmentCounter.normalizeVariants(body.variants);
}

async function insertApparelVariant(conn, biz, body, variant, imageUrl) {
  const n = await nextSeq(conn, "item", 7);
  const prefix = POSFootwear.itemPrefix(biz || {});
  const code = variant.code || `${prefix}-${String(n).padStart(3, "0")}`;
  const id = crypto.randomUUID();
  const wearer = POSFootwear.fieldsFromBody(body).wearer_type;
  const unit = itemUnit(body.base_unit || body.unit || POSFootwear.defaultUnit(biz || {}));
  const retail = variant.retail_rate == null ? rate4(body.retail_rate) : rate4(variant.retail_rate);
  const b2b = rate4(body.b2b_rate || retail);
  await conn.query(
    `INSERT INTO items (
       id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit,
       purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, image_url, stock_gm,
       reorder_level_gm, status, business_id
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      code,
      String(body.name).trim(),
      body.local_name || null,
      body.category || POSFootwear.defaultCategory(biz || {}),
      body.subcategory || null,
      variant.color || null,
      variant.size,
      wearer,
      unit,
      rate4(body.purchase_rate),
      retail,
      b2b,
      Number(body.gst_rate) || 5,
      String(body.hsn || "").trim() || null,
      imageUrl === undefined || imageUrl === "" ? null : imageUrl,
      Number(variant.stock_gm) || 0,
      Number(body.reorder_level_gm) || 0,
      itemStatus(body.status),
      bid(),
    ],
  );
  try {
    await conn.query("UPDATE items SET unit=? WHERE id=?", [unit, id]);
  } catch {
    /* optional */
  }
  await stampColorImage(conn, id, variant.color_image);
  await onItemSaved(conn, bid(), id, {
    ...body,
    barcode: variant.barcode || "",
    size: variant.size,
    color: variant.color,
    barcode_qty: 0,
    barcodes: [],
    barcode_list: [],
  });
  const [rows] = await conn.query("SELECT * FROM items WHERE id=?", [id]);
  return rows[0];
}

async function updateApparelVariant(conn, biz, existing, body, variant, imageUrl) {
  const wearer = POSFootwear.fieldsFromBody(body).wearer_type;
  const unit = itemUnit(body.base_unit || body.unit || existing.base_unit || existing.unit);
  const retail = variant.retail_rate == null ? rate4(body.retail_rate) : rate4(variant.retail_rate);
  const b2b = rate4(body.b2b_rate || retail);
  const params = [
    String(body.name || existing.name).trim(),
    body.local_name || body.generic_name || null,
    body.category || POSFootwear.defaultCategory(biz || {}),
    body.subcategory || null,
    variant.color || null,
    variant.size,
    wearer,
    unit,
    rate4(body.purchase_rate),
    retail,
    b2b,
    Number(body.gst_rate) || 5,
    String(body.hsn || "").trim() || null,
    Number(variant.stock_gm) || 0,
    Number(body.reorder_level_gm) || Number(existing.reorder_level_gm) || 0,
    itemStatus(body.status),
  ];
  let imageSql = "";
  if (imageUrl !== undefined) {
    imageSql = ", image_url=?";
    params.push(imageUrl === "" ? null : imageUrl);
  }
  params.push(existing.id, bid());
  await conn.query(
    `UPDATE items SET
       name=?, local_name=?, category=?, subcategory=?, color=?, size=?, wearer_type=?, base_unit=?,
       purchase_rate=?, retail_rate=?, b2b_rate=?, gst_rate=?, hsn=?,
       stock_gm=?, reorder_level_gm=?, status=?${imageSql}
     WHERE id=? AND business_id=?`,
    params,
  );
  try {
    await conn.query("UPDATE items SET unit=? WHERE id=?", [unit, existing.id]);
  } catch {
    /* optional */
  }
  await stampColorImage(conn, existing.id, variant.color_image);
  await onItemSaved(conn, bid(), existing.id, {
    ...body,
    barcode: variant.barcode || "",
    size: variant.size,
    color: variant.color,
    barcode_qty: 0,
    barcodes: [],
    barcode_list: [],
  });
  const [rows] = await conn.query("SELECT * FROM items WHERE id=?", [existing.id]);
  return rows[0];
}

async function saveApparelVariantMatrix(conn, biz, anchorId, body, matrix, imageUrl) {
  let anchor = null;
  if (anchorId) {
    const [rows] = await conn.query("SELECT * FROM items WHERE id=? AND business_id=?", [anchorId, bid()]);
    anchor = rows[0] || null;
    if (!anchor) throw new Error("Item not found");
  }
  const oldName = anchor?.name || String(body.name || "").trim();
  const oldWearer = anchor?.wearer_type || "";
  const [family] = anchor
    ? await conn.query(
        `SELECT * FROM items WHERE business_id=? AND name=? AND COALESCE(wearer_type,'')=?`,
        [bid(), oldName, oldWearer || ""],
      )
    : [[]];
  const byId = new Map((family || []).map((row) => [row.id, row]));
  const kept = new Set();
  const saved = [];
  for (const variant of matrix) {
    let existing = variant.id && byId.has(variant.id) ? byId.get(variant.id) : null;
    if (!existing) {
      existing = (family || []).find(
        (row) =>
          (POSGarmentPurchase?.sizesEqual?.(row.size, variant.size) || garmentSizeOf(row) === variant.size) &&
          String(row.color || "").trim().toLowerCase() === String(variant.color || "").trim().toLowerCase(),
      ) || null;
    }
    const row = existing
      ? await updateApparelVariant(conn, biz, existing, body, variant, imageUrl)
      : await insertApparelVariant(conn, biz, body, variant, imageUrl);
    if (row?.id) {
      kept.add(row.id);
      saved.push(row);
    }
  }
  for (const row of family || []) {
    if (!kept.has(row.id)) {
      await conn.query("UPDATE items SET status='inactive' WHERE id=? AND business_id=?", [row.id, bid()]);
    }
  }
  return saved;
}

export function itemUnit(item) {
  if (item == null) return POSUnits.normalize("GM");
  if (typeof item === "string") return POSUnits.normalize(item);
  return POSUnits.normalize(item.base_unit || item.unit);
}

export function lineAmount(quantityGm, ratePerKg, unitOrItem) {
  const code = itemUnit(unitOrItem);
  const t = POSUnits.typeOf(code);
  const known = t.code === code;
  if (!known || t.family === "count") return (Number(quantityGm) || 0) * (Number(ratePerKg) || 0);
  return POSUnits.lineAmount(quantityGm, ratePerKg, code);
}

export function round2(n) {
  return Math.round((Number(n) || 0) * 1e8) / 1e8;
}

function spreadPurchaseDiscount(rows, parent, discount) {
  let left = Math.max(0, Number(discount) || 0);
  for (const row of rows) {
    const gross = Math.max(0, lineAmount(row.quantity_gm, row.rate_per_kg, parent));
    const take = Math.min(left, gross);
    row.discount = take;
    left -= take;
  }
  return rows;
}

function placePurchaseFreeQty(rows, freeQty) {
  const free = Math.max(0, Number(freeQty) || 0);
  rows.forEach((row, index) => {
    row.free_qty = index === 0 ? free : 0;
  });
  return rows;
}

function garmentSizeOf(item) {
  return POSGarmentPurchase?.normalizeSize?.(item?.size) || String(item?.size || "").trim();
}

async function stampColorImage(conn, id, image) {
  const value = String(image || "").trim();
  if (!id || !value || value.length > 400000) return;
  if (!/^(#(?:[0-9a-f]{3}|[0-9a-f]{6})|https?:\/\/|data:image\/)/i.test(value)) return;
  try {
    await conn.query("UPDATE items SET color_image=? WHERE id=? AND business_id=?", [value, id, bid()]);
  } catch {
    /* optional column */
  }
}

async function findOrCreateSizeVariant(conn, parent, size, biz, color) {
  const want = POSGarmentPurchase?.normalizeSize?.(size) || String(size || "").trim();
  if (!want) throw new Error("Size is required");
  const wantColor = color === undefined
    ? String(parent.color || "")
    : (POSGarmentPurchase?.normalizeColor?.(color) || String(color || "").trim());
  const [rows] = await conn.query(
    `SELECT * FROM items
     WHERE business_id = ? AND name = ?
       AND COALESCE(color,'') = ? AND COALESCE(wearer_type,'') = ?`,
    [bid(), parent.name, wantColor, parent.wearer_type || ""],
  );
  const match = (rows || []).find((row) => POSGarmentPurchase?.sizesEqual?.(row.size, want) || garmentSizeOf(row) === want);
  if (match) return match;
  const siblingImage = (rows || []).map((row) => String(row.color_image || "").trim()).find(Boolean) || "";
  const parentColor = POSGarmentPurchase?.normalizeColor?.(parent.color) || String(parent.color || "").trim();
  const sameColor = color === undefined || parentColor.toLowerCase() === String(wantColor || "").toLowerCase();
  const n = await nextSeq(conn, "item", 7);
  const prefix = POSFootwear.itemPrefix(biz || {});
  const id = crypto.randomUUID();
  const code = `${prefix}-${String(n).padStart(3, "0")}`;
  await conn.query(
    `INSERT INTO items (
       id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit,
       purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, image_url, stock_gm,
       reorder_level_gm, status, business_id
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      code,
      parent.name,
      parent.local_name || null,
      parent.category || POSFootwear.defaultCategory(biz || {}),
      parent.subcategory || null,
      wantColor || null,
      want,
      parent.wearer_type || null,
      itemUnit(parent),
      rate4(parent.purchase_rate),
      rate4(parent.retail_rate),
      rate4(parent.b2b_rate),
      Number(parent.gst_rate) || 5,
      parent.hsn || null,
      parent.image_url || null,
      0,
      Number(parent.reorder_level_gm) || 0,
      itemStatus(parent.status),
      bid(),
    ],
  );
  try {
    await conn.query("UPDATE items SET unit=?, brand=?, brand_id=?, mrp=? WHERE id=? AND business_id=?", [
      parent.unit || parent.base_unit || null,
      parent.brand || null,
      parent.brand_id || null,
      parent.mrp ?? parent.retail_rate ?? null,
      id,
      bid(),
    ]);
  } catch {
    /* optional columns */
  }
  await stampColorImage(conn, id, siblingImage || (sameColor ? parent.color_image : ""));
  const styleTracked = Number(parent.barcode_tracked) === 1 || (rows || []).some((row) => Number(row.barcode_tracked) === 1);
  await onItemSaved(conn, bid(), id, {
    size: want,
    color: wantColor,
    wearer_type: parent.wearer_type,
    mrp: parent.mrp,
    brand: parent.brand,
    brand_id: parent.brand_id,
    min_billing_qty: parent.min_billing_qty,
    custom_unit: parent.custom_unit,
    barcode_tracked: styleTracked ? 1 : 0,
  });
  const [created] = await conn.query("SELECT * FROM items WHERE id = ?", [id]);
  return created[0];
}

export async function expandGarmentPurchaseLines(conn, lines, biz) {
  const apparel = Boolean(POSFootwear?.isApparelShop?.(biz));
  const out = [];
  for (const line of lines || []) {
    const matrix = line.color_size_qtys || line.colorSizeQtys;
    if (apparel && matrix && typeof matrix === "object" && !Array.isArray(matrix)) {
      const [itemRows] = await conn.query("SELECT * FROM items WHERE id = ? AND business_id = ?", [line.item_id, bid()]);
      const parent = itemRows[0];
      if (!parent) throw new Error("Unknown item");
      let any = false;
      const made = [];
      for (const [colorName, sizeQtys] of Object.entries(matrix)) {
        const color = POSGarmentPurchase?.normalizeColor?.(colorName) || String(colorName || "").trim();
        const planned = POSGarmentPurchase.planSizeLines(sizeQtys, {
          rate: line.rate_per_kg,
          generate_barcodes: line.generate_barcodes ?? line.generateBarcodes,
          barcodes_by_size: POSGarmentPurchase.barcodesForColor?.(line.barcodes_by_variant || line.barcodesByVariant, color) || {},
          allow_empty_barcodes: line.allow_empty_barcodes ?? line.allowEmptyBarcodes ?? true,
        });
        for (const row of planned) {
          any = true;
          const item = await findOrCreateSizeVariant(conn, parent, row.size, biz, color);
          made.push({
            ...line,
            item_id: item.id,
            quantity_gm: row.qty,
            rate_per_kg: row.rate ?? line.rate_per_kg,
            barcodes: row.barcodes,
            generate_barcodes: row.generate_barcodes,
            allow_empty_barcodes: row.allow_empty_barcodes,
            size: row.size,
            color,
            discount: 0,
          });
        }
      }
      if (!any) throw new Error(`${parent.name}: enter colour and size quantity`);
      out.push(...placePurchaseFreeQty(spreadPurchaseDiscount(made, parent, line.discount), line.free_qty));
      continue;
    }
    const sizeQtys = line.size_qtys || line.sizeQtys;
    if (!apparel || !sizeQtys || typeof sizeQtys !== "object" || Array.isArray(sizeQtys)) {
      out.push(line);
      continue;
    }
    const [itemRows] = await conn.query("SELECT * FROM items WHERE id = ? AND business_id = ?", [line.item_id, bid()]);
    const parent = itemRows[0];
    if (!parent) throw new Error("Unknown item");
    const planned = POSGarmentPurchase.planSizeLines(sizeQtys, {
      rate: line.rate_per_kg,
      generate_barcodes: line.generate_barcodes ?? line.generateBarcodes,
      barcodes_by_size: line.barcodes_by_size || line.barcodesBySize,
      allow_empty_barcodes: line.allow_empty_barcodes ?? line.allowEmptyBarcodes ?? true,
    });
    if (!planned.length) throw new Error(`${parent.name}: enter size-wise quantity`);
    const made = [];
    for (const row of planned) {
      const item = await findOrCreateSizeVariant(conn, parent, row.size, biz);
      made.push({
        ...line,
        item_id: item.id,
        quantity_gm: row.qty,
        rate_per_kg: row.rate ?? line.rate_per_kg,
        barcodes: row.barcodes,
        generate_barcodes: row.generate_barcodes,
        allow_empty_barcodes: row.allow_empty_barcodes,
        size: row.size,
        color: parent.color || "",
        discount: 0,
      });
    }
    out.push(...placePurchaseFreeQty(spreadPurchaseDiscount(made, parent, line.discount), line.free_qty));
  }
  if (!out.length) throw new Error("Enter at least one product with size-wise quantity");
  return out;
}

function itemImageFromBody(b) {
  if (!Object.prototype.hasOwnProperty.call(b || {}, "image_url")) return undefined;
  const img = b.image_url ? String(b.image_url) : "";
  if (img && !img.startsWith("data:image/")) {
    const err = new Error("Item image must be an uploaded image");
    err.status = 400;
    throw err;
  }
  if (img && img.length > 6_000_000) {
    const err = new Error("Item image is too large");
    err.status = 400;
    throw err;
  }
  return img || null;
}

export async function nextSeq(conn, name, start) {
  const [rows] = await conn.query(
    "SELECT next_value FROM number_sequences WHERE name = ? AND business_id = ? FOR UPDATE",
    [name, bid()],
  );
  const next = rows[0] ? Number(rows[0].next_value) : start;
  if (rows[0]) {
    await conn.query(
      "UPDATE number_sequences SET next_value = ? WHERE name = ? AND business_id = ?",
      [next + 1, name, bid()],
    );
  } else {
    await conn.query(
      "INSERT INTO number_sequences (name, next_value, business_id) VALUES (?,?,?)",
      [name, next + 1, bid()],
    );
  }
  return next;
}

function normalizePackItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((row) => ({
      item_id: String(row.item_id || "").trim(),
      quantity_gm: Number(row.quantity_gm || 0),
    }))
    .filter((row) => row.item_id && row.quantity_gm > 0);
}

async function insertPackLines(conn, packId, items) {
  let sort = 1;
  for (const row of items) {
    const [itemRows] = await conn.query("SELECT * FROM items WHERE id = ? AND business_id = ?", [row.item_id, bid()]);
    const item = itemRows[0];
    if (!item) throw new Error("Unknown item in pack");
    await conn.query(
      `INSERT INTO pack_items (
         id, pack_id, item_id, quantity_gm, retail_rate, b2b_rate, sort_order, business_id
       ) VALUES (?,?,?,?,?,?,?,?)`,
      [
        crypto.randomUUID(),
        packId,
        item.id,
        Number(row.quantity_gm),
        Number(item.retail_rate),
        Number(item.b2b_rate),
        sort++,
        bid(),
      ],
    );
  }
}

async function findItemForImport(conn, businessId, row) {
  const code = String(row.code || "").trim();
  if (code) {
    const [rows] = await conn.query("SELECT * FROM items WHERE business_id=? AND code=? LIMIT 1", [businessId, code]);
    if (rows[0]) return rows[0];
  }
  const barcode = String(row.barcode || "").trim();
  if (!barcode) return null;
  const [byItem] = await conn.query("SELECT * FROM items WHERE business_id=? AND barcode=? LIMIT 1", [businessId, barcode]);
  if (byItem[0]) return byItem[0];
  try {
    const [byBc] = await conn.query(
      `SELECT i.* FROM item_barcodes b JOIN items i ON i.id=b.item_id
       WHERE b.business_id=? AND b.barcode=? LIMIT 1`,
      [businessId, barcode],
    );
    if (byBc[0]) return byBc[0];
  } catch {
    /* item_barcodes optional */
  }
  return null;
}

async function insertImportedItem(conn, biz, body) {
  const n = await nextSeq(conn, "item", 7);
  const variants = POSFootwear.fieldsFromBody(body);
  const prefix = POSFootwear.itemPrefix(biz || {});
  const code = body.code || `${prefix}-${String(n).padStart(3, "0")}`;
  const id = crypto.randomUUID();
  await conn.query(
    `INSERT INTO items (
       id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit,
       purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, image_url, stock_gm,
       reorder_level_gm, status, business_id
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      code,
      String(body.name).trim(),
      body.local_name || null,
      body.category || POSFootwear.defaultCategory(biz || {}),
      body.subcategory || null,
      variants.color,
      variants.size,
      variants.wearer_type,
      itemUnit(body.base_unit || body.unit || POSFootwear.defaultUnit(biz || {})),
      rate4(body.purchase_rate),
      rate4(body.retail_rate),
      rate4(body.b2b_rate),
      Number(body.gst_rate) || 5,
      String(body.hsn || "").trim() || null,
      null,
      Number(body.stock_gm) || 0,
      Number(body.reorder_level_gm) || 0,
      itemStatus(body.status),
      bid(),
    ],
  );
  try {
    await conn.query("UPDATE items SET unit=? WHERE id=?", [itemUnit(body.base_unit || body.unit), id]);
  } catch {
    /* optional */
  }
  await onItemSaved(conn, bid(), id, body);
  const [rows] = await conn.query("SELECT * FROM items WHERE id=?", [id]);
  return rows[0];
}

export async function seedPharmacyDemoItems() {
  const [biz] = await query("SELECT id, name, category, business_type FROM businesses WHERE id = ? LIMIT 1", [bid()]);
  const catalog = POSFootwear.demoItems(biz || {});
  if (!catalog.length) {
    const err = new Error("Demo medicines are only for Medical / Pharmacy shops");
    err.status = 400;
    throw err;
  }
  return withTransaction(async (conn) => {
    const created = [];
    const skipped = [];
    for (const body of catalog) {
      const [rows] = await conn.query("SELECT id FROM items WHERE business_id = ? AND name = ? LIMIT 1", [bid(), body.name]);
      if (rows[0]) {
        skipped.push(body.name);
        continue;
      }
      created.push(await insertImportedItem(conn, biz, body));
    }
    return { items: created, skipped, created_count: created.length };
  });
}

async function updateImportedItem(conn, existing, biz, body, row) {
  const variants = POSFootwear.fieldsFromBody({
    color: row.color !== "" ? body.color : existing.color,
    size: row.size !== "" ? body.size : existing.size,
    wearer_type: row.wearer_type !== "" ? body.wearer_type : existing.wearer_type,
  });
  const unit = row.unit ? itemUnit(body.unit) : itemUnit(existing);
  const name = row.name ? body.name : existing.name;
  const category = row.category ? body.category : existing.category;
  const subcategory = row.subcategory !== "" && row.subcategory != null ? body.subcategory : existing.subcategory;
  const hsn = row.hsn !== "" && row.hsn != null ? body.hsn : existing.hsn;
  const purchase = row.purchase !== "" && row.purchase != null ? rate4(body.purchase_rate) : rate4(existing.purchase_rate);
  const retail = row.retail !== "" && row.retail != null ? rate4(body.retail_rate) : rate4(existing.retail_rate);
  const b2b = row.b2b !== "" && row.b2b != null ? rate4(body.b2b_rate) : rate4(existing.b2b_rate);
  const gst = row.gst !== "" && row.gst != null ? Number(body.gst_rate) || 5 : Number(existing.gst_rate) || 5;
  const stock = Object.prototype.hasOwnProperty.call(body, "stock_gm") ? Number(body.stock_gm) || 0 : Number(existing.stock_gm) || 0;
  await conn.query(
    `UPDATE items SET
       name=?, category=?, subcategory=?, color=?, size=?, wearer_type=?, base_unit=?,
       purchase_rate=?, retail_rate=?, b2b_rate=?, gst_rate=?, hsn=?, stock_gm=?
     WHERE id=? AND business_id=?`,
    [
      name,
      category || POSFootwear.defaultCategory(biz || {}),
      subcategory || null,
      variants.color,
      variants.size,
      variants.wearer_type,
      unit,
      purchase,
      retail,
      b2b,
      gst,
      String(hsn || "").trim() || null,
      stock,
      existing.id,
      bid(),
    ],
  );
  try {
    await conn.query("UPDATE items SET unit=? WHERE id=?", [unit, existing.id]);
  } catch {
    /* optional */
  }
  await onItemSaved(conn, bid(), existing.id, body);
  const [rows] = await conn.query("SELECT * FROM items WHERE id=?", [existing.id]);
  return rows[0];
}

export async function importShopItems(payload) {
  const decoded = decodeImportUpload(payload);
  const grid = decoded.rows ? decoded.rows : parseItemImportGrid(decoded.buf, decoded.filename);
  const mapped = mapItemImportRows(grid);
  const [bizRows] = await query("SELECT category, business_type FROM businesses WHERE id=?", [bid()]);
  const biz = bizRows[0] || {};
  const created = [];
  const updated = [];
  const errors = [];
  for (const row of mapped) {
    const line = row._line || "";
    try {
      if (!String(row.name || "").trim() && !String(row.code || "").trim()) continue;
      const body = itemBodyFromImportRow(row, biz);
      if (!body.name) throw new Error("Name is required");
      await withTransaction(async (conn) => {
        const existing = await findItemForImport(conn, bid(), row);
        if (existing) {
          updated.push((await updateImportedItem(conn, existing, biz, body, row)).code);
        } else {
          created.push((await insertImportedItem(conn, biz, body)).code);
        }
      });
    } catch (err) {
      errors.push({ line, name: row.name || row.code || "", error: String(err.message || err) });
    }
  }
  return {
    created: created.length,
    updated: updated.length,
    failed: errors.length,
    created_codes: created,
    updated_codes: updated,
    errors,
  };
}

function customerEmailField(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return { email: null };
  if (s.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    return { error: "Enter a valid email address." };
  }
  return { email: s.toLowerCase() };
}

const SUPPLIER_TYPES = new Set(["Manufacturer", "Wholesaler", "Distributor", "Trader", "Farmer", "Other"]);

function purchaseSupplierName(body, supplier) {
  const typed = String(body?.supplier_name || "").trim().slice(0, 180);
  return typed || String(supplier?.name || "").trim();
}

function cleanSupplierInvoice(raw) {
  const text = String(raw ?? "").trim();
  return text ? text.slice(0, 64) : null;
}

async function assertSupplierInvoiceFree(conn, supplierId, invoiceNo, exceptId = "") {
  if (!invoiceNo) return;
  const params = [bid(), supplierId, invoiceNo];
  let sql = "SELECT purchase_number FROM purchases WHERE business_id = ? AND supplier_id = ? AND supplier_invoice_number = ?";
  if (exceptId) {
    sql += " AND id <> ?";
    params.push(exceptId);
  }
  const [rows] = await conn.query(`${sql} LIMIT 1`, params);
  const found = rows?.[0];
  if (found) throw new Error(`Supplier bill ${invoiceNo} is already saved as ${found.purchase_number}`);
}

function purchaseLineSignature(row) {
  const qty = Math.round((Number(row.qty ?? row.quantity_gm) || 0) * 1000);
  const free = Math.round((Number(row.freeQty ?? row.free_qty) || 0) * 1000);
  const rate = Math.round((Number(row.rate ?? row.rate_per_kg) || 0) * 10000);
  const gst = Math.round((Number(row.gstRate ?? row.gst_rate) || 0) * 100);
  const discount = Math.round((Number(row.discount) || 0) * 100);
  const id = row.item?.id || row.item_id || "";
  return `${id}|${qty}|${free}|${rate}|${gst}|${discount}`;
}

function samePurchaseLines(oldLines, built, existing, subtotal, gst, total) {
  const close = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.02;
  if (!close(existing?.subtotal, subtotal) || !close(existing?.gst, gst) || !close(existing?.total, total)) return false;
  const previous = oldLines || [];
  if (previous.length !== built.length) return false;
  const left = previous.map(purchaseLineSignature).sort();
  const right = built.map(purchaseLineSignature).sort();
  return left.every((key, i) => key === right[i]);
}

async function renameSupplierOnPurchases(id, previous, next) {
  const from = String(previous || "").trim();
  const to = String(next || "").trim();
  if (!id || !from || !to || from === to) return;
  const ignore = (err) => {
    const msg = String(err?.message || err);
    if (/doesn't exist|Unknown column|Unknown table/i.test(msg)) return;
    throw err;
  };
  try {
    await query(
      "UPDATE purchases SET supplier_name = ? WHERE business_id = ? AND supplier_id = ? AND supplier_name = ?",
      [to, bid(), id, from],
    );
  } catch (err) {
    ignore(err);
  }
  try {
    await query(
      "UPDATE account_ledger SET party_name = ? WHERE business_id = ? AND party_type = 'supplier' AND party_id = ? AND party_name = ?",
      [to, bid(), id, from],
    );
  } catch (err) {
    ignore(err);
  }
}

function supplierWriteFields(body) {
  const name = String(body?.name || "").trim().slice(0, 180);
  if (!name) return { error: "Supplier name is required" };
  const emailRaw = String(body?.email || "").trim();
  if (emailRaw && (emailRaw.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw))) {
    return { error: "Enter a valid email address." };
  }
  const cut = (value, max) => {
    const text = String(value || "").trim();
    return text ? text.slice(0, max) : null;
  };
  const supplierType = String(body?.supplier_type || "").trim();
  return {
    name,
    contact_name: cut(body?.contact_name, 120),
    mobile: cut(body?.mobile, 15),
    email: emailRaw ? emailRaw.slice(0, 160).toLowerCase() : null,
    address: cut(body?.address, 500),
    city: cut(body?.city, 80),
    district: cut(body?.district, 80),
    state: cut(body?.state, 64),
    supplier_type: SUPPLIER_TYPES.has(supplierType) ? supplierType : null,
    gstin: cut(String(body?.gstin || "").toUpperCase(), 20),
  };
}

async function optionalRows(conn, sql, params) {
  try {
    const [rows] = await conn.query(sql, params);
    return rows || [];
  } catch (err) {
    const msg = String(err?.message || err);
    if (/doesn't exist|Unknown column|Unknown table|ER_NO_SUCH_TABLE|ER_BAD_FIELD/i.test(msg)) return [];
    throw err;
  }
}

async function preparePurchaseLines(conn, lines) {
  const [bizRows] = await conn.query("SELECT category, business_type, name FROM businesses WHERE id = ?", [bid()]);
  const expanded = await expandGarmentPurchaseLines(conn, lines, bizRows[0] || {});
  const built = [];
  for (const line of expanded) {
    const [itemRows] = await conn.query(
      "SELECT * FROM items WHERE id = ? AND business_id = ?",
      [line.item_id, bid()],
    );
    const item = itemRows[0];
    if (!item) throw new Error("Unknown item");
    const packed = POSUnitConvert?.resolvePurchase?.(line) || null;
    const qty = packed ? packed.stockQty : Number(line.quantity_gm);
    const billQty = packed ? packed.billQty : qty;
    const rate = rate4(line.rate_per_kg ?? item.purchase_rate);
    const fig = POSUnits.purchaseLineFigures(lineAmount(billQty, rate, item), item.gst_rate, line);
    built.push({
      item,
      qty,
      billQty,
      rate,
      amount: fig.amount,
      discount: fig.discount,
      freeQty: packed ? packed.freeStock : Math.max(0, Number(line.free_qty) || 0),
      purchaseUnit: packed?.purchaseUnit || "",
      conversion: packed?.conversion || 1,
      purchaseQty: packed?.purchaseQty ?? billQty,
      gstRate: fig.gstRate,
      gstAmount: fig.gstAmount,
      total: fig.total,
    });
  }
  const subtotal = round2(built.reduce((s, l) => s + l.amount, 0));
  const gst = round2(built.reduce((s, l) => s + l.gstAmount, 0));
  const total = round2(subtotal + gst);
  return { expanded, built, subtotal, gst, total };
}

async function insertPurchaseStock(conn, { id, purchaseNumber, supplier, built, expanded }) {
  let barcodeCount = 0;
  for (let i = 0; i < built.length; i++) {
    const line = built[i];
    const lineId = crypto.randomUUID();
    const src = expanded[i] || {};
    const size = POSGarmentPurchase?.normalizeSize?.(src.size || line.item.size) || line.item.size || null;
    const color = String(src.color || line.item.color || "").trim() || null;
    const freeQty = Math.max(0, Number(line.freeQty) || 0);
    const discount = Math.max(0, Number(line.discount) || 0);
    let storedFree = freeQty;
    try {
      await conn.query(
        `INSERT INTO purchase_lines (
           id, purchase_id, item_id, item_name, quantity_gm, rate_per_kg,
           gst_rate, amount, gst_amount, total_amount, discount, free_qty, business_id, size, color
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          lineId,
          id,
          line.item.id,
          itemBillName(line.item),
          line.qty,
          line.rate,
          line.gstRate,
          line.amount,
          line.gstAmount,
          line.total,
          discount,
          freeQty,
          bid(),
          size,
          color,
        ],
      );
    } catch {
      storedFree = 0;
      await conn.query(
        `INSERT INTO purchase_lines (
           id, purchase_id, item_id, item_name, quantity_gm, rate_per_kg,
           gst_rate, amount, gst_amount, total_amount, business_id
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          lineId,
          id,
          line.item.id,
          itemBillName(line.item),
          line.qty,
          line.rate,
          line.gstRate,
          line.amount,
          line.gstAmount,
          line.total,
          bid(),
        ],
      );
    }
    await conn.query(
      "UPDATE items SET stock_gm = stock_gm + ? WHERE id = ? AND business_id = ?",
      [line.qty + storedFree, line.item.id, bid()],
    );
    try {
      await conn.query(
        "UPDATE purchase_lines SET purchase_unit=?, conversion=?, purchase_qty=? WHERE id=?",
        [line.purchaseUnit || null, Number(line.conversion) || 1, Number(line.purchaseQty) || 0, lineId],
      );
    } catch {
      /* conversion columns arrive with schema */
    }
    if (POSUnitConvert?.shouldRememberPack?.(line.item, line.purchaseUnit, line.conversion)) {
      try {
        await conn.query(
          "UPDATE items SET pack_unit=?, units_per_pack=?, base_unit=? WHERE id=? AND business_id=? AND (units_per_pack IS NULL OR units_per_pack <= 1)",
          [line.purchaseUnit, Math.max(1, Math.round(Number(line.conversion) || 1)), "PCS", line.item.id, bid()],
        );
      } catch {
        /* optional pack columns */
      }
    }
    const batch = await onPurchaseLineSaved(conn, {
      businessId: bid(),
      branchId: null,
      userId: null,
      purchaseId: id,
      purchaseNumber,
      supplierId: supplier.id,
      lineId,
      item: line.item,
      qty: line.qty,
      rate: line.rate,
      barcode: src.barcode,
      barcodes: src.barcodes,
      product_barcode: src.product_barcode || src.productBarcode,
      generate_barcodes: src.generate_barcodes || src.generateBarcodes,
      allow_empty_barcodes: src.allow_empty_barcodes || src.allowEmptyBarcodes,
      batchNo: src.batch_no || src.batchNo,
      expiry: src.expiry_date || src.expiryDate,
      mrp: src.mrp,
      size,
      color,
    });
    barcodeCount += Array.isArray(batch?.barcodes)
      ? batch.barcodes.filter((r) => r.barcode).length
      : (batch?.barcode ? 1 : 0);
  }
  return barcodeCount;
}

async function unwindPurchase(conn, purchase, oldLines) {
  const batches = await optionalRows(
    conn,
    "SELECT id, qty_gm, remaining_gm FROM stock_batches WHERE business_id = ? AND purchase_id = ?",
    [bid(), purchase.id],
  );
  if (batches.some((row) => Number(row.remaining_gm) + 0.0001 < Number(row.qty_gm))) {
    throw new Error("Some of this purchase was already sold or adjusted. It cannot be edited.");
  }
  const used = await optionalRows(
    conn,
    "SELECT id FROM item_barcodes WHERE business_id = ? AND purchase_id = ? AND used_at IS NOT NULL LIMIT 1",
    [bid(), purchase.id],
  );
  if (used.length) throw new Error("Barcodes from this purchase were already used. It cannot be edited.");
  const need = new Map();
  for (const line of oldLines) {
    const qty = (Number(line.quantity_gm) || 0) + Math.max(0, Number(line.free_qty) || 0);
    if (qty === 0) continue;
    need.set(line.item_id, (need.get(line.item_id) || 0) + qty);
  }
  for (const [itemId, qty] of need) {
    const [rows] = await conn.query(
      "SELECT name, stock_gm FROM items WHERE id = ? AND business_id = ?",
      [itemId, bid()],
    );
    const item = rows[0];
    if (!item) throw new Error("Unknown item");
    if (Number(item.stock_gm) + 0.0001 < qty) {
      throw new Error(`${item.name || "Item"} no longer has this purchase on hand. It cannot be edited.`);
    }
  }
  for (const [itemId, qty] of need) {
    await conn.query(
      "UPDATE items SET stock_gm = stock_gm - ? WHERE id = ? AND business_id = ?",
      [qty, itemId, bid()],
    );
  }
  await optionalRows(conn, "DELETE FROM stock_batches WHERE business_id = ? AND purchase_id = ?", [bid(), purchase.id]);
  await optionalRows(
    conn,
    "DELETE FROM stock_movements WHERE business_id = ? AND ref_type = 'purchase' AND ref_id = ?",
    [bid(), purchase.id],
  );
  await optionalRows(conn, "DELETE FROM item_barcodes WHERE business_id = ? AND purchase_id = ?", [bid(), purchase.id]);
  await conn.query("DELETE FROM purchase_lines WHERE purchase_id = ? AND business_id = ?", [purchase.id, bid()]);
  await reverseCreditPurchase(conn, purchase);
  await deleteJournalRef(conn, "purchase", purchase.id);
}

export function registerCrud(app) {
  app.get("/api/customers", async (_req, res) => {
    try {
      const rows = await query("SELECT * FROM customers WHERE business_id = ? ORDER BY name", [bid()]);
      const dues = await invoiceOpenDueByCustomer(bid());
      const customers = hydrateCustomerOutstandingRows(rows, dues).filter(
        (c) => String(c?.status || "").toLowerCase() !== "merged" && !c?.merged_into,
      );
      void persistHydratedOutstanding(customers, rows).catch(() => {});
      res.json(customers);
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });
  app.post("/api/customers", async (req, res) => {
    const { name, business_name, mobile, type, gstin, state, credit_limit, dob, referred_by, locale, address, doctor_rx } = req.body || {};
    if (!name || !mobile) {
      res.status(400).json({ error: "Name and mobile are required" });
      return;
    }
    const emailField = customerEmailField(req.body?.email);
    if (emailField.error) {
      res.status(400).json({ error: emailField.error });
      return;
    }
    const custType = type === "b2b" ? "b2b" : "b2c";
    try {
      const { findExistingCustomer, stampCustomerNorms } = await import("./customers-dedupe.js");
      const existing = await findExistingCustomer(bid(), { name, mobile, gstin, email: emailField.email });
      if (existing && !req.body?.force) {
        res.status(409).json({
          error: "A customer with these details already exists",
          customer: existing,
          duplicate: true,
        });
        return;
      }
      const customer = await withTransaction(async (conn) => {
        const n = await nextSeq(conn, "customer", 4);
        const code = `CUS-${String(n).padStart(3, "0")}`;
        const id = crypto.randomUUID();
        await conn.query(
          `INSERT INTO customers (
             id, code, name, business_name, mobile, type, gstin, state, credit_limit, outstanding, business_id
           ) VALUES (?,?,?,?,?,?,?,?,?,0,?)`,
          [
            id,
            code,
            String(name).trim(),
            business_name || null,
            String(mobile).trim(),
            custType,
            gstin || null,
            state || null,
            Number(credit_limit) || 0,
            bid(),
          ],
        );
        try {
          await conn.query("UPDATE customers SET dob=?, referred_by=?, locale=? WHERE id=?", [
            dob || null,
            referred_by || null,
            locale || null,
            id,
          ]);
        } catch {
          try {
            await conn.query("UPDATE customers SET dob=?, referred_by=? WHERE id=?", [dob || null, referred_by || null, id]);
          } catch {
            /* optional */
          }
        }
        if (address != null && String(address).trim()) {
          try {
            await conn.query("UPDATE customers SET address=? WHERE id=?", [String(address).trim().slice(0, 500), id]);
          } catch {
            /* optional */
          }
        }
        if (doctor_rx != null && String(doctor_rx).trim()) {
          try {
            await conn.query("UPDATE customers SET doctor_rx=? WHERE id=?", [String(doctor_rx).trim().slice(0, 180), id]);
          } catch {
            /* optional */
          }
        }
        try {
          await conn.query("UPDATE customers SET email=? WHERE id=?", [emailField.email, id]);
        } catch {
          /* optional until the email column exists */
        }
        const [rows] = await conn.query("SELECT * FROM customers WHERE id = ?", [id]);
        const created = rows[0];
        await stampCustomerNorms(conn, created);
        return created;
      });
      try {
        const { noteCrmCustomer } = await import("./crm.js");
        await noteCrmCustomer(customer);
      } catch {
        /* a welcome message must not block the customer master */
      }
      res.json({ ok: true, customer });
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });

  app.put("/api/customers/:id", async (req, res) => {
    const id = String(req.params.id || "").trim();
    const { name, business_name, mobile, type, gstin, state, dob, referred_by, locale, address, doctor_rx } = req.body || {};
    if (!id) {
      res.status(400).json({ error: "Customer id is required" });
      return;
    }
    if (!name || !mobile) {
      res.status(400).json({ error: "Name and mobile are required" });
      return;
    }
    const emailField = customerEmailField(req.body?.email);
    if (emailField.error) {
      res.status(400).json({ error: emailField.error });
      return;
    }
    const custType = type === "b2b" ? "b2b" : "b2c";
    try {
      const { findExistingCustomer, stampCustomerNorms } = await import("./customers-dedupe.js");
      const existing = await findExistingCustomer(bid(), { name, mobile, gstin, email: emailField.email }, id);
      if (existing && !req.body?.force) {
        res.status(409).json({
          error: "A customer with these details already exists",
          customer: existing,
          duplicate: true,
        });
        return;
      }
      const customer = await withTransaction(async (conn) => {
        const [found] = await conn.query("SELECT id FROM customers WHERE id=? AND business_id=? LIMIT 1", [id, bid()]);
        if (!found[0]) {
          const err = new Error("Customer not found");
          err.status = 404;
          throw err;
        }
        await conn.query(
          `UPDATE customers SET name=?, business_name=?, mobile=?, type=?, gstin=?, state=? WHERE id=? AND business_id=?`,
          [String(name).trim(), business_name || null, String(mobile).trim(), custType, gstin || null, state || null, id, bid()],
        );
        try {
          await conn.query("UPDATE customers SET email=? WHERE id=? AND business_id=?", [emailField.email, id, bid()]);
        } catch {
          /* optional until the email column exists */
        }
        try {
          await conn.query("UPDATE customers SET dob=?, referred_by=?, locale=? WHERE id=?", [
            dob || null,
            referred_by || null,
            locale || null,
            id,
          ]);
        } catch {
          try {
            await conn.query("UPDATE customers SET dob=?, referred_by=? WHERE id=?", [dob || null, referred_by || null, id]);
          } catch {
            /* optional */
          }
        }
        try {
          await conn.query("UPDATE customers SET address=? WHERE id=?", [
            address ? String(address).trim().slice(0, 500) : null,
            id,
          ]);
        } catch {
          /* optional */
        }
        try {
          await conn.query("UPDATE customers SET doctor_rx=? WHERE id=?", [
            doctor_rx ? String(doctor_rx).trim().slice(0, 180) : null,
            id,
          ]);
        } catch {
          /* optional */
        }
        const [rows] = await conn.query("SELECT * FROM customers WHERE id = ?", [id]);
        const updated = rows[0];
        await stampCustomerNorms(conn, updated);
        return updated;
      });
      res.json({ ok: true, customer });
    } catch (err) {
      res.status(err.status || 500).json({ error: String(err.message) });
    }
  });

  app.get("/api/items/import/template", async (_req, res) => {
    let biz = {};
    try {
      const [rows] = await query("SELECT name, category, business_type FROM businesses WHERE id=?", [bid()]);
      biz = rows[0] || {};
    } catch {
      biz = {};
    }
    const xml = itemImportTemplateXml(biz);
    const pharm = POSFootwear.isPharmacyShop(biz);
    res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${pharm ? "pos-pharmacy-items-template.xls" : "pos-items-template.xls"}"`,
    );
    res.send(xml);
  });

  app.post("/api/items/import", async (req, res) => {
    try {
      const result = await importShopItems(req.body || {});
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: String(err.message) });
    }
  });

  app.post("/api/items/demo-seed", async (req, res) => {
    try {
      const result = await seedPharmacyDemoItems();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(err.status || 400).json({ error: String(err.message) });
    }
  });

  app.post("/api/items", async (req, res) => {
    const b = req.body || {};
    if (!b.name) {
      res.status(400).json({ error: "Item name is required" });
      return;
    }
    let imageUrl;
    try {
      imageUrl = itemImageFromBody(b);
    } catch (err) {
      res.status(err.status || 400).json({ error: String(err.message) });
      return;
    }
    try {
      const items = await withTransaction(async (conn) => {
        const [bizRows] = await conn.query("SELECT category, business_type FROM businesses WHERE id = ?", [bid()]);
        const matrix = apparelVariantMatrix(bizRows[0] || {}, b);
        if (matrix) return saveApparelVariantMatrix(conn, bizRows[0] || {}, "", b, matrix, imageUrl);
        const variants = POSFootwear.fieldsFromBody(b);
        const prefix = POSFootwear.itemPrefix(bizRows[0] || {});
        const sizesToCreate = POSFootwear.isVariantShop(bizRows[0] || {}) && variants.sizes?.length > 1 ? variants.sizes : [variants.size];
        const created = [];
        for (const sz of sizesToCreate) {
          const n = await nextSeq(conn, "item", 7);
          const code = (sizesToCreate.length === 1 && b.code) ? b.code : `${prefix}-${String(n).padStart(3, "0")}`;
          const id = crypto.randomUUID();
          await conn.query(
            `INSERT INTO items (
               id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit,
               purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, image_url, stock_gm,
               reorder_level_gm, status, business_id
             ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [
              id,
              code,
              String(b.name).trim(),
              b.local_name || null,
              b.category || POSFootwear.defaultCategory(bizRows[0] || {}),
              b.subcategory || null,
              variants.color,
              sz || null,
              variants.wearer_type,
              itemUnit(b.base_unit || b.unit || POSFootwear.defaultUnit(bizRows[0] || {})),
              rate4(b.purchase_rate),
              rate4(b.retail_rate),
              rate4(b.b2b_rate),
              Number(b.gst_rate) || 5,
              String(b.hsn || "").trim() || null,
              imageUrl === undefined ? null : imageUrl,
              Number(b.stock_gm) || 0,
              Number(b.reorder_level_gm) || 0,
              itemStatus(b.status),
              bid(),
            ],
          );
          await onItemSaved(conn, bid(), id, { ...b, size: sz });
          const [rows] = await conn.query("SELECT * FROM items WHERE id = ?", [id]);
          if (rows[0]) created.push(rows[0]);
        }
        return created;
      });
      res.json({ ok: true, item: items[0], items, created_count: items.length });
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });

  app.put("/api/items/:id", async (req, res) => {
    const b = req.body || {};
    let imageUrl;
    try {
      imageUrl = itemImageFromBody(b);
    } catch (err) {
      res.status(err.status || 400).json({ error: String(err.message) });
      return;
    }
    try {
      const [bizRows] = await query("SELECT category, business_type FROM businesses WHERE id = ?", [bid()]);
      const matrix = apparelVariantMatrix(bizRows[0] || {}, b);
      if (matrix) {
        const saved = await withTransaction((conn) => saveApparelVariantMatrix(conn, bizRows[0] || {}, req.params.id, b, matrix, imageUrl));
        const item = saved.find((row) => row.id === req.params.id) || saved[0] || null;
        res.json({ ok: true, item, items: saved, created_count: saved.length });
        return;
      }
      const variants = POSFootwear.fieldsFromBody(b);
      const [existing] = await query("SELECT reorder_level_gm FROM items WHERE id=? AND business_id=? LIMIT 1", [req.params.id, bid()]);
      const reorder = Object.prototype.hasOwnProperty.call(b, "reorder_level_gm")
        ? Number(b.reorder_level_gm) || 0
        : Number(existing?.reorder_level_gm) || 0;
      const params = [
        b.name,
        b.local_name || b.generic_name || null,
        b.category || POSFootwear.defaultCategory(bizRows[0] || {}),
        b.subcategory || null,
        variants.color,
        variants.size,
        variants.wearer_type,
        itemUnit(b.base_unit || b.unit || POSFootwear.defaultUnit(bizRows[0] || {})),
        rate4(b.purchase_rate),
        rate4(b.retail_rate),
        rate4(b.b2b_rate),
        Number(b.gst_rate) || 5,
        String(b.hsn || "").trim() || null,
        Number(b.stock_gm) || 0,
        reorder,
        itemStatus(b.status),
      ];
      let imageSql = "";
      if (imageUrl !== undefined) {
        imageSql = ", image_url=?";
        params.push(imageUrl);
      }
      params.push(req.params.id, bid());
      await query(
        `UPDATE items SET
           name=?, local_name=?, category=?, subcategory=?, color=?, size=?, wearer_type=?, base_unit=?,
           purchase_rate=?, retail_rate=?, b2b_rate=?, gst_rate=?, hsn=?,
           stock_gm=?, reorder_level_gm=?, status=?${imageSql}
         WHERE id=? AND business_id=?`,
        params,
      );
      await onItemSaved(null, bid(), req.params.id, b);
      const [item] = await query("SELECT * FROM items WHERE id = ?", [req.params.id]);
      res.json({ ok: true, item });
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });

  app.post("/api/packs", async (req, res) => {
    const name = String(req.body?.name || "").trim();
    const items = normalizePackItems(req.body?.items);
    if (!name || items.length === 0) {
      res.status(400).json({ error: "Pack name and at least one spice are required" });
      return;
    }
    try {
      const pack = await withTransaction(async (conn) => {
        const n = await nextSeq(conn, "pack", 6);
        const id = crypto.randomUUID();
        const total = items.reduce((s, i) => s + Number(i.quantity_gm || 0), 0);
        await conn.query(
          `INSERT INTO packs (id, code, name, total_quantity_gm, status, business_id)
           VALUES (?,?,?,?,'active',?)`,
          [id, `PK-${String(n).padStart(3, "0")}`, name, total, bid()],
        );
        await insertPackLines(conn, id, items);
        const [rows] = await conn.query("SELECT * FROM packs WHERE id = ?", [id]);
        return rows[0];
      });
      res.json({ ok: true, pack });
    } catch (err) {
      res.status(err.message === "Unknown item in pack" ? 400 : 500).json({ error: String(err.message) });
    }
  });

  app.put("/api/packs/:id", async (req, res) => {
    const id = String(req.params.id || "").trim();
    const name = String(req.body?.name || "").trim();
    const items = normalizePackItems(req.body?.items);
    if (!id || !name || items.length === 0) {
      res.status(400).json({ error: "Pack name and at least one spice are required" });
      return;
    }
    try {
      const [found] = await query("SELECT id FROM packs WHERE id = ? AND business_id = ?", [id, bid()]);
      if (!found) {
        res.status(404).json({ error: "Pack not found" });
        return;
      }
      const pack = await withTransaction(async (conn) => {
        const total = items.reduce((s, i) => s + Number(i.quantity_gm || 0), 0);
        await conn.query("DELETE FROM pack_items WHERE pack_id = ? AND business_id = ?", [id, bid()]);
        await conn.query(
          "UPDATE packs SET name=?, total_quantity_gm=? WHERE id=? AND business_id=?",
          [name, total, id, bid()],
        );
        await insertPackLines(conn, id, items);
        const [rows] = await conn.query("SELECT * FROM packs WHERE id = ?", [id]);
        return rows[0];
      });
      res.json({ ok: true, pack });
    } catch (err) {
      res.status(err.message === "Unknown item in pack" ? 400 : 500).json({ error: String(err.message) });
    }
  });

  app.post("/api/suppliers", async (req, res) => {
    const fields = supplierWriteFields(req.body);
    if (fields.error) {
      res.status(400).json({ error: fields.error });
      return;
    }
    try {
      const id = crypto.randomUUID();
      const code = `SUP-${Date.now().toString(36).toUpperCase()}`;
      await query(
        `INSERT INTO suppliers (
           id, code, name, contact_name, mobile, email, address, city, district, state, supplier_type, gstin, opening_balance, business_id
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?)`,
        [
          id,
          code,
          fields.name,
          fields.contact_name,
          fields.mobile,
          fields.email,
          fields.address,
          fields.city,
          fields.district,
          fields.state,
          fields.supplier_type,
          fields.gstin,
          bid(),
        ],
      );
      const [supplier] = await query("SELECT * FROM suppliers WHERE id = ? AND business_id = ?", [id, bid()]);
      res.json({ ok: true, supplier });
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });

  app.put("/api/suppliers/:id", async (req, res) => {
    const id = String(req.params.id || "").trim();
    if (!id) {
      res.status(400).json({ error: "Supplier id is required" });
      return;
    }
    const fields = supplierWriteFields(req.body);
    if (fields.error) {
      res.status(400).json({ error: fields.error });
      return;
    }
    try {
      const [found] = await query("SELECT id, name FROM suppliers WHERE id = ? AND business_id = ? LIMIT 1", [id, bid()]);
      if (!found) {
        res.status(404).json({ error: "Supplier not found" });
        return;
      }
      await query(
        `UPDATE suppliers
         SET name = ?, contact_name = ?, mobile = ?, email = ?, address = ?, city = ?, district = ?, state = ?, supplier_type = ?, gstin = ?
         WHERE id = ? AND business_id = ?`,
        [
          fields.name,
          fields.contact_name,
          fields.mobile,
          fields.email,
          fields.address,
          fields.city,
          fields.district,
          fields.state,
          fields.supplier_type,
          fields.gstin,
          id,
          bid(),
        ],
      );
      await renameSupplierOnPurchases(id, found.name, fields.name);
      const [supplier] = await query("SELECT * FROM suppliers WHERE id = ? AND business_id = ?", [id, bid()]);
      res.json({ ok: true, supplier });
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });

  app.post("/api/purchases", async (req, res) => {
    const { supplier_id, supplier_invoice_number, purchase_date, payment_method, lines, notes } =
      req.body || {};
    if (!supplier_id || !Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: "Supplier and purchase lines are required" });
      return;
    }
    const idemKey = clipIdempotencyKey(req.body?.idempotencyKey || req.body?.idempotency_key);
    const invoiceNo = cleanSupplierInvoice(supplier_invoice_number);
    try {
      await relaxPurchaseSupplierInvoiceKey();
      if (idemKey) {
        await ensureIdempotencyTable();
        const cached = parseIdempotentPayload(await findIdempotent(query, bid(), idemKey));
        if (cached?.purchase) {
          res.json(cached);
          return;
        }
      }
      const purchase = await withTransaction(async (conn) => {
        const [supRows] = await conn.query(
          "SELECT * FROM suppliers WHERE id = ? AND business_id = ?",
          [supplier_id, bid()],
        );
        const supplier = supRows[0];
        if (!supplier) throw new Error("Supplier not found");
        const prepared = await preparePurchaseLines(conn, lines);
        const { built, expanded, subtotal, gst, total } = prepared;
        const n = await nextSeq(conn, "purchase", 10002);
        const id = crypto.randomUUID();
        const purchaseNumber = `PO-${n}`;
        const method = globalThis.POSPay?.normalize?.(payment_method || "cash") || String(payment_method || "cash").toLowerCase();
        if (globalThis.POSPay?.isPurchaseMode && !globalThis.POSPay.isPurchaseMode(method)) {
          throw new Error("Invalid payment method");
        }
        const payStatus = method === "credit" ? "unpaid" : "paid";
        const supplierName = purchaseSupplierName(req.body, supplier);
        const namedSupplier = { ...supplier, name: supplierName };
        await assertSupplierInvoiceFree(conn, supplier.id, invoiceNo);
        await conn.query(
          `INSERT INTO purchases (
             id, purchase_number, supplier_id, supplier_name, supplier_invoice_number,
             purchase_date, notes, subtotal, gst, total, payment_method, payment_status, business_id
           ) VALUES (?,?,?,?,NULLIF(?, ''),?,?,?,?,?,?,?,?)`,
          [
            id,
            purchaseNumber,
            supplier.id,
            supplierName,
            invoiceNo || "",
            purchase_date || new Date().toISOString().slice(0, 10),
            notes || null,
            subtotal,
            gst,
            total,
            method,
            payStatus,
            bid(),
          ],
        );
        const barcodeCount = await insertPurchaseStock(conn, { id, purchaseNumber, supplier, built, expanded });
        const [rows] = await conn.query("SELECT * FROM purchases WHERE id = ?", [id]);
        const purchase = rows[0];
        purchase.barcode_count = barcodeCount;
        await recordCreditPurchase(conn, {
          supplier: namedSupplier,
          total,
          purchaseId: id,
          purchaseNumber,
          method,
        });
        await postPurchaseJournal(conn, purchase);
        const saved = { ok: true, purchase };
        if (idemKey) await saveIdempotent(conn, bid(), idemKey, "purchase", id, saved);
        return purchase;
      });
      res.json({ ok: true, purchase });
    } catch (err) {
      const msg = String(err.message);
      const status = /barcodes for|Duplicate barcode|Max 500|Quantity required|already in stock|already saved/i.test(msg) ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.put("/api/purchases/:id", async (req, res) => {
    const { supplier_id, supplier_invoice_number, purchase_date, payment_method, lines, notes } = req.body || {};
    if (!supplier_id || !Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: "Supplier and purchase lines are required" });
      return;
    }
    const invoiceNo = cleanSupplierInvoice(supplier_invoice_number);
    try {
      await relaxPurchaseSupplierInvoiceKey();
      const purchase = await withTransaction(async (conn) => {
        const [existRows] = await conn.query(
          "SELECT * FROM purchases WHERE id = ? AND business_id = ?",
          [req.params.id, bid()],
        );
        const existing = existRows[0];
        if (!existing) throw new Error("Purchase not found");
        const [oldLines] = await conn.query(
          "SELECT * FROM purchase_lines WHERE purchase_id = ? AND business_id = ?",
          [existing.id, bid()],
        );
        const [supRows] = await conn.query(
          "SELECT * FROM suppliers WHERE id = ? AND business_id = ?",
          [supplier_id, bid()],
        );
        const supplier = supRows[0];
        if (!supplier) throw new Error("Supplier not found");
        const method = globalThis.POSPay?.normalize?.(payment_method || existing.payment_method || "cash") || String(payment_method || existing.payment_method || "cash").toLowerCase();
        if (globalThis.POSPay?.isPurchaseMode && !globalThis.POSPay.isPurchaseMode(method)) {
          throw new Error("Invalid payment method");
        }
        const prepared = await preparePurchaseLines(conn, lines);
        const { built, expanded, subtotal, gst, total } = prepared;
        const payStatus = method === "credit" ? "unpaid" : "paid";
        const supplierName = purchaseSupplierName(req.body, supplier);
        const namedSupplier = { ...supplier, name: supplierName };
        await assertSupplierInvoiceFree(conn, supplier.id, invoiceNo, existing.id);
        const headerOnly = samePurchaseLines(oldLines || [], built, existing, subtotal, gst, total);
        if (!headerOnly) await unwindPurchase(conn, existing, oldLines || []);
        else {
          await reverseCreditPurchase(conn, existing);
          await deleteJournalRef(conn, "purchase", existing.id);
        }
        await conn.query(
          `UPDATE purchases SET
             supplier_id=?, supplier_name=?, supplier_invoice_number=NULLIF(?, ''),
             purchase_date=?, notes=?, subtotal=?, gst=?, total=?,
             payment_method=?, payment_status=?
           WHERE id=? AND business_id=?`,
          [
            supplier.id,
            supplierName,
            invoiceNo || "",
            purchase_date || existing.purchase_date,
            notes ?? existing.notes ?? null,
            subtotal,
            gst,
            total,
            method,
            payStatus,
            existing.id,
            bid(),
          ],
        );
        let barcodeCount = 0;
        if (!headerOnly) {
          barcodeCount = await insertPurchaseStock(conn, {
            id: existing.id,
            purchaseNumber: existing.purchase_number,
            supplier: namedSupplier,
            built,
            expanded,
          });
        }
        const [rows] = await conn.query("SELECT * FROM purchases WHERE id = ? AND business_id = ?", [existing.id, bid()]);
        const saved = rows[0];
        saved.barcode_count = barcodeCount;
        await recordCreditPurchase(conn, {
          supplier: namedSupplier,
          total,
          purchaseId: existing.id,
          purchaseNumber: existing.purchase_number,
          method,
        });
        await postPurchaseJournal(conn, saved);
        const [freshLines] = await conn.query(
          "SELECT * FROM purchase_lines WHERE purchase_id = ?",
          [existing.id],
        );
        return { ...saved, lines: freshLines };
      });
      await audit("Purchase Updated", {
        module: "purchases",
        target_id: purchase.id,
        target_name: purchase.purchase_number,
        total: purchase.total,
        payment_method: purchase.payment_method,
      }, req);
      res.json({ ok: true, purchase });
    } catch (err) {
      const msg = String(err.message);
      const status = /not found/i.test(msg)
        ? 404
        : /cannot be edited|Supplier and purchase|Invalid payment|Unknown item|barcodes for|Duplicate barcode|Max 500|Quantity required|already in stock|already saved|no longer has/i.test(msg)
          ? 400
          : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.put("/api/orders/:id", async (req, res) => {
    const { customerId, paymentMethod, status, packId, packCount, lines, discount, discountType, discountValue } = req.body || {};
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: "Order must have lines" });
      return;
    }
    try {
      const order = await withTransaction(async (conn) => {
        const [existRows] = await conn.query(
          "SELECT * FROM sales_orders WHERE id = ? AND business_id = ?",
          [req.params.id, bid()],
        );
        const existing = existRows[0];
        if (!existing) throw new Error("Order not found");
        if (String(existing.status || "").toLowerCase() === "cancelled") {
          throw new Error("Void bills cannot be edited. Change status first.");
        }
        const [oldLines] = await conn.query(
          "SELECT * FROM sales_order_lines WHERE order_id = ? AND cancelled = 0",
          [existing.id],
        );
        for (const line of oldLines) {
          const [itemRows] = await conn.query("SELECT * FROM items WHERE id = ? AND business_id = ?", [line.item_id, bid()]);
          await conn.query(
            "UPDATE items SET stock_gm = stock_gm + ? WHERE id = ? AND business_id = ?",
            [saleStockQty(itemRows[0], line.quantity_gm), line.item_id, bid()],
          );
        }
        await conn.query("DELETE FROM sales_order_lines WHERE order_id = ?", [existing.id]);
        await reverseCreditSale(conn, existing);

        const [custRows] = await conn.query(
          "SELECT * FROM customers WHERE id = ? AND business_id = ?",
          [customerId || existing.customer_id, bid()],
        );
        const customer = custRows[0];
        if (!customer) throw new Error("Customer not found");

        const built = [];
        for (const line of lines) {
          const [itemRows] = await conn.query(
            "SELECT * FROM items WHERE id = ? AND business_id = ?",
            [line.itemId, bid()],
          );
          const item = itemRows[0];
          if (!item) throw new Error("Unknown item");
          const qty = Number(line.quantity_gm);
          if (!Number.isFinite(qty) || qty <= 0) throw new Error("Invalid quantity");
          built.push(computeSaleLine(item, customer, line));
        }
        await assertApparelSaleStock(conn, bid(), built);
        const D = globalThis.POSDiscount;
        const billInput = {
          discountType: discountType || (Number(discount) ? "amt" : "amt"),
          discountValue: discountValue ?? discount ?? 0,
        };
        const preview = D ? D.computeBill(built, billInput) : null;
        const extraCharges = round2(Math.max(0, Number(req.body?.extraCharges ?? req.body?.extra_charges) || 0));
        let loyaltyDiscount = 0;
        let loyaltyEarn = 0;
        let loyaltyRedeem = 0;
        try {
          await reverseLoyaltyOnSale(conn, bid(), existing.id);
          if (preview && customer.id) {
            const loyalty = await applyLoyaltyOnSale(conn, {
              businessId: bid(),
              customer,
              orderId: existing.id,
              total: preview.taxable,
              taxableCap: preview.taxable,
              wantRedeem: req.body?.loyaltyPoints ?? req.body?.loyalty_points ?? existing.loyalty_points_redeemed,
              userId: authUser()?.id,
              earnBase: (redeemRs) => round2(D.computeBill(built, { ...billInput, loyaltyDiscount: redeemRs }).total + extraCharges),
            });
            loyaltyDiscount = loyalty.rupees;
            loyaltyEarn = loyalty.earned;
            loyaltyRedeem = loyalty.points;
          }
        } catch {
          /* loyalty optional */
        }
        const bill = D ? D.computeBill(built, { ...billInput, loyaltyDiscount }) : null;
        const subtotal = bill ? bill.subtotal : round2(built.reduce((s, l) => s + l.amount, 0));
        const gst = bill ? bill.gst : round2(built.reduce((s, l) => s + (l.amount * l.gstRate) / 100, 0));
        const billDiscount = bill ? bill.billDiscount : 0;
        const total = round2((bill ? bill.total : round2(subtotal + gst)) + extraCharges);
        const totalGm = built.reduce((s, l) => s + l.qty, 0);
        const method = globalThis.POSPay?.normalize?.(paymentMethod || existing.payment_method) || String(paymentMethod || existing.payment_method).toLowerCase();
        if (globalThis.POSPay?.isSaleMode && !globalThis.POSPay.isSaleMode(method)) {
          throw new Error("Invalid payment method");
        }
        const payStatus = method === "credit" ? "unpaid" : "paid";
        let packName = existing.pack_name;
        let usePackId = packId === undefined ? existing.pack_id : packId;
        if (packId) {
          const [packs] = await conn.query("SELECT * FROM packs WHERE id = ?", [packId]);
          packName = packs[0]?.name || packName;
        }
        if (packId === null) {
          usePackId = null;
          packName = null;
        }
        const newStatus = status || existing.status;
        await conn.query(
          `UPDATE sales_orders SET
             customer_id=?, customer_name=?, customer_type=?,
             pack_id=?, pack_name=?, pack_count=?, status=?,
             total_quantity_gm=?, subtotal=?, discount=?, gst=?, total=?,
             payment_method=?, payment_status=?
           WHERE id=?`,
          [
            customer.id,
            customer.business_name || customer.name,
            customer.type,
            usePackId,
            packName,
            packCount ?? existing.pack_count,
            newStatus,
            totalGm,
            subtotal,
            billDiscount,
            gst,
            total,
            method,
            payStatus,
            existing.id,
          ],
        );
        try {
          await conn.query(
            `UPDATE sales_orders SET discount_type=?, discount_value=?, loyalty_points_redeemed=?, loyalty_points_earned=?, loyalty_discount=? WHERE id=? AND business_id=?`,
            [bill?.discountType || "amt", bill?.discountValue || billDiscount, loyaltyRedeem, loyaltyEarn, loyaltyDiscount, existing.id, bid()],
          );
        } catch {
          try {
            await conn.query(
              `UPDATE sales_orders SET discount_type=?, discount_value=? WHERE id=? AND business_id=?`,
              [bill?.discountType || "amt", bill?.discountValue || billDiscount, existing.id, bid()],
            );
          } catch {
            /* optional columns */
          }
        }
        try {
          await conn.query("UPDATE sales_orders SET extra_charges=? WHERE id=? AND business_id=?", [
            extraCharges,
            existing.id,
            bid(),
          ]);
        } catch {
          /* optional */
        }
        const doctorRx = String(req.body?.doctor_rx ?? req.body?.doctorRx ?? "").trim().slice(0, 180) || null;
        const customerAddress = String(req.body?.customer_address ?? req.body?.customerAddress ?? "").trim().slice(0, 500) || null;
        const customerMobile = String(req.body?.customer_mobile ?? req.body?.customerMobile ?? "").replace(/\D/g, "").slice(0, 15);
        const billName = String(req.body?.customer_name ?? req.body?.customerName ?? "").trim().slice(0, 180);
        try {
          await conn.query(
            "UPDATE sales_orders SET doctor_rx=?, customer_address=?, customer_mobile=? WHERE id=?",
            [doctorRx, customerAddress, customerMobile || null, existing.id],
          );
        } catch {
          /* optional */
        }
        if (billName) {
          try {
            await conn.query("UPDATE sales_orders SET customer_name=? WHERE id=?", [billName, existing.id]);
          } catch {
            /* optional */
          }
        }
        if (newStatus !== "cancelled") {
          for (const line of built) {
            const lineId = crypto.randomUUID();
            try {
              await conn.query(
                `INSERT INTO sales_order_lines (
                   id, order_id, item_id, item_name, quantity_gm, rate_per_kg,
                   discount, amount, gst_rate, cancelled, business_id,
                   mrp, discount_type, discount_value, barcode, cost, profit
                 ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                [
                  lineId,
                  existing.id,
                  line.item.id,
                  itemBillName(line.item),
                  line.qty,
                  line.rate,
                  line.discount || 0,
                  line.amount,
                  line.gstRate,
                  0,
                  bid(),
                  line.mrp || 0,
                  line.discountType || "amt",
                  line.discountValue || 0,
                  line.barcode || null,
                  line.cost || 0,
                  line.profit || 0,
                ],
              );
            } catch {
              await conn.query(
                `INSERT INTO sales_order_lines (
                   id, order_id, item_id, item_name, quantity_gm, rate_per_kg,
                   discount, amount, gst_rate, cancelled, business_id
                 ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
                [
                  lineId,
                  existing.id,
                  line.item.id,
                  itemBillName(line.item),
                  line.qty,
                  line.rate,
                  line.discount || 0,
                  line.amount,
                  line.gstRate,
                  0,
                  bid(),
                ],
              );
            }
            const snap = pharmacyLineSnapshot(line.item);
            try {
              await conn.query(
                "UPDATE sales_order_lines SET batch_no=?, expiry_date=?, pack_label=? WHERE id=?",
                [snap.batch_no, snap.expiry_date, snap.pack_label, lineId],
              );
            } catch {
              /* optional */
            }
            await persistSaleLineNote(conn, lineId, line.notes);
            await persistPrintSaleLine(conn, lineId, line, bid());
            await stampSaleLineVariant(conn, lineId, line.item);
            await conn.query(
              "UPDATE items SET stock_gm = stock_gm - ? WHERE id = ? AND business_id = ?",
              [saleStockQty(line.item, line.qty), line.item.id, bid()],
            );
          }
        }
        await recomputeCustomerOutstanding(conn, customer.id);
        const [freshCust] = await conn.query("SELECT * FROM customers WHERE id = ? AND business_id = ?", [
          customer.id,
          bid(),
        ]);
        await settleCustomerInvoice(conn, {
          customer: freshCust[0] || customer,
          total,
          method,
          orderId: existing.id,
          orderNumber: existing.order_number,
          amountPaid: req.body?.amountPaid ?? req.body?.amount_paid,
          paymentReference: req.body?.paymentReference ?? req.body?.payment_reference,
          paymentDate: req.body?.paymentDate ?? req.body?.payment_date,
        });
        const [orders] = await conn.query("SELECT * FROM sales_orders WHERE id = ?", [existing.id]);
        const [orderLines] = await conn.query(
          "SELECT * FROM sales_order_lines WHERE order_id = ?",
          [existing.id],
        );
        return { ...orders[0], lines: orderLines };
      });
      await audit("Sale Updated", {
        module: "sales",
        target_id: order.id,
        target_name: order.order_number,
        total: order.total,
        payment_method: order.payment_method,
        customer_name: order.customer_name,
      }, req);
      res.json({ ok: true, order });
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });

  const orderStatuses = ["confirmed", "delivered", "cancelled"];
  const paymentStatuses = ["paid", "partial", "unpaid"];

  app.post("/api/orders/:id/payments", async (req, res) => {
    try {
      const result = await withTransaction(async (conn) => {
        const [existRows] = await conn.query("SELECT * FROM sales_orders WHERE id = ? AND business_id = ? FOR UPDATE", [
          req.params.id,
          bid(),
        ]);
        const order = existRows[0];
        if (!order) throw new Error("Order not found");
        if (String(order.status || "").toLowerCase() === "cancelled") throw new Error("Cancelled bills cannot take payments");
        const [custRows] = await conn.query("SELECT * FROM customers WHERE id = ? AND business_id = ?", [
          order.customer_id,
          bid(),
        ]);
        const customer = custRows[0];
        if (!customer) throw new Error("Customer not found");
        const method = globalThis.POSPay?.normalize?.(req.body?.payment_method || req.body?.paymentMethod || "cash") || "cash";
        return collectOrderPayment(conn, {
          order,
          customer,
          amount: req.body?.amount ?? req.body?.amountPaid ?? req.body?.amount_paid,
          method,
          paymentReference: req.body?.payment_reference ?? req.body?.paymentReference,
          paymentDate: req.body?.payment_date ?? req.body?.paymentDate,
          idempotencyKey: req.body?.idempotencyKey || req.body?.idempotency_key,
        });
      });
      res.json({ ok: true, ...result, order: result.order });
    } catch (err) {
      res.status(400).json({ error: String(err.message) });
    }
  });

  app.patch("/api/orders/:id", async (req, res) => {
    const { status, payment_status } = req.body || {};
    try {
      const order = await withTransaction(async (conn) => {
        const [existRows] = await conn.query(
          "SELECT * FROM sales_orders WHERE id = ? AND business_id = ?",
          [req.params.id, bid()],
        );
        const existing = existRows[0];
        if (!existing) throw new Error("Order not found");

        const oldStatus = String(existing.status || "confirmed").toLowerCase();
        const newStatus = status ? String(status).toLowerCase() : oldStatus;
        if (!orderStatuses.includes(newStatus)) throw new Error("Invalid order status");

        let payStatus = existing.payment_status || "paid";
        if (payment_status) {
          payStatus = String(payment_status).toLowerCase();
          if (!paymentStatuses.includes(payStatus)) throw new Error("Invalid payment status");
        }

        const [lines] = await conn.query(
          "SELECT * FROM sales_order_lines WHERE order_id = ? AND cancelled = 0",
          [existing.id],
        );

        if (newStatus === "cancelled" && oldStatus !== "cancelled") {
          for (const line of lines) {
            const [itemRows] = await conn.query("SELECT * FROM items WHERE id = ? AND business_id = ?", [line.item_id, bid()]);
            await conn.query(
              "UPDATE items SET stock_gm = stock_gm + ? WHERE id = ? AND business_id = ?",
              [saleStockQty(itemRows[0], line.quantity_gm), line.item_id, bid()],
            );
            await conn.query("UPDATE sales_order_lines SET cancelled = 1 WHERE id = ?", [line.id]);
          }
          await reverseCreditSale(conn, existing);
          await reverseLoyaltyOnSale(conn, bid(), existing.id);
          await recomputeCustomerOutstanding(conn, existing.customer_id);
        } else if (oldStatus === "cancelled" && newStatus !== "cancelled") {
          const [allLines] = await conn.query(
            "SELECT * FROM sales_order_lines WHERE order_id = ?",
            [existing.id],
          );
          const reopen = [];
          for (const line of allLines) {
            const [itemRows] = await conn.query("SELECT * FROM items WHERE id = ? AND business_id = ?", [line.item_id, bid()]);
            reopen.push({
              item: itemRows[0] || { id: line.item_id, name: line.item_name, size: line.size, color: line.color },
              qty: line.quantity_gm,
            });
          }
          await assertApparelSaleStock(conn, bid(), reopen);
          for (const line of allLines) {
            const match = reopen.find((row) => row.item?.id === line.item_id) || reopen[0];
            await conn.query(
              "UPDATE items SET stock_gm = stock_gm - ? WHERE id = ? AND business_id = ?",
              [saleStockQty(match?.item, line.quantity_gm), line.item_id, bid()],
            );
            await conn.query("UPDATE sales_order_lines SET cancelled = 0 WHERE id = ?", [line.id]);
          }
          const [custRows] = await conn.query("SELECT * FROM customers WHERE id = ? AND business_id = ?", [
            existing.customer_id,
            bid(),
          ]);
          if (custRows[0]) {
            await settleCustomerInvoice(conn, {
              customer: custRows[0],
              total: existing.total,
              method: existing.payment_method,
              orderId: existing.id,
              orderNumber: existing.order_number,
              amountPaid: existing.amount_paid,
              paymentReference: existing.payment_reference,
              paymentDate: existing.payment_date,
            });
            if (Number(existing.loyalty_points_redeemed) > 0 || Number(existing.loyalty_points_earned) > 0) {
              try {
                const cap = round2(Math.max(0, Number(existing.subtotal) - Number(existing.discount || 0)));
                await applyLoyaltyOnSale(conn, {
                  businessId: bid(),
                  customer: custRows[0],
                  orderId: existing.id,
                  total: Number(existing.total) || cap,
                  taxableCap: cap,
                  wantRedeem: existing.loyalty_points_redeemed,
                  userId: authUser()?.id,
                  earnBase: () => Number(existing.total) || 0,
                });
              } catch {
                /* loyalty optional */
              }
            }
          }
        }

        await conn.query(
          "UPDATE sales_orders SET status = ?, payment_status = ? WHERE id = ? AND business_id = ?",
          [newStatus, payStatus, existing.id, bid()],
        );

        const [orders] = await conn.query("SELECT * FROM sales_orders WHERE id = ?", [existing.id]);
        const [orderLines] = await conn.query(
          "SELECT * FROM sales_order_lines WHERE order_id = ?",
          [existing.id],
        );
        return { ...orders[0], lines: orderLines };
      });
      await audit("Sale Status Changed", {
        module: "sales",
        target_id: order.id,
        target_name: order.order_number,
        status: order.status,
        payment_status: order.payment_status,
      }, req);
      res.json({ ok: true, order });
    } catch (err) {
      res.status(500).json({ error: String(err.message) });
    }
  });

  app.delete("/api/orders/:id", async (req, res) => {
    try {
      if (authUser()?.role !== "business_admin") {
        res.status(403).json({ error: "Only the business admin can delete invoices" });
        return;
      }
      const order = await withTransaction(async (conn) => {
        const [existRows] = await conn.query(
          "SELECT * FROM sales_orders WHERE id = ? AND business_id = ? FOR UPDATE",
          [req.params.id, bid()],
        );
        const existing = existRows[0];
        if (!existing) {
          const err = new Error("Order not found");
          err.status = 404;
          throw err;
        }
        try {
          const [returns] = await conn.query(
            "SELECT id FROM sales_returns WHERE order_id = ? AND business_id = ? AND status <> 'cancelled' LIMIT 1",
            [existing.id, bid()],
          );
          if (returns[0]) {
            const err = new Error("Cannot delete invoice with returns. Remove those returns first.");
            err.status = 400;
            throw err;
          }
        } catch (err) {
          if (err.status) throw err;
          if (!/sales_returns|Unknown table/i.test(String(err.message))) throw err;
        }
        const [lines] = await conn.query("SELECT * FROM sales_order_lines WHERE order_id = ?", [existing.id]);
        if (String(existing.status || "").toLowerCase() !== "cancelled") {
          for (const line of lines) {
            if (Number(line.cancelled) === 1) continue;
            const [itemRows] = await conn.query("SELECT * FROM items WHERE id = ? AND business_id = ?", [
              line.item_id,
              bid(),
            ]);
            await conn.query(
              "UPDATE items SET stock_gm = stock_gm + ? WHERE id = ? AND business_id = ?",
              [saleStockQty(itemRows[0], line.quantity_gm), line.item_id, bid()],
            );
          }
        }
        await reverseCreditSale(conn, existing);
        await deleteJournalRef(conn, "sales_order", existing.id);
        await reverseLoyaltyOnSale(conn, bid(), existing.id);
        try {
          await conn.query(
            "UPDATE qr_orders SET sales_order_id = NULL WHERE sales_order_id = ? AND business_id = ?",
            [existing.id, bid()],
          );
        } catch {
          /* optional */
        }
        await conn.query("DELETE FROM sales_order_lines WHERE order_id = ?", [existing.id]);
        await conn.query("DELETE FROM sales_orders WHERE id = ? AND business_id = ?", [existing.id, bid()]);
        await recomputeCustomerOutstanding(conn, existing.customer_id);
        return existing;
      });
      await audit("Sale Deleted", {
        module: "sales",
        target_id: order.id,
        target_name: order.order_number,
        total: order.total,
      }, req);
      res.json({ ok: true, deleted: true, order });
    } catch (err) {
      res.status(err.status || 400).json({ error: String(err.message) });
    }
  });
}
