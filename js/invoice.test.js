import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function loadInvoicePrint() {
  const gst = fs.readFileSync(new URL("./gst-supply.js", import.meta.url), "utf8");
  const units = fs.readFileSync(new URL("./units.js", import.meta.url), "utf8");
  const garment = fs.readFileSync(new URL("./garment-purchase.js", import.meta.url), "utf8");
  const counter = fs.readFileSync(new URL("./garment-counter.js", import.meta.url), "utf8");
  const code = fs.readFileSync(new URL("./invoice.js", import.meta.url), "utf8");
  const context = { window: {}, console };
  vm.createContext(context);
  vm.runInContext(gst, context);
  vm.runInContext(units, context);
  vm.runInContext(garment, context);
  vm.runInContext(counter, context);
  vm.runInContext(code, context);
  return context.window.InvoicePrint;
}

test("thermal invoice groups GST by rate with CGST/SGST split", () => {
  const InvoicePrint = loadInvoicePrint();
  const lines = InvoicePrint.enrichLines(
    {
      lines: [
        { item_name: "Cardamom", item_id: "i1", quantity_gm: 500, rate_per_kg: 1200, amount: 600, gst_rate: 5 },
        { item_name: "Clove", item_id: "i2", quantity_gm: 250, rate_per_kg: 800, amount: 200, gst_rate: 5 },
        { item_name: "Sugar", item_id: "i3", quantity_gm: 1000, rate_per_kg: 50, amount: 50, gst_rate: 12 },
      ],
    },
    [
      { id: "i1", code: "0908", gst_rate: 5 },
      { id: "i2", code: "0907", gst_rate: 5 },
      { id: "i3", code: "1701", gst_rate: 12 },
    ],
  );
  const breakdown = InvoicePrint.gstBreakdown(lines);
  assert.equal(breakdown.length, 2);
  assert.equal(breakdown[0].rate, 5);
  assert.equal(breakdown[0].taxable, 800);
  assert.equal(breakdown[0].gst, 40);
  assert.equal(breakdown[1].rate, 12);
  assert.equal(breakdown[1].gst, 6);
});

test("thermal invoice HTML includes tax invoice header and invoice number", () => {
  const InvoicePrint = loadInvoicePrint();
  const html = InvoicePrint.invoiceBody(
    {
      order_number: "SO-10042",
      customer_name: "Walk-in",
      subtotal: 100,
      gst: 5,
      total: 105,
      payment_method: "cash",
      payment_status: "paid",
      created_at: "2026-08-30T10:30:00.000Z",
      lines: [{ item_name: "Test", quantity_gm: 500, rate_per_kg: 200, amount: 100, gst_rate: 5 }],
    },
    {
      company: { name: "ATAV Spices", gstin: "27AABCU9603R1ZX", address: "Pune" },
      customers: [],
      items: [],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(html, /TAX INVOICE/);
  assert.match(html, /SO-10042/);
  assert.match(html, /CGST/);
  assert.match(html, /SGST/);
  assert.doesNotMatch(html, />VOID</);
});

test("garment invoices print colour and size on thermal and office copies", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-20001",
    customer_name: "Walk-in",
    subtotal: 1698,
    gst: 84.9,
    total: 1782.9,
    payment_method: "cash",
    payment_status: "paid",
    created_at: "2026-10-23T10:30:00.000Z",
    lines: [
      { item_name: "Cotton Kurti", color: "Pink", size: "M", quantity_gm: 2, rate_per_kg: 849, amount: 1698, gst_rate: 5 },
      { item_name: "Cotton Kurti (Female · Pink · Sz L)", color: "Pink", size: "L", quantity_gm: 1, rate_per_kg: 849, amount: 849, gst_rate: 5 },
      { item_name: "Rice", quantity_gm: 1000, rate_per_kg: 50, amount: 50, gst_rate: 5 },
    ],
  };
  const ctx = {
    company: { name: "ATAV Fashions", gstin: "27AABCU9603R1ZX", address: "Pune" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const thermal = InvoicePrint.invoiceBody(order, ctx);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(thermal, /Cotton Kurti/);
  assert.match(thermal, /Pink · Size M/);
  assert.match(office, /Pink · Size M/);
  assert.match(thermal, /Cotton Kurti \(Female · Pink · Sz L\)/);
  assert.equal((thermal.match(/Pink · Size M/g) || []).length, 1);
  assert.doesNotMatch(thermal, /Size Rice|Rice · Size/);
});

test("cancelled invoices print VOID on thermal and office copies", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10042",
    status: "cancelled",
    customer_name: "Walk-in",
    subtotal: 100,
    gst: 5,
    total: 105,
    payment_method: "cash",
    payment_status: "paid",
    created_at: "2026-08-30T10:30:00.000Z",
    lines: [{ item_name: "Test", quantity_gm: 500, rate_per_kg: 200, amount: 100, gst_rate: 5 }],
  };
  const ctx = {
    company: { name: "ATAV Spices", gstin: "27AABCU9603R1ZX", address: "Pune" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v),
  };
  const thermal = InvoicePrint.invoiceBody(order, ctx);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(thermal, /class="inv-void">VOID</);
  assert.match(office, /class="off-void">VOID</);
  const live = InvoicePrint.invoiceBody({ ...order, status: "confirmed" }, ctx);
  assert.doesNotMatch(live, />VOID</);
});

test("thermal and office invoices print the dining table", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10099",
    customer_name: "Walk-in",
    table_no: "4",
    subtotal: 100,
    gst: 5,
    total: 105,
    payment_method: "cash",
    payment_status: "paid",
    created_at: "2026-09-09T10:30:00.000Z",
    lines: [{ item_name: "Masala dosa", quantity_gm: 1, rate_per_kg: 100, amount: 100, gst_rate: 5 }],
  };
  const ctx = {
    company: { name: "Demo Kitchen" },
    customers: [],
    items: [{ id: "i1", unit: "PCS", base_unit: "PCS" }],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v),
  };
  const thermal = InvoicePrint.invoiceBody(order, ctx);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(thermal, /Table 4/);
  assert.match(office, /Table 4/);
});

test("garment purchase bill groups size-wise quantities on one product", () => {
  const InvoicePrint = loadInvoicePrint();
  const html = InvoicePrint.purchaseBody(
    {
      purchase_number: "PO-10040",
      supplier_name: "Textile Mills",
      supplier_invoice_number: "TM-12",
      purchase_date: "2026-10-23",
      subtotal: 10000,
      gst: 500,
      total: 10500,
      payment_method: "cash",
      payment_status: "paid",
      lines: [
        { item_id: "s", item_name: "Cotton Kurti (Female · Maroon · Sz S)", quantity_gm: 5, rate_per_kg: 250, amount: 1250, gst_rate: 5, gst_amount: 62.5, size: "S", color: "Maroon" },
        { item_id: "m", item_name: "Cotton Kurti (Female · Maroon · Sz M)", quantity_gm: 10, rate_per_kg: 250, amount: 2500, gst_rate: 5, gst_amount: 125, size: "M", color: "Maroon" },
        { item_id: "l", item_name: "Cotton Kurti (Female · Maroon · Sz L)", quantity_gm: 15, rate_per_kg: 250, amount: 3750, gst_rate: 5, gst_amount: 187.5, size: "L", color: "Maroon" },
        { item_id: "xl", item_name: "Cotton Kurti (Female · Maroon · Sz XL)", quantity_gm: 10, rate_per_kg: 250, amount: 2500, gst_rate: 5, gst_amount: 125, size: "XL", color: "Maroon" },
      ],
    },
    {
      company: { name: "ATAV Garments" },
      items: [
        { id: "s", name: "Cotton Kurti", color: "Maroon", wearer_type: "female", size: "S", base_unit: "PCS", gst_rate: 5 },
        { id: "m", name: "Cotton Kurti", color: "Maroon", wearer_type: "female", size: "M", base_unit: "PCS", gst_rate: 5 },
        { id: "l", name: "Cotton Kurti", color: "Maroon", wearer_type: "female", size: "L", base_unit: "PCS", gst_rate: 5 },
        { id: "xl", name: "Cotton Kurti", color: "Maroon", wearer_type: "female", size: "XL", base_unit: "PCS", gst_rate: 5 },
      ],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(html, /Cotton Kurti/);
  assert.match(html, /Sizes S: 5, M: 10, L: 15, XL: 10/);
  assert.match(html, /40 pcs/);
  assert.match(html, /₹10000.00/);
});

test("purchase bill HTML includes purchase header and input GST", () => {
  const InvoicePrint = loadInvoicePrint();
  const html = InvoicePrint.purchaseBody(
    {
      purchase_number: "PO-10005",
      supplier_id: "s1",
      supplier_name: "Spice Traders",
      supplier_invoice_number: "ST-8821",
      purchase_date: "2026-08-30",
      subtotal: 500,
      gst: 25,
      total: 525,
      payment_method: "credit",
      payment_status: "unpaid",
      lines: [
        {
          item_name: "Turmeric",
          item_id: "i1",
          quantity_gm: 1000,
          rate_per_kg: 500,
          amount: 500,
          gst_rate: 5,
          gst_amount: 25,
        },
      ],
    },
    {
      company: { name: "ATAV Spices", gstin: "27AABCU9603R1ZX", address: "Pune" },
      suppliers: [{ id: "s1", name: "Spice Traders", gstin: "27AAAAA0000A1Z5", mobile: "9999999999", email: "traders@example.com", address: "Pune Market" }],
      items: [{ id: "i1", code: "0910", gst_rate: 5 }],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(html, /PURCHASE BILL/);
  assert.match(html, /PO-10005/);
  assert.match(html, /ST-8821/);
  assert.match(html, /Input CGST/);
  assert.match(html, /Input SGST/);
  assert.match(html, /Spice Traders/);
  assert.match(html, /traders@example.com/);
  assert.match(html, /Pune Market/);
});

test("piece items print qty in pcs and rate per pc", () => {
  const InvoicePrint = loadInvoicePrint();
  const html = InvoicePrint.invoiceBody(
    {
      order_number: "SO-9",
      customer_name: "Walk-in",
      payment_method: "cash",
      payment_status: "paid",
      subtotal: 80,
      gst: 4,
      total: 84,
      created_at: "2026-09-01",
      lines: [{ item_name: "Bottle", item_id: "b1", quantity_gm: 2, rate_per_kg: 40, amount: 80, gst_rate: 5 }],
    },
    {
      company: { name: "Shop" },
      items: [{ id: "b1", code: "2201", base_unit: "PCS", gst_rate: 5 }],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(html, /2 pcs/);
  assert.match(html, /\/pc/);
});

test("official invoice is an A4 list view not a POS slip", () => {
  const InvoicePrint = loadInvoicePrint();
  const html = InvoicePrint.officeInvoiceBody(
    {
      order_number: "SO-10042",
      customer_name: "Ramesh Traders",
      customer_type: "b2b",
      customer_gstin: "27AABCU9603R1ZX",
      subtotal: 800,
      gst: 40,
      total: 840,
      payment_method: "upi",
      payment_status: "paid",
      created_at: "2026-08-30T10:30:00.000Z",
      lines: [
        { item_name: "Cardamom", quantity_gm: 500, rate_per_kg: 1200, amount: 600, gst_rate: 5 },
        { item_name: "Clove", quantity_gm: 250, rate_per_kg: 800, amount: 200, gst_rate: 5 },
      ],
    },
    {
      company: { name: "ATAV Spices", gstin: "27AABCU9603R1ZX", address: "Pune", city: "Pune", state: "Maharashtra" },
      customers: [],
      items: [],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(html, /class="office-invoice"/);
  assert.match(html, /TAX INVOICE/);
  assert.match(html, /Original for Recipient/);
  assert.match(html, /Bill To/);
  assert.match(html, /Invoice#/);
  assert.match(html, /Balance Due/);
  assert.match(html, /SO-10042/);
  assert.match(html, /Ramesh Traders/);
  assert.match(html, /Item &amp; Description/);
  assert.match(html, /Invoice total/);
  assert.match(html, /Payment Made/);
  assert.doesNotMatch(html, /Payments till date/);
  assert.match(html, /This is a computer-generated invoice\. No signature is required\./);
  assert.match(html, /class="off-generated"/);
  assert.match(html, /Total due/);
  assert.match(html, /Cardamom/);
  assert.match(html, /Clove/);
  assert.match(html, /Amount in words/);
  assert.match(html, /Authorised signatory/);
  assert.doesNotMatch(html, /thermal-invoice/);
  const doc = InvoicePrint.officeInvoiceDocument(
    { order_number: "SO-10042", total: 840, lines: [] },
    {
      company: { name: "ATAV Spices" },
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(doc, /size: A4 portrait/);
  assert.match(doc, /margin: 12mm 12mm 14mm/);
  assert.match(doc, /page-break-inside: avoid/);
  assert.doesNotMatch(doc, /width: 210mm/);
  assert.doesNotMatch(doc, /size: 80mm/);
});

test("duplicate official invoice is the same A4 bill with a supplier copy label", () => {
  const InvoicePrint = loadInvoicePrint();
  const ctx = {
    company: { name: "ATAV Spices" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v),
  };
  const order = { order_number: "SO-10042", total: 840, lines: [] };
  assert.equal(InvoicePrint.officeCopyLabel("duplicate"), "Duplicate for Supplier");
  assert.equal(InvoicePrint.officeCopyLabel("original"), "Original for Recipient");
  const html = InvoicePrint.officeInvoiceBody(order, ctx, { copy: "duplicate" });
  assert.match(html, /class="office-invoice"/);
  assert.match(html, /TAX INVOICE/);
  assert.match(html, /Duplicate for Supplier/);
  assert.doesNotMatch(html, /Original for Recipient/);
  const doc = InvoicePrint.officeInvoiceDocument(order, ctx, { copy: "duplicate" });
  assert.match(doc, /Duplicate for Supplier/);
  assert.match(doc, /Tax invoice SO-10042 \(Duplicate\)/);
  assert.match(doc, /size: A4/);
  assert.doesNotMatch(doc, /size: 80mm/);
});

test("amount in words uses Indian numbering", () => {
  const InvoicePrint = loadInvoicePrint();
  assert.equal(InvoicePrint.amountInWords(0), "Rupees Zero Only");
  assert.equal(InvoicePrint.amountInWords(105), "Rupees One Hundred Five Only");
  assert.equal(InvoicePrint.amountInWords(125000), "Rupees One Lakh Twenty Five Thousand Only");
});

test("receipt voucher prints party, amount, and mode; payment voucher labels differ", () => {
  const InvoicePrint = loadInvoicePrint();
  const ctx = {
    company: { name: "SWAMI MASALE SASWAD", phone: "9876543210", gstin: "27AAAAA0000A1Z5" },
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v),
  };
  const receipt = {
    entry_no: "PR-00001",
    entry_type: "receipt",
    party_name: "Ramesh Traders",
    amount: 3000,
    payment_method: "upi",
    invoice_no: "INV-00001",
    invoice_amount: 5000,
    previous_due: 10000,
    remaining_due: 12000,
    payment_reference: "UTR123456",
    payment_date: "2026-09-19",
    created_at: "2026-09-19T10:00:00.000Z",
  };
  const html = InvoicePrint.voucherBody(receipt, ctx);
  assert.match(html, /PAYMENT RECEIPT/);
  assert.match(html, /PR-00001/);
  assert.match(html, /Customer/);
  assert.match(html, /Ramesh Traders/);
  assert.match(html, /Against Invoice/);
  assert.match(html, /INV-00001/);
  assert.match(html, /Previous Due/);
  assert.match(html, /Invoice Amount/);
  assert.match(html, /Payment Received/);
  assert.match(html, /Remaining Due/);
  assert.match(html, /Payment Date/);
  assert.match(html, /2026-09-19/);
  assert.match(html, /UTR123456/);
  assert.match(html, /UPI/);
  assert.doesNotMatch(html, /Paid to/);

  const so10006 = {
    id: "so-10006",
    order_number: "SO-10006",
    customer_name: "MHASWADKAR SARAF PRIVATE LIMITED",
    total: 49560,
    previous_due: 0,
    amount_paid: 48720,
    current_due: 0,
    payment_method: "credit",
    payment_status: "paid",
    created_at: "2026-10-26T10:00:00.000Z",
  };
  const slip = InvoicePrint.receiptSlipFromInvoice(so10006);
  assert.equal(slip.amount, 48720);
  assert.equal(slip.previous_due, 0);
  assert.equal(slip.invoice_amount, 49560);
  assert.equal(slip.remaining_due, 840);
  assert.equal(slip.entry_no, "—");
  assert.notEqual(slip.entry_no, "PR");
  const reprint = InvoicePrint.voucherBody(
    {
      ...slip,
      entry_type: "receipt",
      party_name: so10006.customer_name,
      payment_date: "2026-10-26",
    },
    ctx,
  );
  assert.match(reprint, /PAYMENT RECEIPT/);
  assert.match(reprint, /SO-10006/);
  assert.match(reprint, /₹840\.00/);
  assert.doesNotMatch(reprint, /Remaining Due<\/td><td class="inv-num">₹0\.00/);
  assert.equal(
    InvoicePrint.receiptRemainingFromInvoice({
      total: 49560,
      previous_due: 0,
      amount_paid: 10000,
      current_due: 29560,
    }),
    39560,
  );
  const named = InvoicePrint.receiptSlipFromInvoice({
    ...so10006,
    payments: [
      {
        entry_no: "PR-00012",
        entry_type: "receipt",
        amount: 48720,
        payment_method: "upi",
        invoice_no: "SO-10006",
      },
    ],
  });
  assert.equal(named.entry_no, "PR-00012");
  assert.equal(named.payment_method, "upi");
  assert.equal(named.remaining_due, 840);
  const collect = InvoicePrint.receiptSlipFromInvoice({
    ...so10006,
    receipt: {
      entryNo: "PR-00006",
      amount: 48720,
      method: "cash",
      previous_due: 60000,
      invoice_amount: 49560,
      remaining_due: 11280,
    },
  });
  assert.equal(collect.entry_no, "PR-00006");
  assert.equal(collect.previous_due, 60000);
  assert.equal(collect.remaining_due, 11280);
  assert.equal(collect.payment_method, "cash");

  const payment = { ...receipt, entry_no: "PAY-2001", entry_type: "payment", party_name: "Spice Traders" };
  const payHtml = InvoicePrint.voucherBody(payment, ctx);
  assert.match(payHtml, /PAYMENT VOUCHER/);
  assert.match(payHtml, /Paid to/);
  assert.match(payHtml, /Spice Traders/);
  assert.doesNotMatch(payHtml, /Received from/);

  const doc = InvoicePrint.voucherDocument(receipt, ctx);
  assert.match(doc, /PR-00001/);
  assert.match(doc, /window\.print\(\)/);

  const edited = InvoicePrint.voucherBody(
    { ...receipt, payment_date: "2026-09-09", created_at: "2026-09-19T10:00:00.000Z" },
    ctx,
  );
  assert.match(edited, /2026-09-09/);
  assert.doesNotMatch(edited, /2026-09-19/);
  assert.equal(InvoicePrint.ymdFromValue("09/09/2026"), "2026-09-09");
  assert.equal(InvoicePrint.ymdFromValue("2026-09-08T18:30:00.000Z"), "2026-09-09");
  const officeDate = InvoicePrint.officeInvoiceBody(
    {
      order_number: "SO-1",
      total: 100,
      payments: [
        {
          entry_no: "RCP-1002",
          entry_type: "receipt",
          amount: 100,
          payment_date: "2026-09-09",
          created_at: "2026-09-19T10:00:00.000Z",
        },
      ],
      lines: [],
    },
    ctx,
  );
  assert.doesNotMatch(officeDate, /Payments till date/);
  assert.doesNotMatch(officeDate, /RCP-1002/);
  assert.match(officeDate, /Payment Made/);
  assert.match(officeDate, /This is a computer-generated invoice\. No signature is required\./);
});

test("invoice due rows use previous due + invoice − payment", () => {
  const InvoicePrint = loadInvoicePrint();
  const due = InvoicePrint.invoiceDueFigures({
    total: 5000,
    previous_due: 10000,
    amount_paid: 3000,
    subtotal: 4800,
    discount: 100,
    gst: 300,
  });
  assert.equal(due.previous, 10000);
  assert.equal(due.paid, 3000);
  assert.equal(due.current, 2000);
  assert.equal(due.account, 12000);
  const html = InvoicePrint.invoiceDueRowsHtml(
    { total: 5000, previous_due: 10000, amount_paid: 3000, payment_reference: "UTR123456", payment_date: "2026-09-19" },
    (n) => `₹${Number(n).toFixed(2)}`,
    (v) => String(v),
  );
  assert.match(html, /Previous due/);
  assert.match(html, /Total due/);
  assert.match(html, /UTR123456/);

  const cashPaid = InvoicePrint.invoiceDueFigures({
    total: 840,
    payment_method: "upi",
    payment_status: "paid",
    amount_paid: 0,
  });
  assert.equal(cashPaid.paid, 840);
  assert.equal(cashPaid.current, 0);

  const creditOpen = InvoicePrint.invoiceDueFigures({
    total: 840,
    payment_method: "credit",
    payment_status: "unpaid",
    amount_paid: 0,
  });
  assert.equal(creditOpen.paid, 0);
  assert.equal(creditOpen.current, 840);

  const office = InvoicePrint.officeInvoiceBody(
    {
      order_number: "SO-10042",
      total: 840,
      payment_method: "upi",
      payment_status: "paid",
      amount_paid: 0,
      lines: [],
    },
    {
      company: { name: "ATAV Spices" },
      customers: [],
      items: [],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(office, /class="off-paid"/);
  assert.match(office, /Payment Made/);
  assert.doesNotMatch(office, /Payments till date/);
  assert.doesNotMatch(office, /<th>Entry<\/th>/);
  assert.match(office, /\(\-\) ₹840\.00/);
  assert.match(office, /Total due/);
});

test("office invoice keeps payment made and total due without the ledger list", () => {
  const InvoicePrint = loadInvoicePrint();
  const html = InvoicePrint.officeInvoiceBody(
    {
      order_number: "SO-10003",
      customer_name: "Swami Masale",
      total: 40000,
      payment_method: "credit",
      payment_status: "partial",
      amount_paid: 0,
      previous_due: 0,
      customer_outstanding: 14000,
      payments: [
        {
          entry_no: "RCP-1002",
          entry_type: "receipt",
          party_name: "Swami Masale",
          amount: 26000,
          payment_method: "cash",
          reference_type: "manual",
          invoice_no: "SO-10003",
          notes: "cash payment recived M.Mulani sir",
          created_at: "2026-09-19T06:42:00.000Z",
        },
      ],
      lines: [],
    },
    {
      company: { name: "ATAV TELECOM" },
      customers: [],
      items: [],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v ?? ""),
    },
  );
  assert.match(html, /Invoice total/);
  assert.match(html, /Payment Made/);
  assert.doesNotMatch(html, /Payments till date/);
  assert.doesNotMatch(html, /RCP-1002/);
  assert.doesNotMatch(html, /cash payment recived M\.Mulani sir/);
  assert.match(html, /Swami Masale/);
  assert.match(html, /₹26000\.00|₹26,000\.00/);
  assert.match(html, /Total due/);
  assert.match(html, /₹14000\.00|₹14,000\.00/);
  assert.match(html, /This is a computer-generated invoice\. No signature is required\./);
  const due = InvoicePrint.invoiceDueFigures({
    order_number: "SO-10003",
    total: 40000,
    payments: [{ entry_no: "RCP-1002", entry_type: "receipt", amount: 26000, invoice_no: "SO-10003" }],
    customer_outstanding: 14000,
  });
  assert.equal(due.paid, 26000);
  assert.equal(due.current, 14000);
});

test("unpaid invoice does not show another customer's receipt as Payment Made", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    id: "so-10008",
    order_number: "SO-10008",
    customer_name: "majhar mulani",
    customer_id: "cust-majhar",
    total: 1200,
    previous_due: 0,
    amount_paid: 0,
    payment_method: "credit",
    payment_status: "unpaid",
    subtotal: 1200,
    gst: 0,
    payments: [
      {
        entry_no: "PR-00009",
        entry_type: "receipt",
        amount: 600,
        invoice_no: "SO-10001",
        notes: "SO-10001",
        reference_id: "so-old",
        payment_date: "2026-11-29",
      },
    ],
  };
  const due = InvoicePrint.invoiceDueFigures(order);
  assert.equal(due.paid, 0);
  assert.equal(due.current, 1200);
  assert.equal(due.previous, 0);
  const html = InvoicePrint.officeInvoiceBody(order, {
    company: { name: "OM Printing Press" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  });
  assert.match(html, /Payment Made/);
  assert.match(html, /Total due/);
  assert.doesNotMatch(html, /₹600\.00|₹600/);
  const linked = InvoicePrint.invoiceDueFigures({
    ...order,
    amount_paid: 600,
    payment_status: "partial",
    payment_method: "cash",
    payments: [
      {
        entry_no: "PR-00010",
        entry_type: "receipt",
        amount: 600,
        invoice_no: "SO-10008",
        notes: "SO-10008",
        reference_id: "so-10008",
      },
    ],
  });
  assert.equal(linked.paid, 600);
  assert.equal(linked.current, 600);
});

test("Payment Made is this invoice after discount, not previous due bundled in", () => {
  const InvoicePrint = loadInvoicePrint();
  const due = InvoicePrint.invoiceDueFigures({
    total: 12980,
    previous_due: 4720,
    amount_paid: 17700,
    payment_method: "upi",
    payment_status: "paid",
    subtotal: 11000,
    gst: 1980,
    discount: 4000,
  });
  assert.equal(due.total, 12980);
  assert.equal(due.paid, 12980);
  assert.equal(due.current, 0);
  assert.equal(due.account, 0);
  assert.equal(due.previous, 4720);
  const html = InvoicePrint.invoiceDueRowsHtml(
    {
      total: 12980,
      previous_due: 4720,
      amount_paid: 17700,
      payment_method: "upi",
      payment_status: "paid",
    },
    (n) => `₹${Number(n).toFixed(2)}`,
    (v) => String(v),
  );
  assert.match(html, /Payment Made/);
  assert.match(html, /₹12980\.00|₹12,980\.00/);
  assert.doesNotMatch(html, /₹17700\.00|₹17,700\.00/);
});

test("printed invoice shows item description from the bill line", () => {
  const InvoicePrint = loadInvoicePrint();
  const ctx = {
    company: { name: "QTECH ISP CONSULTANCY" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const order = {
    order_number: "SO-SMS",
    total: 12980,
    subtotal: 11000,
    gst: 1980,
    payment_method: "upi",
    payment_status: "paid",
    amount_paid: 12980,
    lines: [
      {
        item_name: "BULK SMS",
        quantity_gm: 120000,
        unit: "NOS",
        rate_per_kg: 0.09166667,
        amount: 11000,
        gst_rate: 18,
        gst_amount: 1980,
        notes: "120000 promotional SMS · 30 day validity",
      },
    ],
  };
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(office, /120000 promotional SMS/);
  const thermal = InvoicePrint.invoiceBody(order, ctx);
  assert.match(thermal, /120000 promotional SMS/);
});

test("Paid invoice Total due is this bill remaining, not older customer due", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10004",
    customer_name: "majhar",
    total: 2850,
    previous_due: 1900,
    amount_paid: 2850,
    payment_method: "cash",
    payment_status: "paid",
    payment_date: "2026-10-06",
    subtotal: 2850,
    gst: 0,
  };
  const due = InvoicePrint.invoiceDueFigures(order);
  assert.equal(due.previous, 1900);
  assert.equal(due.paid, 2850);
  assert.equal(due.current, 0);
  const html = InvoicePrint.invoiceDueRowsHtml(order, (n) => `₹${Number(n).toFixed(2)}`, (v) => String(v));
  assert.match(html, /Previous due/);
  assert.match(html, /₹1,900\.00|₹1900\.00/);
  assert.match(html, /Payment Made/);
  assert.match(html, /₹2,850\.00|₹2850\.00/);
  assert.match(html, /Total due/);
  assert.match(html, /₹0\.00/);
});

test("Walk-in cafe bill does not carry house outstanding onto Total due", () => {
  const InvoicePrint = loadInvoicePrint();
  const due = InvoicePrint.invoiceDueFigures({
    customer_name: "Walk-in",
    total: 100,
    previous_due: 5994.95,
    amount_paid: 594.5,
    customer_outstanding: 5994.95,
    payment_method: "cash",
    payment_status: "paid",
    payments: [
      { entry_no: "RCP-OLD", entry_type: "receipt", amount: 494.5, notes: "old walk-in" },
    ],
  });
  assert.equal(due.previous, 0);
  assert.equal(due.paid, 100);
  assert.equal(due.current, 0);
  const html = InvoicePrint.invoiceDueRowsHtml(
    {
      customer_name: "Walk-in",
      total: 100,
      previous_due: 5994.95,
      amount_paid: 100,
      customer_outstanding: 5994.95,
      payment_method: "cash",
      payment_status: "paid",
    },
    (n) => `₹${Number(n).toFixed(2)}`,
    (v) => String(v),
  );
  assert.match(html, /Previous due/);
  assert.match(html, /₹0\.00/);
  assert.match(html, /Current invoice/);
  assert.match(html, /₹100\.00/);
  assert.match(html, /Payment Made/);
  assert.match(html, /Total due/);
});

test("thermal invoice HTML shows IGST for inter-state supply", () => {
  const InvoicePrint = loadInvoicePrint();
  const html = InvoicePrint.invoiceBody(
    {
      order_number: "SO-20001",
      customer_name: "Delhi Traders",
      customer_gstin: "07AABCU9603R1ZX",
      subtotal: 1000,
      gst: 180,
      total: 1180,
      payment_method: "cash",
      payment_status: "paid",
      created_at: "2026-08-30T10:30:00.000Z",
      lines: [{ item_name: "Test", quantity_gm: 1000, rate_per_kg: 1000, amount: 1000, gst_rate: 18 }],
    },
    {
      company: { name: "ATAV Spices", gstin: "27AABCU9603R1ZX", state: "Maharashtra" },
      customers: [{ id: "c1", gstin: "07AABCU9603R1ZX", state: "Delhi" }],
      items: [],
      formatDateTime: (v) => String(v),
      money: (n) => `₹${Number(n).toFixed(2)}`,
      escapeHtml: (v) => String(v),
    },
  );
  assert.match(html, /IGST @ 18%/);
  assert.doesNotMatch(html, /CGST @ 9%/);
});
test("invoice HSN uses item hsn ahead of SKU code", () => {
  const InvoicePrint = loadInvoicePrint();
  const lines = InvoicePrint.enrichLines(
    {
      lines: [{ item_name: "Turmeric", item_id: "i1", quantity_gm: 1000, rate_per_kg: 100, amount: 100, gst_rate: 5 }],
    },
    [{ id: "i1", code: "SP-007", hsn: "0910", gst_rate: 5 }],
  );
  assert.equal(lines[0].hsn, "0910");
});

test("invoice without shop GSTIN hides zero GST rows and HSN", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10008",
    customer_name: "majhar mulani",
    subtotal: 1200,
    gst: 0,
    total: 1200,
    payment_method: "credit",
    payment_status: "unpaid",
    amount_paid: 0,
    lines: [
      {
        item_name: "star flex",
        quantity_gm: 100,
        rate_per_kg: 12,
        amount: 1200,
        gst_rate: 0,
        hsn: "FP-007",
        unit: "SQFT",
      },
    ],
  };
  const ctx = {
    company: { name: "OM Printing Press" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const html = InvoicePrint.invoiceBody(order, ctx);
  assert.match(html, /star flex/);
  assert.match(html, /Grand total/);
  assert.match(html, /Taxable value/);
  assert.doesNotMatch(html, /HSN/);
  assert.doesNotMatch(html, /FP-007/);
  assert.doesNotMatch(html, /Taxable @/);
  assert.doesNotMatch(html, /CGST/);
  assert.doesNotMatch(html, /SGST/);
  assert.doesNotMatch(html, /Total GST/);
  assert.doesNotMatch(html, /GST 0%/);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(office, /star flex/);
  assert.doesNotMatch(office, /HSN/);
  assert.doesNotMatch(office, /FP-007/);
  assert.doesNotMatch(office, /class="off-gst"/);
  assert.doesNotMatch(office, />Tax</);
  const registered = InvoicePrint.invoiceBody(order, {
    ...ctx,
    company: { name: "OM Printing Press", gstin: "27AAAAA0000A1Z5" },
  });
  assert.match(registered, /HSN FP-007/);
  assert.match(registered, /Taxable @ 0%/);
  assert.match(registered, /CGST @ 0%/);
  assert.match(registered, /SGST @ 0%/);
  assert.match(registered, /Total GST/);
  const taxed = InvoicePrint.invoiceBody(
    {
      ...order,
      gst: 216,
      total: 1416,
      lines: [{ ...order.lines[0], gst_rate: 18, gst_amount: 216 }],
    },
    ctx,
  );
  assert.doesNotMatch(taxed, /HSN/);
  assert.match(taxed, /CGST @ 9%/);
  assert.match(taxed, /Total GST/);
});

test("invoices print the computer-generated line and only enabled signature or stamp images", () => {
  const InvoicePrint = loadInvoicePrint();
  const sig = "data:image/png;base64,SIG";
  const stamp = "data:image/jpeg;base64,STAMP";
  const order = {
    order_number: "SO-9",
    customer_name: "Ramesh Traders",
    total: 10,
    payment_method: "cash",
    payment_status: "paid",
    lines: [],
  };
  const base = {
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const hidden = InvoicePrint.officeInvoiceBody(order, {
    ...base,
    company: {
      name: "Shop A",
      invoice_signature_url: sig,
      invoice_stamp_url: stamp,
      invoice_signature_enabled: 0,
      invoice_stamp_enabled: 0,
    },
  });
  assert.match(hidden, /class="off-generated"/);
  assert.match(hidden, /This is a computer-generated invoice\. No signature is required\./);
  assert.doesNotMatch(hidden, /data:image\/png;base64,SIG/);
  assert.doesNotMatch(hidden, /data:image\/jpeg;base64,STAMP/);
  assert.doesNotMatch(hidden, /Payments till date/);

  const shown = InvoicePrint.officeInvoiceBody(order, {
    ...base,
    company: {
      name: "Shop A",
      invoice_signature_url: sig,
      invoice_stamp_url: stamp,
      invoice_signature_enabled: 1,
      invoice_stamp_enabled: "1",
    },
  });
  assert.match(shown, /class="off-sign-img"/);
  assert.match(shown, /class="off-stamp-img"/);
  assert.match(shown, /data:image\/png;base64,SIG/);
  assert.match(shown, /data:image\/jpeg;base64,STAMP/);
  const signAt = shown.indexOf("off-sign-img");
  const footerAt = shown.indexOf("off-generated");
  assert.ok(signAt > 0 && footerAt > signAt);

  const otherShop = InvoicePrint.officeInvoiceBody(order, {
    ...base,
    company: { name: "Shop B" },
  });
  assert.doesNotMatch(otherShop, /data:image\/png;base64,SIG/);
  assert.doesNotMatch(otherShop, /off-sign-img/);

  const bad = InvoicePrint.officeInvoiceBody(order, {
    ...base,
    company: {
      name: "Shop A",
      invoice_signature_url: "https://evil.example/sig.png",
      invoice_signature_enabled: 1,
    },
  });
  assert.doesNotMatch(bad, /off-sign-img/);
  assert.doesNotMatch(bad, /evil\.example/);

  const slip = InvoicePrint.invoiceBody(order, {
    ...base,
    company: {
      name: "Shop A",
      invoice_signature_url: sig,
      invoice_signature_enabled: 1,
      invoice_stamp_url: stamp,
      invoice_stamp_enabled: 0,
    },
  });
  assert.match(slip, /class="inv-generated"/);
  assert.match(slip, /This is a computer-generated invoice\. No signature is required\./);
  assert.match(slip, /class="inv-sign-img"/);
  assert.doesNotMatch(slip, /inv-stamp-img/);
  const both = InvoicePrint.thermalInvoiceDocument(order, {
    ...base,
    company: {
      name: "Shop A",
      invoice_signature_url: sig,
      invoice_signature_enabled: 1,
      invoice_stamp_url: stamp,
      invoice_stamp_enabled: 1,
    },
  });
  const stampAt = both.indexOf('class="inv-stamp-img"');
  const slipSignAt = both.indexOf('class="inv-sign-img"');
  assert.ok(stampAt > 0 && slipSignAt > stampAt);
  assert.match(both, /class="inv-marks inv-marks-mix"/);
  assert.match(both, /\.inv-marks-mix \.inv-sign-img \{ position: absolute;/);
  assert.doesNotMatch(slip, /inv-marks-mix/);
  const officeDoc = InvoicePrint.officeInvoiceDocument(order, {
    ...base,
    company: {
      name: "Shop A",
      invoice_signature_url: sig,
      invoice_signature_enabled: 1,
      invoice_stamp_url: stamp,
      invoice_stamp_enabled: 1,
    },
  });
  const officeStamp = officeDoc.indexOf('class="off-stamp-img"');
  const officeSign = officeDoc.indexOf('class="off-sign-img"');
  assert.ok(officeStamp > 0 && officeSign > officeStamp);
  assert.match(officeDoc, /class="off-marks off-marks-mix"/);
  assert.match(officeDoc, /\.off-marks-mix \.off-sign-img \{ position: absolute;/);
  assert.doesNotMatch(slip, /Payments till date/);
  const thermal = InvoicePrint.thermalInvoiceDocument(order, {
    ...base,
    company: { name: "Shop A" },
  });
  assert.match(thermal, /size: 80mm auto/);
  assert.match(thermal, /This is a computer-generated invoice\. No signature is required\./);
});

test("POS slip and official bill print customer notes and terms from the shop profile", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-2001",
    customer_name: "Walk-in",
    subtotal: 100,
    gst: 5,
    total: 105,
    payment_method: "cash",
    payment_status: "paid",
    created_at: "2026-09-07T10:00:00.000Z",
    lines: [{ item_name: "Test", quantity_gm: 500, rate_per_kg: 200, amount: 100, gst_rate: 5 }],
  };
  const ctx = {
    company: {
      name: "ATAV Spices",
      invoice_footer: "Thank you.\nVisit again.",
      invoice_terms: "No returns after 7 days.\nCheck weight on delivery.",
    },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v),
  };
  const slip = InvoicePrint.invoiceBody(order, ctx);
  assert.match(slip, /class="inv-footer"/);
  assert.match(slip, /Thank you\.<br>Visit again\./);
  assert.match(slip, /class="inv-terms"/);
  assert.match(slip, /Terms &amp; conditions|Terms & conditions/);
  assert.match(slip, /No returns after 7 days\.<br>Check weight on delivery\./);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(office, /class="off-note"/);
  assert.match(office, /Thank you\.<br>Visit again\./);
  assert.match(office, /No returns after 7 days\.<br>Check weight on delivery\./);
  const blank = InvoicePrint.invoiceBody(order, { ...ctx, company: { name: "ATAV Spices" } });
  assert.match(blank, /Thank you for your business/);
  assert.doesNotMatch(blank, /class="inv-terms"/);
});

test("POS slip and official bill print the shop payment QR for customers to pay", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-2101",
    customer_name: "Walk-in",
    subtotal: 100,
    gst: 5,
    total: 105,
    payment_method: "upi",
    payment_status: "paid",
    created_at: "2026-09-07T10:00:00.000Z",
    lines: [{ item_name: "Test", quantity_gm: 500, rate_per_kg: 200, amount: 100, gst_rate: 5 }],
  };
  const qr = "data:image/png;base64,iVBORw0KGgo=";
  const ctx = {
    company: { name: "ATAV Spices", payment_qr_url: qr, payment_upi: "shop@upi" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const slip = InvoicePrint.invoiceBody(order, ctx);
  assert.match(slip, /class="inv-pay-qr"/);
  assert.match(slip, /Scan to pay/);
  assert.match(slip, /data:image\/png;base64,iVBORw0KGgo=/);
  assert.match(slip, /shop@upi/);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(office, /class="off-pay-qr"/);
  assert.match(office, /Scan to pay/);
  assert.match(office, /shop@upi/);
  const none = InvoicePrint.invoiceBody(order, { ...ctx, company: { name: "ATAV Spices" } });
  assert.doesNotMatch(none, /inv-pay-qr/);
  assert.doesNotMatch(none, /javascript:/);
});

test("pharmacy licences print on thermal and office invoices", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-MED-1",
    customer_name: "Walk-in",
    payment_method: "cash",
    payment_status: "paid",
    subtotal: 50,
    gst: 0,
    total: 50,
    created_at: "2026-09-13",
    lines: [{ item_name: "Paracetamol 500mg", quantity_gm: 1, rate_per_kg: 50, amount: 50, gst_rate: 0, unit: "PCS" }],
  };
  const ctx = {
    company: {
      name: "ABC MEDICAL",
      address: "Shop 12, Main Road",
      phone: "9876543210",
      gstin: "27AAAAA0000A1Z5",
      drug_licence_no: "20B/MH/12345",
      fssai_licence_no: "11223344556677",
      ndps_licence_no: "NDPS-9",
    },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const thermal = InvoicePrint.invoiceBody(order, ctx);
  assert.match(thermal, /ABC MEDICAL/);
  assert.match(thermal, /Shop 12, Main Road/);
  assert.match(thermal, /Ph: 9876543210/);
  assert.match(thermal, /GSTIN: 27AAAAA0000A1Z5/);
  assert.match(thermal, /Drug Lic\.: 20B\/MH\/12345/);
  assert.match(thermal, /FSSAI: 11223344556677/);
  assert.match(thermal, /NDPS: NDPS-9/);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(office, /Drug Lic\.: 20B\/MH\/12345/);
  assert.match(office, /FSSAI: 11223344556677/);
  assert.match(office, /NDPS: NDPS-9/);
});

test("pharmacy bill prints customer, doctor/Rx, and medicine columns", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-RX-1",
    customer_name: "Ramesh Patil",
    customer_mobile: "9876543210",
    customer_address: "12 Main Road, Pune",
    doctor_rx: "Dr. Shah / Rx-441",
    payment_method: "cash",
    payment_status: "paid",
    subtotal: 36,
    gst: 4.32,
    total: 40.32,
    created_at: "2026-09-13",
    lines: [
      {
        item_name: "Paracetamol 500mg",
        quantity_gm: 2,
        rate_per_kg: 18,
        amount: 36,
        gst_rate: 12,
        mrp: 40,
        batch_no: "PCM09",
        expiry_date: "2027-09-30",
        pack_label: "10 Tab",
        unit: "PCS",
      },
    ],
  };
  const ctx = {
    company: { name: "ABC MEDICAL" },
    businessMeta: { category: "Medical", name: "ABC MEDICAL" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const thermal = InvoicePrint.invoiceBody(order, ctx);
  assert.match(thermal, /Ramesh Patil/);
  assert.match(thermal, /Mobile No\./);
  assert.match(thermal, /9876543210/);
  assert.match(thermal, /12 Main Road, Pune/);
  assert.match(thermal, /Dr\. Shah \/ Rx-441/);
  assert.match(thermal, /Paracetamol 500mg/);
  assert.match(thermal, /PCM09/);
  assert.match(thermal, /09\/27/);
  assert.match(thermal, /10 Tab/);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(office, /Batch No\./);
  assert.match(office, /Doctor \/ Rx: Dr\. Shah \/ Rx-441/);
  assert.match(office, /PCM09/);
});

test("QR invoice prints 3 pcs × rate as gross, then header discount", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "QRO-T4ZVZY",
    customer_name: "Majhar",
    table_no: "3",
    subtotal: 170,
    discount: 130,
    gst: 0,
    total: 170,
    payment_method: "cash",
    payment_status: "unpaid",
    created_at: "2026-09-10T00:47:00.000Z",
    lines: [
      {
        item_name: "Masala Dosa",
        hsn: "FD-002",
        quantity_gm: 3,
        rate_per_kg: 100,
        unit: "PCS",
        amount: 170,
        gst_rate: 0,
      },
    ],
  };
  const ctx = {
    company: { name: "ABC cafe" },
    customers: [],
    items: [],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const figs = InvoicePrint.invoiceFigures(order, InvoicePrint.enrichLines(order, []));
  assert.equal(figs.subtotal, 300);
  assert.equal(figs.discount, 130);
  assert.equal(figs.total, 170);
  assert.equal(figs.lines[0].amount, 300);
  const html = InvoicePrint.invoiceBody(order, ctx);
  assert.match(html, /₹300\.00/);
  assert.match(html, /Discount/);
  assert.match(html, /₹130\.00/);
  assert.match(html, /₹170\.00/);
  assert.match(html, /3 pcs/);
});

test("bill discount on already-net lines does not inflate taxable value", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10003",
    customer_name: "Swami Masale",
    subtotal: 40000,
    discount: 10000,
    gst: 0,
    total: 30000,
    payment_method: "credit",
    payment_status: "partial",
    amount_paid: 0,
    previous_due: 0,
    current_due: 30000,
    created_at: "2026-09-19T01:11:00.000Z",
    lines: [
      {
        item_name: "POS SPICE",
        quantity_gm: 1,
        rate_per_kg: 40000,
        unit: "PCS",
        amount: 40000,
        gst_rate: 0,
        gst_amount: 0,
      },
    ],
  };
  const ctx = {
    company: { name: "ATAV TELECOM" },
    customers: [],
    items: [{ id: "i1", unit: "PCS", base_unit: "PCS" }],
    formatDateTime: () => "19 Sept 2026, 06:41 am",
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const figs = InvoicePrint.invoiceFigures(order, InvoicePrint.enrichLines(order, ctx.items));
  assert.equal(figs.subtotal, 40000);
  assert.equal(figs.discount, 10000);
  assert.equal(figs.total, 30000);
  const html = InvoicePrint.invoiceBody(order, ctx);
  assert.match(html, /₹40000\.00/);
  assert.match(html, /₹10000\.00/);
  assert.match(html, /₹30000\.00/);
  assert.doesNotMatch(html, /₹50000\.00/);
  assert.match(html, /UNPAID/);
  assert.doesNotMatch(html, /PARTIAL/);
});

test("spice grocery bills keep weight rows, not medicine layout or zero dates", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10001",
    customer_name: "Walk-in",
    customer_mobile: "0000000000",
    payment_method: "cash",
    payment_status: "paid",
    payment_date: "0000-00-00",
    amount_paid: 119.56,
    subtotal: 119.56,
    gst: 0,
    total: 119.56,
    created_at: "2026-09-19T19:12:00.000Z",
    lines: [
      {
        item_name: "Toor Dal",
        quantity_gm: 854,
        rate_per_kg: 140,
        amount: 119.56,
        gst_rate: 0,
        unit: "GM",
        batch_no: "—",
        expiry_date: "0000-00-00",
        pack_label: "1s",
        mrp: 140,
      },
    ],
  };
  const ctx = {
    company: { name: "SWAMI MASALE SASWAD" },
    businessMeta: { category: "Spices & masala", name: "SWAMI MASALE SASWAD" },
    customers: [],
    items: [],
    formatDate: (v) => String(v),
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const html = InvoicePrint.invoiceBody(order, ctx);
  assert.doesNotMatch(html, />Medicine</);
  assert.doesNotMatch(html, /Batch —/);
  assert.doesNotMatch(html, /Exp 00\/00/);
  assert.doesNotMatch(html, /Pack 1s/);
  assert.doesNotMatch(html, /0000-00-00/);
  assert.doesNotMatch(html, /0000000000/);
  assert.match(html, /Toor Dal/);
  assert.match(html, /854 g/);
  assert.match(html, /₹140\.00\/kg/);
  assert.match(html, /₹119\.56/);
  assert.match(html, /Payment date/);
  assert.equal(InvoicePrint.ymdFromValue("0000-00-00"), "");
  const due = InvoicePrint.invoiceDueRowsHtml(order, ctx.money, ctx.escapeHtml, ctx);
  assert.match(due, /2026-09-20/);
});

test("flex print sqft is qty × rate, not grams-per-kg", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10001",
    customer_name: "Majhar",
    customer_mobile: "9112090347",
    subtotal: 1.5,
    gst: 0,
    total: 1.5,
    payment_method: "credit",
    payment_status: "unpaid",
    amount_paid: 0,
    previous_due: 0,
    lines: [
      {
        item_name: "Flex Print",
        quantity_gm: 150,
        rate_per_kg: 10,
        amount: 1.5,
        gst_rate: 0,
        unit: "SQFT",
        mrp: 15,
      },
    ],
  };
  const ctx = {
    company: { name: "Print Shop" },
    businessMeta: { category: "Flex & Printing", business_type: "Printing Business" },
    customers: [],
    items: [{ id: "fp", name: "Flex Print", base_unit: "SQFT", gst_rate: 0, mrp: 15 }],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const html = InvoicePrint.invoiceBody(order, ctx);
  assert.equal(InvoicePrint.isPrintBill(order, ctx), true);
  const repaired = InvoicePrint.repairCountLineAmount({
    quantity_gm: 150,
    rate_per_kg: 10,
    amount: 1.5,
    gst_rate: 0,
    unit: "SQFT",
  });
  assert.equal(repaired.amount, 1500);
  assert.doesNotMatch(html, />Medicine</);
  assert.match(html, /150 sqft/);
  assert.match(html, /₹1500\.00/);
  assert.doesNotMatch(html, /₹1\.50/);
});

test("print flex invoice without stored unit shows sqft not g/kg", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "FP-2026-00001",
    customer_name: "majhar mulani",
    customer_type: "b2c",
    subtotal: 500,
    gst: 0,
    total: 500,
    payment_method: "upi",
    payment_status: "unpaid",
    amount_paid: 0,
    previous_due: 0,
    lines: [
      {
        item_name: "Flex 10.0000×5.0000 ft · ACP",
        quantity_gm: 50,
        rate_per_kg: 10,
        amount: 500,
        gst_rate: 0,
      },
    ],
  };
  const ctx = {
    company: { name: "OM Printing Press", address: "saswad, pune, Maharashtra 412301", phone: "8600909129" },
    businessMeta: {},
    customers: [],
    items: [],
    formatDateTime: () => "22/9/2026, 10:08:37 pm",
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
    invoiceLabel: (key) => key,
  };
  assert.equal(InvoicePrint.isPrintBill(order, ctx), true);
  const lines = InvoicePrint.enrichLines(order, [], ctx);
  assert.equal(lines[0].unit, "SQFT");
  const html = InvoicePrint.invoiceBody(order, ctx);
  assert.match(html, /TAX INVOICE/);
  assert.doesNotMatch(html, /invoice\.tax_invoice/);
  assert.match(html, /50 sqft/);
  assert.match(html, /₹10\.00\/sqft/);
  assert.match(html, /₹500\.00/);
  assert.doesNotMatch(html, />50 g</);
  assert.doesNotMatch(html, /50 g/);
  assert.doesNotMatch(html, /\/kg/);
});

test("print invoice shows dimensions, area, and rate per unit", () => {
  const InvoicePrint = loadInvoicePrint();
  const order = {
    order_number: "SO-10002",
    customer_name: "Walk-in",
    subtotal: 1000,
    gst: 180,
    total: 1180,
    extra_charges: 0,
    payment_method: "upi",
    payment_status: "paid",
    amount_paid: 1180,
    previous_due: 0,
    lines: [
      {
        item_name: "Frontlit flex",
        quantity_gm: 50,
        rate_per_kg: 20,
        amount: 1000,
        gst_rate: 18,
        unit: "SQFT",
        print_width: 10,
        print_height: 5,
        print_dim_unit: "ft",
        print_copies: 1,
        notes: "10 × 5 ft · 50 sqft",
      },
    ],
  };
  const ctx = {
    company: { name: "Print Shop" },
    businessMeta: { category: "Flex & Printing", business_type: "Printing Business" },
    customers: [],
    items: [{ id: "fp", name: "Frontlit flex", base_unit: "SQFT", gst_rate: 18, retail_rate: 20 }],
    formatDateTime: (v) => String(v),
    money: (n) => `₹${Number(n).toFixed(2)}`,
    escapeHtml: (v) => String(v ?? ""),
  };
  const html = InvoicePrint.invoiceBody(order, ctx);
  assert.match(html, /10 × 5 ft/);
  assert.match(html, /50 sqft/);
  assert.match(html, /₹20\.00\/sqft/);
  assert.match(html, /₹1000\.00/);
  const office = InvoicePrint.officeInvoiceBody(order, ctx);
  assert.match(office, /10 × 5 ft/);
  assert.match(office, /50 sqft/);
  assert.match(office, /₹20\.00\/sqft/);
});
