<?php

function pos_garment_variant_matrix($body) {
  $rows = $body["variants"] ?? null;
  if (!is_array($rows) || !$rows) return [];
  $out = [];
  $seen = [];
  $bars = [];
  foreach ($rows as $raw) {
    if (!is_array($raw)) continue;
    $size = function_exists("pos_garment_normalize_size") ? pos_garment_normalize_size($raw["size"] ?? "") : strtoupper(trim((string) ($raw["size"] ?? "")));
    if ($size === "") continue;
    $color = trim((string) ($raw["color"] ?? ""));
    $key = strtolower($color) . "|" . $size;
    if (isset($seen[$key])) throw new Exception("Duplicate variant " . trim($color . " " . $size));
    $seen[$key] = true;
    $barcode = trim((string) ($raw["barcode"] ?? ""));
    if ($barcode !== "") {
      $bk = strtolower($barcode);
      if (isset($bars[$bk])) throw new Exception("Duplicate barcode " . $barcode);
      $bars[$bk] = true;
    }
    $price = $raw["retail_rate"] ?? null;
    if ($price === "") $price = null;
    if ($price !== null && (float) $price < 0) throw new Exception("Invalid price for " . $size);
    $out[] = [
      "id" => trim((string) ($raw["id"] ?? "")),
      "size" => $size,
      "color" => $color,
      "barcode" => $barcode,
      "code" => substr(trim((string) ($raw["code"] ?? "")), 0, 64),
      "stock_gm" => max(0, (float) ($raw["stock_gm"] ?? 0)),
      "retail_rate" => $price === null ? null : (function_exists("pos_round8") ? pos_round8($price) : (float) $price),
    ];
  }
  if (!$out) throw new Exception("Choose at least one size");
  return $out;
}

function pos_stock_adjust_qty($kind, $quantity, $onHand, $setOnHand) {
  $k = strtolower(trim((string) ($kind ?? "adjustment")));
  if ($k === "") $k = "adjustment";
  $current = is_numeric($onHand) ? (float) $onHand : 0.0;
  if ($quantity === null || $quantity === "" || !is_numeric($quantity)) {
    return ["error" => "Item and quantity required"];
  }
  $qty = (float) $quantity;
  $removal = in_array($k, ["damaged", "expired", "returned"], true);
  if ($removal && $qty > 0) $qty = -$qty;
  $setFlag = $setOnHand !== null && $setOnHand !== "" && is_numeric($setOnHand) && (float) $setOnHand === 0.0;
  $setZero = !$removal && ($k === "adjustment" || $k === "opening") && ($setFlag || $qty === 0.0);
  if ($setZero) return ["qty" => $current == 0.0 ? 0.0 : -$current, "stock" => 0, "zero" => true];
  if ($qty == 0.0) return ["error" => "Item and quantity required"];
  if ($current <= 0 && $qty < 0) return ["qty" => 0, "stock" => 0, "zero" => true];
  if ($current + $qty < -0.0001) return ["error" => "Not enough stock for this adjustment"];
  return ["qty" => $qty, "stock" => $current + $qty, "zero" => false];
}

function pos_insert_apparel_variant($bid, $biz, $body, $variant, $image) {
  $id = pos_uuid();
  $n = pos_next_seq("item", $bid, 7);
  $code = $variant["code"] !== "" ? $variant["code"] : (pos_item_code_prefix($biz) . str_pad((string) $n, 3, "0", STR_PAD_LEFT));
  $unitRaw = trim((string) ($body["base_unit"] ?? $body["unit"] ?? ""));
  $unit = pos_item_unit($unitRaw !== "" ? $unitRaw : pos_default_item_unit($biz));
  $wearer = pos_item_wearer($body["wearer_type"] ?? "") ?: null;
  $retail = $variant["retail_rate"] === null ? pos_round8($body["retail_rate"] ?? 0) : $variant["retail_rate"];
  $b2b = pos_round8($body["b2b_rate"] ?? $retail);
  $category = trim((string) ($body["category"] ?? "")) ?: pos_default_item_category($biz);
  pos_q(
    "INSERT INTO items (
       id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit,
       purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, image_url, stock_gm,
       reorder_level_gm, status, business_id
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    "ssssssssssddddssddss",
    [
      $id, $code, trim((string) ($body["name"] ?? "")), $body["local_name"] ?? null, $category,
      $body["subcategory"] ?? null, $variant["color"] !== "" ? $variant["color"] : null, $variant["size"], $wearer, $unit,
      pos_round8($body["purchase_rate"] ?? 0), $retail, $b2b, (float) ($body["gst_rate"] ?? 5),
      trim((string) ($body["hsn"] ?? "")) ?: null,
      ($image === null || $image === "") ? null : $image,
      (float) $variant["stock_gm"], (float) ($body["reorder_level_gm"] ?? 0),
      pos_item_status($body["status"] ?? "active"), $bid,
    ]
  );
  try { pos_q("UPDATE items SET unit = ? WHERE id = ?", "ss", [$unit, $id]); } catch (Exception $e) { /* optional */ }
  $savedBody = $body;
  $savedBody["barcode"] = $variant["barcode"];
  $savedBody["size"] = $variant["size"];
  $savedBody["color"] = $variant["color"];
  $savedBody["barcode_qty"] = 0;
  if (function_exists("pos_assign_item_barcodes")) pos_assign_item_barcodes($bid, $id, $savedBody);
  pos_stamp_color_image($id, $variant["color_image"] ?? "");
  if (function_exists("pos_save_item_brand")) pos_save_item_brand($bid, $id, $savedBody);
  if (array_key_exists("mrp", $body)) {
    try { pos_q("UPDATE items SET mrp = ? WHERE id = ?", "ds", [pos_round8($body["mrp"]), $id]); } catch (Exception $e) { /* optional */ }
  }
  $rows = pos_q("SELECT * FROM items WHERE id = ? LIMIT 1", "s", [$id]);
  return $rows[0] ?? ["id" => $id];
}

function pos_update_apparel_variant($bid, $biz, $existing, $body, $variant, $image) {
  $unitRaw = trim((string) ($body["base_unit"] ?? $body["unit"] ?? ""));
  $unit = pos_item_unit($unitRaw !== "" ? $unitRaw : ($existing["base_unit"] ?? $existing["unit"] ?? "PCS"));
  $wearer = pos_item_wearer($body["wearer_type"] ?? "") ?: null;
  $retail = $variant["retail_rate"] === null ? pos_round8($body["retail_rate"] ?? 0) : $variant["retail_rate"];
  $b2b = pos_round8($body["b2b_rate"] ?? $retail);
  $category = trim((string) ($body["category"] ?? "")) ?: pos_default_item_category($biz);
  $imageSql = "";
  $imageType = "";
  $imageVal = [];
  if ($image !== null) {
    $imageSql = ", image_url=?";
    $imageType = "s";
    $imageVal = [$image === "" ? null : $image];
  }
  pos_q(
    "UPDATE items SET name=?, local_name=?, category=?, subcategory=?, color=?, size=?, wearer_type=?, base_unit=?,
       purchase_rate=?, retail_rate=?, b2b_rate=?, gst_rate=?, hsn=?, stock_gm=?, reorder_level_gm=?, status=?{$imageSql}
     WHERE id=? AND business_id=?",
    "ssssssssddddsdds{$imageType}ss",
    array_merge(
      [
        trim((string) ($body["name"] ?? $existing["name"] ?? "")), $body["local_name"] ?? null, $category,
        $body["subcategory"] ?? null, $variant["color"] !== "" ? $variant["color"] : null, $variant["size"], $wearer, $unit,
        pos_round8($body["purchase_rate"] ?? 0), $retail, $b2b, (float) ($body["gst_rate"] ?? 5),
        trim((string) ($body["hsn"] ?? "")) ?: null,
        (float) $variant["stock_gm"], (float) ($body["reorder_level_gm"] ?? ($existing["reorder_level_gm"] ?? 0)),
        pos_item_status($body["status"] ?? "active"),
      ],
      $imageVal,
      [$existing["id"], $bid]
    )
  );
  try { pos_q("UPDATE items SET unit = ? WHERE id = ?", "ss", [$unit, $existing["id"]]); } catch (Exception $e) { /* optional */ }
  $savedBody = $body;
  $savedBody["barcode"] = $variant["barcode"];
  $savedBody["size"] = $variant["size"];
  $savedBody["color"] = $variant["color"];
  $savedBody["barcode_qty"] = 0;
  if (function_exists("pos_assign_item_barcodes")) pos_assign_item_barcodes($bid, $existing["id"], $savedBody);
  pos_stamp_color_image($existing["id"], $variant["color_image"] ?? "");
  if (function_exists("pos_save_item_brand")) pos_save_item_brand($bid, $existing["id"], $savedBody);
  $rows = pos_q("SELECT * FROM items WHERE id = ? LIMIT 1", "s", [$existing["id"]]);
  return $rows[0] ?? $existing;
}

function pos_save_garment_variant_matrix($bid, $biz, $anchorId, $body, $matrix, $image) {
  $anchor = null;
  $family = [];
  if ($anchorId !== "") {
    $found = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$anchorId, $bid]);
    $anchor = $found[0] ?? null;
    if (!$anchor) throw new Exception("Item not found");
    $family = pos_q(
      "SELECT * FROM items WHERE business_id = ? AND name = ? AND COALESCE(wearer_type,'') = ?",
      "sss",
      [$bid, $anchor["name"], $anchor["wearer_type"] ?? ""]
    );
  }
  $byId = [];
  foreach ($family as $row) $byId[$row["id"]] = $row;
  $kept = [];
  $saved = [];
  foreach ($matrix as $variant) {
    $existing = ($variant["id"] !== "" && isset($byId[$variant["id"]])) ? $byId[$variant["id"]] : null;
    if (!$existing) {
      foreach ($family as $row) {
        $sameSize = function_exists("pos_garment_sizes_equal")
          ? pos_garment_sizes_equal($row["size"] ?? "", $variant["size"])
          : strtoupper(trim((string) ($row["size"] ?? ""))) === $variant["size"];
        $sameColor = strtolower(trim((string) ($row["color"] ?? ""))) === strtolower($variant["color"]);
        if ($sameSize && $sameColor) {
          $existing = $row;
          break;
        }
      }
    }
    $row = $existing
      ? pos_update_apparel_variant($bid, $biz, $existing, $body, $variant, $image)
      : pos_insert_apparel_variant($bid, $biz, $body, $variant, $image);
    if (!empty($row["id"])) {
      $kept[$row["id"]] = true;
      $saved[] = $row;
    }
  }
  foreach ($family as $row) {
    if (empty($kept[$row["id"]])) {
      pos_q("UPDATE items SET status = 'inactive' WHERE id = ? AND business_id = ?", "ss", [$row["id"], $bid]);
    }
  }
  return $saved;
}

function pos_normalize_pack_items($items) {
  if (!is_array($items)) return [];
  $out = [];
  foreach ($items as $row) {
    $itemId = trim((string) ($row["item_id"] ?? ""));
    $qty = (float) ($row["quantity_gm"] ?? 0);
    if ($itemId === "" || $qty <= 0) continue;
    $out[] = ["item_id" => $itemId, "quantity_gm" => $qty];
  }
  return $out;
}

function pos_stamp_color_image($id, $image) {
  $value = trim((string) $image);
  if ($id === "" || $value === "" || strlen($value) > 400000) return;
  if (!preg_match('/^(#(?:[0-9a-f]{3}|[0-9a-f]{6})|https?:\\/\\/|data:image\\/)/i', $value)) return;
  try {
    pos_q("UPDATE items SET color_image = ? WHERE id = ?", "ss", [$value, $id]);
  } catch (Exception $e) { /* optional column */ }
}

function pos_find_or_create_size_variant($bid, $parent, $size, $biz, $color = null) {
  $want = pos_garment_normalize_size($size);
  if ($want === "") throw new Exception("Size is required");
  $wantColor = $color === null ? (string) ($parent["color"] ?? "") : pos_garment_normalize_color($color);
  $rows = pos_q(
    "SELECT * FROM items WHERE business_id = ? AND name = ? AND COALESCE(color,'') = ? AND COALESCE(wearer_type,'') = ?",
    "ssss",
    [$bid, $parent["name"], $wantColor, $parent["wearer_type"] ?? ""]
  );
  foreach ($rows as $row) {
    if (pos_garment_sizes_equal($row["size"] ?? "", $want)) return $row;
  }
  $id = pos_uuid();
  $n = pos_next_seq("item", $bid, 7);
  $code = pos_item_code_prefix($biz) . str_pad((string) $n, 3, "0", STR_PAD_LEFT);
  $unit = pos_item_unit($parent["base_unit"] ?? $parent["unit"] ?? pos_default_item_unit($biz));
  pos_q(
    "INSERT INTO items (
       id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit,
       purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, image_url, stock_gm,
       reorder_level_gm, status, business_id
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    "ssssssssssddddssddss",
    [
      $id, $code, $parent["name"], $parent["local_name"] ?? null, $parent["category"] ?? pos_default_item_category($biz),
      $parent["subcategory"] ?? null, $wantColor !== "" ? $wantColor : null, $want, $parent["wearer_type"] ?? null, $unit,
      pos_round8($parent["purchase_rate"] ?? 0), pos_round8($parent["retail_rate"] ?? 0),
      pos_round8($parent["b2b_rate"] ?? 0), (float) ($parent["gst_rate"] ?? 5),
      $parent["hsn"] ?? null, $parent["image_url"] ?? null, 0, (float) ($parent["reorder_level_gm"] ?? 0),
      pos_item_status($parent["status"] ?? "active"), $bid,
    ]
  );
  try {
    pos_q("UPDATE items SET unit = ? WHERE id = ?", "ss", [$unit, $id]);
  } catch (Exception $e) { /* optional */ }
  if (is_file(__DIR__ . "/pos-advanced.php")) {
    require_once __DIR__ . "/pos-advanced.php";
    if (function_exists("pos_assign_item_barcodes")) {
      $tracked = ((int) ($parent["barcode_tracked"] ?? 0) === 1);
      if (!$tracked) {
        foreach ($rows as $row) {
          if ((int) ($row["barcode_tracked"] ?? 0) === 1) {
            $tracked = true;
            break;
          }
        }
      }
      pos_assign_item_barcodes($bid, $id, [
        "size" => $want,
        "color" => $wantColor,
        "mrp" => $parent["mrp"] ?? null,
        "barcode_tracked" => $tracked ? 1 : 0,
      ]);
    }
  }
  $image = "";
  foreach ($rows as $row) {
    $img = trim((string) ($row["color_image"] ?? ""));
    if ($img !== "") {
      $image = $img;
      break;
    }
  }
  $parentColor = pos_garment_normalize_color($parent["color"] ?? "");
  $sameColor = $color === null || strcasecmp($parentColor, $wantColor) === 0;
  pos_stamp_color_image($id, $image !== "" ? $image : ($sameColor ? ($parent["color_image"] ?? "") : ""));
  $created = pos_q("SELECT * FROM items WHERE id = ? LIMIT 1", "s", [$id]);
  return $created[0] ?? $parent;
}

function pos_barcodes_for_color($map, $color) {
  $prefix = strtolower(trim((string) $color)) . "|";
  $out = [];
  if (!is_array($map)) return $out;
  foreach ($map as $key => $val) {
    $raw = (string) $key;
    if (stripos($raw, $prefix) !== 0) continue;
    $size = pos_garment_normalize_size(substr($raw, strlen($prefix)));
    if ($size !== "") $out[$size] = $val;
  }
  return $out;
}

function pos_purchase_line_figures($gross, $itemGst, $line) {
  $base = max(0, (float) $gross);
  $discount = (float) ($line["discount"] ?? 0);
  if ($discount < 0) $discount = 0;
  if ($discount > $base) $discount = $base;
  $amount = pos_round8($base - $discount);
  $given = array_key_exists("gst_rate", $line) ? $line["gst_rate"] : ($line["gstRate"] ?? null);
  $gstRate = ($given === null || $given === "") ? (float) $itemGst : max(0, (float) $given);
  $gstAmount = pos_round8(($amount * $gstRate) / 100);
  return [
    "amount" => $amount,
    "discount" => $discount,
    "gstRate" => $gstRate,
    "gstAmount" => $gstAmount,
    "total" => pos_round8($amount + $gstAmount),
  ];
}

function pos_place_purchase_free_qty($rows, $freeQty) {
  $free = max(0, (float) $freeQty);
  foreach ($rows as $i => &$row) {
    $row["free_qty"] = $i === 0 ? $free : 0;
  }
  unset($row);
  return $rows;
}

function pos_spread_purchase_discount($rows, $parent, $discount) {
  $left = max(0, (float) $discount);
  foreach ($rows as &$row) {
    $gross = max(0, (float) pos_line_amount_for_item($row["quantity_gm"] ?? 0, $row["rate_per_kg"] ?? 0, $parent));
    $take = min($left, $gross);
    $row["discount"] = $take;
    $left -= $take;
  }
  unset($row);
  return $rows;
}

function pos_expand_garment_purchase_lines($bid, $lines, $biz) {
  $out = [];
  $apparel = function_exists("pos_is_apparel_shop") && pos_is_apparel_shop($biz);
  foreach ($lines as $line) {
    $matrix = $line["color_size_qtys"] ?? $line["colorSizeQtys"] ?? null;
    if ($apparel && is_array($matrix)) {
      $it = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$line["item_id"] ?? "", $bid]);
      $parent = $it[0] ?? null;
      if (!$parent) throw new Exception("Unknown item");
      if (is_file(__DIR__ . "/pos-advanced.php")) require_once __DIR__ . "/pos-advanced.php";
      $any = false;
      $made = [];
      foreach ($matrix as $colorName => $sizeQtys) {
        if (is_int($colorName)) continue;
        $color = pos_garment_normalize_color($colorName);
        $planned = pos_garment_plan_size_lines(is_array($sizeQtys) ? $sizeQtys : [], [
          "rate" => $line["rate_per_kg"] ?? null,
          "generate_barcodes" => $line["generate_barcodes"] ?? $line["generateBarcodes"] ?? false,
          "barcodes_by_size" => pos_barcodes_for_color($line["barcodes_by_variant"] ?? $line["barcodesByVariant"] ?? [], $color),
          "allow_empty_barcodes" => $line["allow_empty_barcodes"] ?? $line["allowEmptyBarcodes"] ?? true,
        ]);
        foreach ($planned as $row) {
          $any = true;
          $item = pos_find_or_create_size_variant($bid, $parent, $row["size"], $biz, $color);
          $made[] = array_merge($line, [
            "item_id" => $item["id"],
            "quantity_gm" => $row["qty"],
            "rate_per_kg" => $row["rate"] ?? ($line["rate_per_kg"] ?? $item["purchase_rate"]),
            "barcodes" => $row["barcodes"],
            "generate_barcodes" => $row["generate_barcodes"],
            "allow_empty_barcodes" => $row["allow_empty_barcodes"],
            "size" => $row["size"],
            "color" => $color,
            "discount" => 0,
          ]);
        }
      }
      if (!$any) throw new Exception(($parent["name"] ?? "Item") . ": enter colour and size quantity");
      foreach (pos_place_purchase_free_qty(pos_spread_purchase_discount($made, $parent, $line["discount"] ?? 0), $line["free_qty"] ?? 0) as $spread) $out[] = $spread;
      continue;
    }
    $sizeQtys = $line["size_qtys"] ?? $line["sizeQtys"] ?? null;
    $looksLikeSizeMap = false;
    if (is_array($sizeQtys)) {
      foreach ($sizeQtys as $k => $v) {
        if (!is_int($k) && pos_garment_normalize_size((string) $k) !== "") {
          $looksLikeSizeMap = true;
          break;
        }
      }
    }
    if (!$apparel || !$looksLikeSizeMap) {
      $out[] = $line;
      continue;
    }
    $it = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$line["item_id"] ?? "", $bid]);
    $parent = $it[0] ?? null;
    if (!$parent) throw new Exception("Unknown item");
    if (is_file(__DIR__ . "/pos-advanced.php")) require_once __DIR__ . "/pos-advanced.php";
    $planned = pos_garment_plan_size_lines($sizeQtys, [
      "rate" => $line["rate_per_kg"] ?? null,
      "generate_barcodes" => $line["generate_barcodes"] ?? $line["generateBarcodes"] ?? false,
      "barcodes_by_size" => $line["barcodes_by_size"] ?? $line["barcodesBySize"] ?? [],
      "allow_empty_barcodes" => $line["allow_empty_barcodes"] ?? $line["allowEmptyBarcodes"] ?? true,
    ]);
    if (!$planned) throw new Exception(($parent["name"] ?? "Item") . ": enter size-wise quantity");
    $made = [];
    foreach ($planned as $row) {
      $item = pos_find_or_create_size_variant($bid, $parent, $row["size"], $biz);
      $made[] = array_merge($line, [
        "item_id" => $item["id"],
        "quantity_gm" => $row["qty"],
        "rate_per_kg" => $row["rate"] ?? ($line["rate_per_kg"] ?? $item["purchase_rate"]),
        "barcodes" => $row["barcodes"],
        "generate_barcodes" => $row["generate_barcodes"],
        "allow_empty_barcodes" => $row["allow_empty_barcodes"],
        "size" => $row["size"],
        "color" => $parent["color"] ?? "",
        "discount" => 0,
      ]);
    }
    foreach (pos_place_purchase_free_qty(pos_spread_purchase_discount($made, $parent, $line["discount"] ?? 0), $line["free_qty"] ?? 0) as $spread) $out[] = $spread;
  }
  if (!$out) throw new Exception("Enter at least one product with size-wise quantity");
  return $out;
}

function pos_insert_pack_lines($packId, $items, $bid) {
  $sort = 1;
  foreach ($items as $row) {
    $it = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$row["item_id"] ?? "", $bid]);
    $item = $it[0] ?? null;
    if (!$item) throw new Exception("Unknown item in pack");
    pos_q(
      "INSERT INTO pack_items (id, pack_id, item_id, quantity_gm, retail_rate, b2b_rate, sort_order, business_id)
       VALUES (?,?,?,?,?,?,?,?)",
      "sssdddis",
      [pos_uuid(), $packId, $item["id"], (float) ($row["quantity_gm"] ?? 0), (float) $item["retail_rate"], (float) $item["b2b_rate"], $sort++, $bid]
    );
  }
}

function pos_supplier_type($raw) {
  $allowed = ["Manufacturer", "Wholesaler", "Distributor", "Trader", "Farmer", "Other"];
  $value = trim((string) $raw);
  return in_array($value, $allowed, true) ? $value : null;
}

function pos_purchase_supplier_name($body, $supplier) {
  $typed = trim((string) ($body["supplier_name"] ?? ""));
  if (strlen($typed) > 180) $typed = substr($typed, 0, 180);
  if ($typed !== "") return $typed;
  return trim((string) ($supplier["name"] ?? ""));
}

function pos_purchase_line_signature($row) {
  $qty = (int) round(((float) ($row["qty"] ?? $row["quantity_gm"] ?? 0)) * 1000);
  $free = (int) round(((float) ($row["freeQty"] ?? $row["free_qty"] ?? 0)) * 1000);
  $rate = (int) round(((float) ($row["rate"] ?? $row["rate_per_kg"] ?? 0)) * 10000);
  $gst = (int) round(((float) ($row["gstRate"] ?? $row["gst_rate"] ?? 0)) * 100);
  $discount = (int) round(((float) ($row["discount"] ?? 0)) * 100);
  $item = $row["item"] ?? [];
  $id = (string) ($item["id"] ?? $row["item_id"] ?? "");
  return "{$id}|{$qty}|{$free}|{$rate}|{$gst}|{$discount}";
}

function pos_purchase_same_lines($oldLines, $built, $existing, $subtotal, $gst, $total) {
  $close = function ($a, $b) {
    return abs(((float) $a) - ((float) $b)) < 0.02;
  };
  if (!$close($existing["subtotal"] ?? 0, $subtotal) || !$close($existing["gst"] ?? 0, $gst) || !$close($existing["total"] ?? 0, $total)) return false;
  $previous = is_array($oldLines) ? $oldLines : [];
  if (count($previous) !== count($built)) return false;
  $left = [];
  foreach ($previous as $row) $left[] = pos_purchase_line_signature($row);
  $right = [];
  foreach ($built as $row) $right[] = pos_purchase_line_signature($row);
  sort($left);
  sort($right);
  return $left === $right;
}

function pos_rename_supplier_on_purchases($bid, $id, $previous, $next) {
  $from = trim((string) $previous);
  $to = trim((string) $next);
  if ($id === "" || $from === "" || $to === "" || $from === $to) return;
  try {
    pos_q(
      "UPDATE purchases SET supplier_name = ? WHERE business_id = ? AND supplier_id = ? AND supplier_name = ?",
      "ssss",
      [$to, $bid, $id, $from]
    );
  } catch (Exception $e) {
    $msg = $e->getMessage();
    if (stripos($msg, "doesn't exist") === false && stripos($msg, "Unknown column") === false && stripos($msg, "Unknown table") === false) throw $e;
  }
  try {
    pos_q(
      "UPDATE account_ledger SET party_name = ? WHERE business_id = ? AND party_type = 'supplier' AND party_id = ? AND party_name = ?",
      "ssss",
      [$to, $bid, $id, $from]
    );
  } catch (Exception $e) {
    $msg = $e->getMessage();
    if (stripos($msg, "doesn't exist") === false && stripos($msg, "Unknown column") === false && stripos($msg, "Unknown table") === false) throw $e;
  }
}

function pos_supplier_write_fields($body) {
  $body = is_array($body) ? $body : [];
  if (function_exists("pos_ensure_supplier_profile_columns")) pos_ensure_supplier_profile_columns();
  $name = trim((string) ($body["name"] ?? ""));
  if ($name === "") return ["error" => "Supplier name is required"];
  if (strlen($name) > 180) $name = substr($name, 0, 180);
  $email = trim((string) ($body["email"] ?? ""));
  if ($email !== "" && (strlen($email) > 160 || !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $email))) {
    return ["error" => "Enter a valid email address."];
  }
  $cut = function ($key, $max) use ($body) {
    $value = trim((string) ($body[$key] ?? ""));
    if ($value === "") return null;
    return strlen($value) > $max ? substr($value, 0, $max) : $value;
  };
  $gstin = strtoupper(trim((string) ($body["gstin"] ?? "")));
  if (strlen($gstin) > 20) $gstin = substr($gstin, 0, 20);
  return [
    "name" => $name,
    "contact_name" => $cut("contact_name", 120),
    "mobile" => $cut("mobile", 15),
    "email" => $email !== "" ? strtolower($email) : null,
    "address" => $cut("address", 500),
    "city" => $cut("city", 80),
    "district" => $cut("district", 80),
    "state" => $cut("state", 64),
    "supplier_type" => pos_supplier_type($body["supplier_type"] ?? ""),
    "gstin" => $gstin !== "" ? $gstin : null,
  ];
}

function pos_customer_email_field($raw) {
  $s = trim((string) $raw);
  if ($s === "") return ["email" => null];
  if (strlen($s) > 160 || !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $s)) {
    return ["error" => "Enter a valid email address."];
  }
  return ["email" => strtolower($s)];
}

function pos_purchase_query($sql, $types, $params) {
  try {
    return pos_q($sql, $types, $params);
  } catch (Exception $e) {
    $msg = $e->getMessage();
    if (stripos($msg, "doesn't exist") !== false || stripos($msg, "Unknown column") !== false || stripos($msg, "Unknown table") !== false) return [];
    throw $e;
  }
}

function pos_resolve_purchase_line($line) {
  $rawQty = $line["purchase_qty"] ?? null;
  $hasPurchase = $rawQty !== null && $rawQty !== "" && is_numeric($rawQty);
  $conv = (float) ($line["conversion"] ?? 0);
  if ($conv <= 0) $conv = 1;
  if ($hasPurchase) {
    $bill = (float) $rawQty;
    $freeBill = max(0, (float) ($line["free_qty"] ?? 0));
    return [
      "billQty" => $bill,
      "stockQty" => round($bill * $conv, 3),
      "freeStock" => round($freeBill * $conv, 3),
      "conversion" => $conv,
      "purchaseUnit" => substr(trim((string) ($line["purchase_unit"] ?? "")), 0, 32),
      "purchaseQty" => $bill,
    ];
  }
  $stock = (float) ($line["quantity_gm"] ?? 0);
  return [
    "billQty" => $stock,
    "stockQty" => $stock,
    "freeStock" => max(0, (float) ($line["free_qty"] ?? 0)),
    "conversion" => 1,
    "purchaseUnit" => "",
    "purchaseQty" => $stock,
  ];
}

function pos_prepare_purchase_lines($bid, $lines) {
  $bizRows = pos_q("SELECT category, business_type, name FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
  $expanded = pos_expand_garment_purchase_lines($bid, $lines, $bizRows[0] ?? []);
  $built = [];
  foreach ($expanded as $line) {
    $it = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$line["item_id"] ?? "", $bid]);
    $item = $it[0] ?? null;
    if (!$item) throw new Exception("Unknown item");
    $packed = pos_resolve_purchase_line($line);
    $qty = (float) $packed["stockQty"];
    $billQty = (float) $packed["billQty"];
    $rate = pos_round8($line["rate_per_kg"] ?? $item["purchase_rate"]);
    $fig = pos_purchase_line_figures(pos_line_amount_for_item($billQty, $rate, $item), $item["gst_rate"] ?? 0, $line);
    $built[] = [
      "item" => $item,
      "qty" => $qty,
      "billQty" => $billQty,
      "rate" => $rate,
      "amount" => $fig["amount"],
      "discount" => $fig["discount"] ?? 0,
      "freeQty" => (float) $packed["freeStock"],
      "purchaseUnit" => $packed["purchaseUnit"],
      "conversion" => $packed["conversion"],
      "purchaseQty" => $packed["purchaseQty"],
      "gstRate" => $fig["gstRate"],
      "gstAmount" => $fig["gstAmount"],
      "total" => $fig["total"],
    ];
  }
  $subtotal = pos_round8(array_sum(array_column($built, "amount")));
  $gst = pos_round8(array_sum(array_column($built, "gstAmount")));
  return [$expanded, $built, $subtotal, $gst, pos_round8($subtotal + $gst)];
}

function pos_insert_purchase_stock($bid, $branchId, $uid, $purchaseId, $purchaseNumber, $supplier, $built, $expanded) {
  if (is_file(__DIR__ . "/pos-advanced.php")) require_once __DIR__ . "/pos-advanced.php";
  if (function_exists("pos_ensure_purchase_line_columns")) pos_ensure_purchase_line_columns();
  $barcodeCount = 0;
  foreach ($built as $idx => $line) {
    $lineId = pos_uuid();
    $src = $expanded[$idx] ?? [];
    $size = pos_garment_normalize_size($src["size"] ?? ($line["item"]["size"] ?? ""));
    $color = trim((string) ($src["color"] ?? ($line["item"]["color"] ?? "")));
    $freeQty = max(0, (float) ($line["freeQty"] ?? 0));
    $discount = max(0, (float) ($line["discount"] ?? 0));
    $storedFree = $freeQty;
    try {
      pos_q(
        "INSERT INTO purchase_lines (
           id, purchase_id, item_id, item_name, quantity_gm, rate_per_kg,
           gst_rate, amount, gst_amount, total_amount, discount, free_qty, business_id, size, color
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        "ssssddddddddsss",
        [
          $lineId, $purchaseId, $line["item"]["id"], pos_item_bill_name($line["item"]), $line["qty"], $line["rate"],
          $line["gstRate"], $line["amount"], $line["gstAmount"], $line["total"], $discount, $freeQty, $bid,
          $size !== "" ? $size : null, $color !== "" ? $color : null,
        ]
      );
    } catch (Exception $e) {
      $storedFree = 0;
      pos_q(
        "INSERT INTO purchase_lines (
           id, purchase_id, item_id, item_name, quantity_gm, rate_per_kg,
           gst_rate, amount, gst_amount, total_amount, business_id
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        "ssssdddddds",
        [
          $lineId, $purchaseId, $line["item"]["id"], pos_item_bill_name($line["item"]), $line["qty"], $line["rate"],
          $line["gstRate"], $line["amount"], $line["gstAmount"], $line["total"], $bid,
        ]
      );
    }
    pos_q("UPDATE items SET stock_gm = stock_gm + ? WHERE id = ? AND business_id = ?", "dss", [$line["qty"] + $storedFree, $line["item"]["id"], $bid]);
    try {
      pos_q(
        "UPDATE purchase_lines SET purchase_unit = ?, conversion = ?, purchase_qty = ? WHERE id = ?",
        "sdds",
        [
          ($line["purchaseUnit"] ?? "") !== "" ? $line["purchaseUnit"] : null,
          (float) ($line["conversion"] ?? 1),
          (float) ($line["purchaseQty"] ?? 0),
          $lineId,
        ]
      );
    } catch (Exception $e) { /* conversion columns arrive with schema */ }
    $packCode = strtoupper(preg_replace("/[^A-Z0-9]/", "", (string) ($line["purchaseUnit"] ?? "")));
    $packCodes = ["BOX", "CTN", "CARTON", "PKT", "PACKET", "PACK", "BAG", "CASE", "DOZ", "TIN", "JAR", "ROLL", "SET"];
    $itemPack = strtoupper(trim((string) ($line["item"]["pack_unit"] ?? "")));
    $upp = (int) ($line["item"]["units_per_pack"] ?? 0);
    if ((float) ($line["conversion"] ?? 0) > 1 && in_array($packCode, $packCodes, true) && $itemPack !== "STRIP" && $upp <= 1) {
      try {
        pos_q(
          "UPDATE items SET pack_unit = ?, units_per_pack = ?, base_unit = ? WHERE id = ? AND business_id = ? AND (units_per_pack IS NULL OR units_per_pack <= 1)",
          "sisss",
          [$line["purchaseUnit"], max(1, (int) round((float) $line["conversion"])), "PCS", $line["item"]["id"], $bid]
        );
      } catch (Exception $e) { /* optional pack columns */ }
    }
    if (function_exists("pos_create_purchase_batch")) {
      $batch = pos_create_purchase_batch($bid, $branchId ?? null, $uid, [
        "id" => $purchaseId, "purchase_number" => $purchaseNumber, "supplier_id" => $supplier["id"],
      ], $lineId, $line["item"], $line["qty"], $line["rate"], $src);
      if (is_array($batch["barcodes"] ?? null)) {
        foreach ($batch["barcodes"] as $bcRow) {
          if (!empty($bcRow["barcode"])) $barcodeCount++;
        }
      } elseif (!empty($batch["barcode"])) {
        $barcodeCount++;
      }
    }
  }
  return $barcodeCount;
}

function pos_unwind_purchase($bid, $purchase, $oldLines) {
  $id = $purchase["id"];
  $batches = pos_purchase_query(
    "SELECT id, qty_gm, remaining_gm FROM stock_batches WHERE business_id = ? AND purchase_id = ?",
    "ss",
    [$bid, $id]
  );
  foreach ($batches as $batch) {
    if ((float) ($batch["remaining_gm"] ?? 0) + 0.0001 < (float) ($batch["qty_gm"] ?? 0)) {
      throw new Exception("Some of this purchase was already sold or adjusted. It cannot be edited.");
    }
  }
  $used = pos_purchase_query(
    "SELECT id FROM item_barcodes WHERE business_id = ? AND purchase_id = ? AND used_at IS NOT NULL LIMIT 1",
    "ss",
    [$bid, $id]
  );
  if ($used) throw new Exception("Barcodes from this purchase were already used. It cannot be edited.");
  $need = [];
  foreach ($oldLines as $line) {
    $qty = (float) ($line["quantity_gm"] ?? 0) + max(0, (float) ($line["free_qty"] ?? 0));
    if ($qty == 0.0) continue;
    $itemId = (string) ($line["item_id"] ?? "");
    $need[$itemId] = ($need[$itemId] ?? 0) + $qty;
  }
  foreach ($need as $itemId => $qty) {
    $rows = pos_q("SELECT name, stock_gm FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$itemId, $bid]);
    $item = $rows[0] ?? null;
    if (!$item) throw new Exception("Unknown item");
    if ((float) ($item["stock_gm"] ?? 0) + 0.0001 < $qty) {
      throw new Exception(($item["name"] ?? "Item") . " no longer has this purchase on hand. It cannot be edited.");
    }
  }
  foreach ($need as $itemId => $qty) {
    pos_q("UPDATE items SET stock_gm = stock_gm - ? WHERE id = ? AND business_id = ?", "dss", [$qty, $itemId, $bid]);
  }
  pos_purchase_query("DELETE FROM stock_batches WHERE business_id = ? AND purchase_id = ?", "ss", [$bid, $id]);
  pos_purchase_query("DELETE FROM stock_movements WHERE business_id = ? AND ref_type = 'purchase' AND ref_id = ?", "ss", [$bid, $id]);
  pos_purchase_query("DELETE FROM item_barcodes WHERE business_id = ? AND purchase_id = ?", "ss", [$bid, $id]);
  pos_q("DELETE FROM purchase_lines WHERE purchase_id = ? AND business_id = ?", "ss", [$id, $bid]);
  pos_reverse_credit_purchase($bid, $purchase);
  if (function_exists("pos_delete_journal_ref")) pos_delete_journal_ref($bid, "purchase", $id);
}

function pos_crud_dispatch($path, $method, $body, $bid, $auth, $branchId, $uid) {
  if ($path === "items/import" || $path === "items/import/template") {
    require_once __DIR__ . "/pos-item-import.php";
    return (bool) pos_item_import_dispatch($path, $method, $body, $bid);
  }

  if ($path === "items/demo-seed" && $method === "POST") {
    $bizRows = pos_q("SELECT id, name, category, business_type FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
    $biz = $bizRows[0] ?? [];
    if (function_exists("pos_shop_kind") && pos_shop_kind($biz) !== "pharmacy") {
      pos_send(400, ["error" => "Demo medicines are only for Medical / Pharmacy shops"]);
    }
    pos_send(200, ["ok" => true, "created_count" => 0, "skipped" => [], "hint" => "Demo seed runs on the Node app"]);
  }

  if ($path === "checkout" && $method === "POST") {
    pos_require_checkout();
    pos_dispatch_checkout($path, $method, $body, $bid, $branchId, $uid, $auth);
    return true;
  }

  if ($path === "customers" && $method === "POST") {
    $name = trim((string) ($body["name"] ?? ""));
    $mobile = trim((string) ($body["mobile"] ?? ""));
    if ($name === "" || $mobile === "") pos_send(400, ["error" => "Name and mobile are required"]);
    $emailField = pos_customer_email_field($body["email"] ?? "");
    if (!empty($emailField["error"])) pos_send(400, ["error" => $emailField["error"]]);
    if (is_file(__DIR__ . "/pos-customers-dedupe.php")) {
      require_once __DIR__ . "/pos-customers-dedupe.php";
      if (empty($body["force"]) && function_exists("pos_find_existing_customer")) {
        $existing = pos_find_existing_customer($bid, array_merge(is_array($body) ? $body : [], ["name" => $name, "mobile" => $mobile, "email" => $emailField["email"]]));
        if ($existing) pos_send(409, ["error" => "A customer with these details already exists", "customer" => $existing, "duplicate" => true]);
      }
    }
    pos_ensure_columns("customers", ["state" => "VARCHAR(64) NULL", "dob" => "DATE NULL", "referred_by" => "VARCHAR(255) NULL", "locale" => "VARCHAR(16) NULL", "address" => "VARCHAR(500) NULL", "doctor_rx" => "VARCHAR(180) NULL", "email" => "VARCHAR(160) NULL"]);
    $type = (($body["type"] ?? "") === "b2b") ? "b2b" : "b2c";
    $id = pos_uuid();
    $n = pos_next_seq("customer", $bid, 4);
    $code = "CUS-" . str_pad((string) $n, 3, "0", STR_PAD_LEFT);
    pos_q(
      "INSERT INTO customers (id, code, name, business_name, mobile, type, gstin, state, credit_limit, outstanding, business_id)
       VALUES (?,?,?,?,?,?,?,?,?,0,?)",
      "ssssssssds",
      [$id, $code, $name, $body["business_name"] ?? null, $mobile, $type, $body["gstin"] ?? null, $body["state"] ?? null, (float) ($body["credit_limit"] ?? 0), $bid]
    );
    if (!empty($body["dob"]) || !empty($body["referred_by"]) || array_key_exists("locale", $body)) {
      try {
        $locale = function_exists("pos_normalize_locale") ? pos_normalize_locale($body["locale"] ?? "") : "";
        pos_q("UPDATE customers SET dob = ?, referred_by = ?, locale = ? WHERE id = ?", "ssss", [$body["dob"] ?? null, $body["referred_by"] ?? null, $locale !== "" ? $locale : null, $id]);
      } catch (Exception $e) {
        try {
          pos_q("UPDATE customers SET dob = ?, referred_by = ? WHERE id = ?", "sss", [$body["dob"] ?? null, $body["referred_by"] ?? null, $id]);
        } catch (Exception $e2) { /* optional */ }
      }
    }
    $addr = trim((string) ($body["address"] ?? ""));
    if ($addr !== "") {
      try {
        pos_q("UPDATE customers SET address = ? WHERE id = ?", "ss", [substr($addr, 0, 500), $id]);
      } catch (Exception $e) { /* optional */ }
    }
    $doctorRx = trim((string) ($body["doctor_rx"] ?? $body["doctorRx"] ?? ""));
    if ($doctorRx !== "") {
      try {
        pos_q("UPDATE customers SET doctor_rx = ? WHERE id = ?", "ss", [substr($doctorRx, 0, 180), $id]);
      } catch (Exception $e) { /* optional */ }
    }
    try {
      pos_q("UPDATE customers SET email = ? WHERE id = ?", "ss", [$emailField["email"], $id]);
    } catch (Exception $e) { /* optional until the email column exists */ }
    $rows = pos_q("SELECT * FROM customers WHERE id = ? LIMIT 1", "s", [$id]);
    if (function_exists("pos_stamp_customer_norms")) pos_stamp_customer_norms($id, array_merge(is_array($body) ? $body : [], ["mobile" => $mobile, "email" => $emailField["email"]]));
    pos_send(200, ["ok" => true, "customer" => $rows[0] ?? null]);
  }

  if (preg_match('#^customers/([A-Za-z0-9-]+)$#', $path, $custMatch) && ($method === "PUT" || $method === "PATCH")) {
    $id = $custMatch[1];
    $name = trim((string) ($body["name"] ?? ""));
    $mobile = trim((string) ($body["mobile"] ?? ""));
    if ($name === "" || $mobile === "") pos_send(400, ["error" => "Name and mobile are required"]);
    $emailField = pos_customer_email_field($body["email"] ?? "");
    if (!empty($emailField["error"])) pos_send(400, ["error" => $emailField["error"]]);
    if (is_file(__DIR__ . "/pos-customers-dedupe.php")) require_once __DIR__ . "/pos-customers-dedupe.php";
    pos_ensure_columns("customers", ["state" => "VARCHAR(64) NULL", "dob" => "DATE NULL", "referred_by" => "VARCHAR(255) NULL", "locale" => "VARCHAR(16) NULL", "address" => "VARCHAR(500) NULL", "doctor_rx" => "VARCHAR(180) NULL", "email" => "VARCHAR(160) NULL"]);
    $found = pos_q("SELECT id FROM customers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$id, $bid]);
    if (!$found) pos_send(404, ["error" => "Customer not found"]);
    if (empty($body["force"]) && function_exists("pos_find_existing_customer")) {
      $existing = pos_find_existing_customer($bid, array_merge(is_array($body) ? $body : [], ["name" => $name, "mobile" => $mobile, "email" => $emailField["email"]]), $id);
      if ($existing) pos_send(409, ["error" => "A customer with these details already exists", "customer" => $existing, "duplicate" => true]);
    }
    $type = (($body["type"] ?? "") === "b2b") ? "b2b" : "b2c";
    pos_q(
      "UPDATE customers SET name = ?, business_name = ?, mobile = ?, type = ?, gstin = ?, state = ? WHERE id = ? AND business_id = ?",
      "ssssssss",
      [$name, $body["business_name"] ?? null, $mobile, $type, $body["gstin"] ?? null, $body["state"] ?? null, $id, $bid]
    );
    try {
      pos_q("UPDATE customers SET email = ? WHERE id = ? AND business_id = ?", "sss", [$emailField["email"], $id, $bid]);
    } catch (Exception $e) { /* optional */ }
    if (!empty($body["dob"]) || !empty($body["referred_by"]) || array_key_exists("locale", $body)) {
      try {
        $locale = function_exists("pos_normalize_locale") ? pos_normalize_locale($body["locale"] ?? "") : "";
        pos_q("UPDATE customers SET dob = ?, referred_by = ?, locale = ? WHERE id = ?", "ssss", [$body["dob"] ?? null, $body["referred_by"] ?? null, $locale !== "" ? $locale : null, $id]);
      } catch (Exception $e) {
        try {
          pos_q("UPDATE customers SET dob = ?, referred_by = ? WHERE id = ?", "sss", [$body["dob"] ?? null, $body["referred_by"] ?? null, $id]);
        } catch (Exception $e2) { /* optional */ }
      }
    }
    try {
      $addr = trim((string) ($body["address"] ?? ""));
      pos_q("UPDATE customers SET address = ? WHERE id = ?", "ss", [$addr !== "" ? substr($addr, 0, 500) : null, $id]);
    } catch (Exception $e) { /* optional */ }
    try {
      $doctorRx = trim((string) ($body["doctor_rx"] ?? $body["doctorRx"] ?? ""));
      pos_q("UPDATE customers SET doctor_rx = ? WHERE id = ?", "ss", [$doctorRx !== "" ? substr($doctorRx, 0, 180) : null, $id]);
    } catch (Exception $e) { /* optional */ }
    $rows = pos_q("SELECT * FROM customers WHERE id = ? LIMIT 1", "s", [$id]);
    if (function_exists("pos_stamp_customer_norms")) pos_stamp_customer_norms($id, array_merge(is_array($body) ? $body : [], ["mobile" => $mobile, "email" => $emailField["email"]]));
    pos_send(200, ["ok" => true, "customer" => $rows[0] ?? null]);
  }

  if ($path === "items" && $method === "POST") {
    $name = trim((string) ($body["name"] ?? ""));
    if ($name === "") pos_send(400, ["error" => "Item name is required"]);
    pos_ensure_business_columns();
    pos_ensure_item_unit_columns();
    if (function_exists("pos_ensure_rate_precision")) pos_ensure_rate_precision();
    $bizRows = pos_q("SELECT category, business_type FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
    $biz = $bizRows[0] ?? [];
    $variant = pos_is_variant_shop($biz);
    $unitRaw = trim((string) ($body["base_unit"] ?? $body["unit"] ?? ""));
    $unit = pos_item_unit($unitRaw !== "" ? $unitRaw : pos_default_item_unit($biz));
    $image = pos_item_image_url($body);
    $color = trim((string) ($body["color"] ?? "")) ?: null;
    $rawSizes = $body["sizes"] ?? $body["size"] ?? "";
    $sizesList = [];
    if (is_array($rawSizes)) {
      foreach ($rawSizes as $sz) {
        $st = trim((string) $sz);
        if ($st !== "") $sizesList[] = $st;
      }
    } else {
      $split = preg_split('/[\s,+/]+/', trim((string) $rawSizes));
      if ($split) {
        foreach ($split as $st) {
          $st = trim($st);
          if ($st !== "") $sizesList[] = $st;
        }
      }
    }
    $sizesList = array_values(array_unique($sizesList));
    $matrix = [];
    if (function_exists("pos_is_apparel_shop") && pos_is_apparel_shop($biz) && !empty($body["variants"]) && is_array($body["variants"])) {
      $matrix = pos_garment_variant_matrix($body);
    }
    if ($matrix) {
      if (is_file(__DIR__ . "/pos-advanced.php")) require_once __DIR__ . "/pos-advanced.php";
      if (is_file(__DIR__ . "/pos-brands.php")) require_once __DIR__ . "/pos-brands.php";
      $createdItems = pos_save_garment_variant_matrix($bid, $biz, "", $body, $matrix, $image);
      pos_send(200, [
        "ok" => true,
        "item" => $createdItems[0] ?? null,
        "items" => $createdItems,
        "created_count" => count($createdItems),
      ]);
    }
    $sizesToCreate = ($variant && count($sizesList) > 1) ? $sizesList : [count($sizesList) === 1 ? $sizesList[0] : (trim((string) ($body["size"] ?? "")) ?: null)];
    $wearer = pos_item_wearer($body["wearer_type"] ?? "") ?: null;
    $category = trim((string) ($body["category"] ?? "")) ?: pos_default_item_category($biz);
    $createdItems = [];
    foreach ($sizesToCreate as $size) {
      $id = pos_uuid();
      $n = pos_next_seq("item", $bid, 7);
      $code = (count($sizesToCreate) === 1 && !empty($body["code"]))
        ? $body["code"]
        : (pos_item_code_prefix($biz) . str_pad((string) $n, 3, "0", STR_PAD_LEFT));
      $status = pos_item_status($body["status"] ?? "active");
      pos_q(
        "INSERT INTO items (
           id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit,
           purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, image_url, stock_gm,
           reorder_level_gm, status, business_id
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        "ssssssssssddddssddss",
        [
          $id, $code, $name, $body["local_name"] ?? null, $category,
          $body["subcategory"] ?? null, $color, $size, $wearer, $unit,
          pos_round8($body["purchase_rate"] ?? 0), pos_round8($body["retail_rate"] ?? 0),
          pos_round8($body["b2b_rate"] ?? 0), (float) ($body["gst_rate"] ?? 5),
          trim((string) ($body["hsn"] ?? "")) ?: null,
          ($image === null || $image === "") ? null : $image,
          (float) ($body["stock_gm"] ?? 0), (float) ($body["reorder_level_gm"] ?? 0),
          $status, $bid,
        ]
      );
      try {
        pos_q("UPDATE items SET unit = ? WHERE id = ?", "ss", [$unit, $id]);
      } catch (Exception $e) { /* unit column optional */ }
      if (is_file(__DIR__ . "/pos-advanced.php")) {
        require_once __DIR__ . "/pos-advanced.php";
        if (function_exists("pos_assign_item_barcodes")) pos_assign_item_barcodes($bid, $id, array_merge($body, ["size" => $size]));
      }
      if (is_file(__DIR__ . "/pos-brands.php")) {
        require_once __DIR__ . "/pos-brands.php";
        if (function_exists("pos_save_item_brand")) pos_save_item_brand($bid, $id, array_merge($body, ["size" => $size]));
      }
      if (array_key_exists("mrp", $body)) {
        try { pos_q("UPDATE items SET mrp = ? WHERE id = ?", "ds", [pos_round8($body["mrp"]), $id]); } catch (Exception $e) { /* optional */ }
      }
      if (function_exists("pos_save_item_print_fields")) pos_save_item_print_fields($id, $body);
      $rows = pos_q("SELECT * FROM items WHERE id = ? LIMIT 1", "s", [$id]);
      if (!empty($rows[0])) $createdItems[] = $rows[0];
    }
    pos_send(200, [
      "ok" => true,
      "item" => $createdItems[0] ?? null,
      "items" => $createdItems,
      "created_count" => count($createdItems),
    ]);
  }

  if (preg_match('#^items/([^/]+)$#', $path, $m) && $method === "PUT") {
    $itemId = $m[1];
    pos_ensure_business_columns();
    pos_ensure_item_unit_columns();
    if (function_exists("pos_ensure_rate_precision")) pos_ensure_rate_precision();
    $bizRows = pos_q("SELECT category, business_type FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
    $biz = $bizRows[0] ?? [];
    $unitRaw = trim((string) ($body["base_unit"] ?? $body["unit"] ?? ""));
    $unit = pos_item_unit($unitRaw !== "" ? $unitRaw : pos_default_item_unit($biz));
    $image = pos_item_image_url($body);
    if (function_exists("pos_is_apparel_shop") && pos_is_apparel_shop($biz) && !empty($body["variants"]) && is_array($body["variants"])) {
      if (is_file(__DIR__ . "/pos-advanced.php")) require_once __DIR__ . "/pos-advanced.php";
      if (is_file(__DIR__ . "/pos-brands.php")) require_once __DIR__ . "/pos-brands.php";
      $matrix = pos_garment_variant_matrix($body);
      $saved = pos_save_garment_variant_matrix($bid, $biz, $itemId, $body, $matrix, $image);
      $item = null;
      foreach ($saved as $row) {
        if (($row["id"] ?? "") === $itemId) $item = $row;
      }
      pos_send(200, ["ok" => true, "item" => $item ?: ($saved[0] ?? null), "items" => $saved]);
    }
    $color = trim((string) ($body["color"] ?? "")) ?: null;
    $size = trim((string) ($body["size"] ?? "")) ?: null;
    $wearer = pos_item_wearer($body["wearer_type"] ?? "") ?: null;
    $category = trim((string) ($body["category"] ?? "")) ?: pos_default_item_category($biz);
    $imageSql = "";
    $imageType = "";
    $imageVal = [];
    if ($image !== null) {
      $imageSql = ", image_url=?";
      $imageType = "s";
      $imageVal = [$image === "" ? null : $image];
    }
    pos_q(
      "UPDATE items SET name=?, local_name=?, category=?, subcategory=?, color=?, size=?, wearer_type=?, base_unit=?,
         purchase_rate=?, retail_rate=?, b2b_rate=?, gst_rate=?, hsn=?, stock_gm=?, reorder_level_gm=?, status=?{$imageSql}
       WHERE id=? AND business_id=?",
      "ssssssssddddsdds{$imageType}ss",
      array_merge(
        [
          $body["name"] ?? "", $body["local_name"] ?? null, $category,
          $body["subcategory"] ?? null, $color, $size, $wearer, $unit,
          pos_round8($body["purchase_rate"] ?? 0), pos_round8($body["retail_rate"] ?? 0),
          pos_round8($body["b2b_rate"] ?? 0), (float) ($body["gst_rate"] ?? 5),
          trim((string) ($body["hsn"] ?? "")) ?: null,
          (float) ($body["stock_gm"] ?? 0), (float) ($body["reorder_level_gm"] ?? 0),
          pos_item_status($body["status"] ?? "active"),
        ],
        $imageVal,
        [$itemId, $bid]
      )
    );
    try {
      pos_q("UPDATE items SET unit = ? WHERE id = ?", "ss", [$unit, $itemId]);
    } catch (Exception $e) { /* unit column optional */ }
    if (is_file(__DIR__ . "/pos-advanced.php")) {
      require_once __DIR__ . "/pos-advanced.php";
      if (function_exists("pos_assign_item_barcodes")) pos_assign_item_barcodes($bid, $itemId, $body);
    }
    if (is_file(__DIR__ . "/pos-brands.php")) {
      require_once __DIR__ . "/pos-brands.php";
      if (function_exists("pos_save_item_brand")) pos_save_item_brand($bid, $itemId, $body);
    }
    if (array_key_exists("mrp", $body)) {
      try { pos_q("UPDATE items SET mrp = ? WHERE id = ?", "ds", [pos_round8($body["mrp"]), $itemId]); } catch (Exception $e) { /* optional */ }
    }
    if (function_exists("pos_save_item_print_fields")) pos_save_item_print_fields($itemId, $body);
    $rows = pos_q("SELECT * FROM items WHERE id = ? LIMIT 1", "s", [$itemId]);
    pos_send(200, ["ok" => true, "item" => $rows[0] ?? null]);
  }

  if (preg_match('#^items/([^/]+)/receive$#', $path, $m) && $method === "POST") {
    $qty = (float) ($body["quantity_gm"] ?? 0);
    if ($qty <= 0) pos_send(400, ["error" => "quantity_gm must be positive"]);
    pos_q("UPDATE items SET stock_gm = stock_gm + ? WHERE id = ? AND business_id = ?", "dss", [$qty, $m[1], $bid]);
    $rows = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$m[1], $bid]);
    pos_send(200, ["ok" => true, "item" => $rows[0] ?? null]);
  }

  if ($path === "packs" && $method === "POST") {
    $name = trim((string) ($body["name"] ?? ""));
    $items = pos_normalize_pack_items($body["items"] ?? []);
    if ($name === "" || !$items) pos_send(400, ["error" => "Pack name and at least one spice are required"]);
    $pack = pos_with_transaction(function () use ($name, $items, $bid) {
      $packId = pos_uuid();
      $n = pos_next_seq("pack", $bid, 6);
      $total = 0;
      foreach ($items as $row) $total += (float) $row["quantity_gm"];
      pos_q(
        "INSERT INTO packs (id, code, name, total_quantity_gm, status, business_id) VALUES (?,?,?,?,'active',?)",
        "sssds",
        [$packId, "PK-" . str_pad((string) $n, 3, "0", STR_PAD_LEFT), $name, $total, $bid]
      );
      pos_insert_pack_lines($packId, $items, $bid);
      $rows = pos_q("SELECT * FROM packs WHERE id = ? LIMIT 1", "s", [$packId]);
      return $rows[0] ?? null;
    });
    pos_send(200, ["ok" => true, "pack" => $pack]);
  }

  if (preg_match('#^packs/([^/]+)$#', $path, $m) && $method === "PUT") {
    $packId = $m[1];
    $name = trim((string) ($body["name"] ?? ""));
    $items = pos_normalize_pack_items($body["items"] ?? []);
    if ($name === "" || !$items) pos_send(400, ["error" => "Pack name and at least one spice are required"]);
    $found = pos_q("SELECT id FROM packs WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$packId, $bid]);
    if (!$found) pos_send(404, ["error" => "Pack not found"]);
    $pack = pos_with_transaction(function () use ($packId, $name, $items, $bid) {
      $total = 0;
      foreach ($items as $row) $total += (float) $row["quantity_gm"];
      pos_q("DELETE FROM pack_items WHERE pack_id = ? AND business_id = ?", "ss", [$packId, $bid]);
      pos_q("UPDATE packs SET name=?, total_quantity_gm=? WHERE id=? AND business_id=?", "sdss", [$name, $total, $packId, $bid]);
      pos_insert_pack_lines($packId, $items, $bid);
      $rows = pos_q("SELECT * FROM packs WHERE id = ? LIMIT 1", "s", [$packId]);
      return $rows[0] ?? null;
    });
    pos_send(200, ["ok" => true, "pack" => $pack]);
  }

  if ($path === "suppliers" && $method === "POST") {
    $fields = pos_supplier_write_fields($body);
    if (!empty($fields["error"])) pos_send(400, ["error" => $fields["error"]]);
    pos_ensure_accounts_schema();
    $id = pos_uuid();
    $code = "SUP-" . strtoupper(base_convert((string) time(), 10, 36));
    pos_q(
      "INSERT INTO suppliers (id, code, name, contact_name, mobile, email, address, city, district, state, supplier_type, gstin, opening_balance, payable_balance, business_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,?)",
      "sssssssssssss",
      [
        $id, $code, $fields["name"], $fields["contact_name"], $fields["mobile"], $fields["email"], $fields["address"],
        $fields["city"], $fields["district"], $fields["state"], $fields["supplier_type"], $fields["gstin"], $bid,
      ]
    );
    $rows = pos_q("SELECT * FROM suppliers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$id, $bid]);
    pos_send(200, ["ok" => true, "supplier" => $rows[0] ?? null]);
  }

  if (preg_match('#^suppliers/([A-Za-z0-9-]+)$#', $path, $supMatch) && ($method === "PUT" || $method === "PATCH")) {
    $id = $supMatch[1];
    $fields = pos_supplier_write_fields($body);
    if (!empty($fields["error"])) pos_send(400, ["error" => $fields["error"]]);
    pos_ensure_accounts_schema();
    $found = pos_q("SELECT id, name FROM suppliers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$id, $bid]);
    if (!$found) pos_send(404, ["error" => "Supplier not found"]);
    pos_q(
      "UPDATE suppliers SET name = ?, contact_name = ?, mobile = ?, email = ?, address = ?, city = ?, district = ?, state = ?, supplier_type = ?, gstin = ? WHERE id = ? AND business_id = ?",
      "ssssssssssss",
      [
        $fields["name"], $fields["contact_name"], $fields["mobile"], $fields["email"], $fields["address"],
        $fields["city"], $fields["district"], $fields["state"], $fields["supplier_type"], $fields["gstin"], $id, $bid,
      ]
    );
    pos_rename_supplier_on_purchases($bid, $id, $found[0]["name"] ?? "", $fields["name"]);
    $rows = pos_q("SELECT * FROM suppliers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$id, $bid]);
    pos_send(200, ["ok" => true, "supplier" => $rows[0] ?? null]);
  }

  if ($path === "purchases" && $method === "POST") {
    $supplierId = $body["supplier_id"] ?? "";
    $lines = $body["lines"] ?? [];
    if (!$supplierId || !is_array($lines) || !$lines) pos_send(400, ["error" => "Supplier and purchase lines are required"]);
    if (is_file(__DIR__ . "/pos-idempotency.php")) require_once __DIR__ . "/pos-idempotency.php";
    $idemKey = function_exists("pos_clip_idempotency_key") ? pos_clip_idempotency_key($body["idempotencyKey"] ?? ($body["idempotency_key"] ?? "")) : "";
    if ($idemKey !== "") {
      $cached = pos_idempotent_payload(pos_find_idempotent($bid, $idemKey));
      if (is_array($cached) && !empty($cached["purchase"])) pos_send(200, $cached);
    }
    if (function_exists("pos_ensure_rate_precision")) pos_ensure_rate_precision();
    require_once __DIR__ . "/pos-accounting.php";
    try {
      $purchase = pos_with_transaction(function () use ($body, $bid, $uid, $supplierId, $lines, $branchId) {
        $sup = pos_q("SELECT * FROM suppliers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$supplierId, $bid]);
        $supplier = $sup[0] ?? null;
        if (!$supplier) throw new Exception("Supplier not found");
        [$expanded, $built, $subtotal, $gst, $total] = pos_prepare_purchase_lines($bid, $lines);
        $n = pos_next_seq("purchase", $bid, 10002);
        $id = pos_uuid();
        $purchaseNumber = "PO-{$n}";
        $method = pos_pay_normalize($body["payment_method"] ?? "cash");
        if (!pos_pay_is_sale($method)) throw new Exception("Invalid payment method");
        $payStatus = $method === "credit" ? "unpaid" : "paid";
        $supplierName = pos_purchase_supplier_name($body, $supplier);
        $namedSupplier = $supplier;
        $namedSupplier["name"] = $supplierName;
        $invoiceNo = pos_clean_supplier_invoice($body["supplier_invoice_number"] ?? null);
        pos_assert_supplier_invoice_free($bid, $supplier["id"], $invoiceNo);
        pos_q(
          "INSERT INTO purchases (
             id, purchase_number, supplier_id, supplier_name, supplier_invoice_number,
             purchase_date, notes, subtotal, gst, total, payment_method, payment_status, business_id
           ) VALUES (?,?,?,?,NULLIF(?, ''),?,?,?,?,?,?,?,?)",
          "sssssssddssss",
          [
            $id, $purchaseNumber, $supplier["id"], $supplierName, $invoiceNo ?? "",
            $body["purchase_date"] ?? date("Y-m-d"), $body["notes"] ?? null, $subtotal, $gst, $total, $method, $payStatus, $bid,
          ]
        );
        $barcodeCount = pos_insert_purchase_stock($bid, $branchId, $uid, $id, $purchaseNumber, $namedSupplier, $built, $expanded);
        $rows = pos_q("SELECT * FROM purchases WHERE id = ? LIMIT 1", "s", [$id]);
        $purchase = $rows[0] ?? null;
        $purchase["lines"] = pos_q("SELECT * FROM purchase_lines WHERE purchase_id = ?", "s", [$id]);
        $purchase["barcode_count"] = $barcodeCount;
        pos_record_credit_purchase($namedSupplier, $total, $id, $purchaseNumber, $method, $bid, $uid);
        pos_post_purchase_journal($bid, $uid, $purchase);
        return $purchase;
      });
      $saved = ["ok" => true, "purchase" => $purchase];
      if ($idemKey !== "" && function_exists("pos_save_idempotent")) pos_save_idempotent($bid, $idemKey, "purchase", (string) ($purchase["id"] ?? ""), $saved);
      pos_send(200, $saved);
    } catch (Exception $e) {
      pos_send(400, ["error" => $e->getMessage(), "php" => true]);
    }
  }

  if (preg_match('#^purchases/([A-Za-z0-9-]+)$#', $path, $poEdit) && ($method === "PUT" || $method === "PATCH")) {
    $purchaseId = $poEdit[1];
    $supplierId = $body["supplier_id"] ?? "";
    $lines = $body["lines"] ?? [];
    if (!$supplierId || !is_array($lines) || !$lines) pos_send(400, ["error" => "Supplier and purchase lines are required"]);
    if (function_exists("pos_ensure_rate_precision")) pos_ensure_rate_precision();
    require_once __DIR__ . "/pos-accounting.php";
    try {
      $purchase = pos_with_transaction(function () use ($body, $bid, $uid, $supplierId, $lines, $branchId, $purchaseId) {
        $found = pos_q("SELECT * FROM purchases WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$purchaseId, $bid]);
        $existing = $found[0] ?? null;
        if (!$existing) throw new Exception("Purchase not found");
        $oldLines = pos_q("SELECT * FROM purchase_lines WHERE purchase_id = ? AND business_id = ?", "ss", [$existing["id"], $bid]);
        $sup = pos_q("SELECT * FROM suppliers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$supplierId, $bid]);
        $supplier = $sup[0] ?? null;
        if (!$supplier) throw new Exception("Supplier not found");
        $payMethod = pos_pay_normalize($body["payment_method"] ?? ($existing["payment_method"] ?? "cash"));
        if (!pos_pay_is_sale($payMethod)) throw new Exception("Invalid payment method");
        [$expanded, $built, $subtotal, $gst, $total] = pos_prepare_purchase_lines($bid, $lines);
        $payStatus = $payMethod === "credit" ? "unpaid" : "paid";
        $supplierName = pos_purchase_supplier_name($body, $supplier);
        $namedSupplier = $supplier;
        $namedSupplier["name"] = $supplierName;
        $invoiceNo = pos_clean_supplier_invoice($body["supplier_invoice_number"] ?? null);
        pos_assert_supplier_invoice_free($bid, $supplier["id"], $invoiceNo, $existing["id"]);
        $headerOnly = pos_purchase_same_lines($oldLines, $built, $existing, $subtotal, $gst, $total);
        if (!$headerOnly) pos_unwind_purchase($bid, $existing, $oldLines);
        else {
          pos_reverse_credit_purchase($bid, $existing);
          if (function_exists("pos_delete_journal_ref")) pos_delete_journal_ref($bid, "purchase", $existing["id"]);
        }
        $notes = array_key_exists("notes", $body) ? $body["notes"] : ($existing["notes"] ?? null);
        pos_q(
          "UPDATE purchases SET
             supplier_id=?, supplier_name=?, supplier_invoice_number=NULLIF(?, ''),
             purchase_date=?, notes=?, subtotal=?, gst=?, total=?,
             payment_method=?, payment_status=?
           WHERE id=? AND business_id=?",
          "sssssdddssss",
          [
            $supplier["id"], $supplierName, $invoiceNo ?? "",
            $body["purchase_date"] ?? ($existing["purchase_date"] ?? date("Y-m-d")), $notes,
            $subtotal, $gst, $total, $payMethod, $payStatus, $existing["id"], $bid,
          ]
        );
        $barcodeCount = 0;
        if (!$headerOnly) {
          $barcodeCount = pos_insert_purchase_stock($bid, $branchId, $uid, $existing["id"], $existing["purchase_number"], $namedSupplier, $built, $expanded);
        }
        $rows = pos_q("SELECT * FROM purchases WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$existing["id"], $bid]);
        $saved = $rows[0] ?? null;
        $saved["lines"] = pos_q("SELECT * FROM purchase_lines WHERE purchase_id = ?", "s", [$existing["id"]]);
        $saved["barcode_count"] = $barcodeCount;
        pos_record_credit_purchase($namedSupplier, $total, $existing["id"], $existing["purchase_number"], $payMethod, $bid, $uid);
        pos_post_purchase_journal($bid, $uid, $saved);
        return $saved;
      });
      pos_send(200, ["ok" => true, "purchase" => $purchase]);
    } catch (Exception $e) {
      $missing = stripos($e->getMessage(), "not found") !== false;
      pos_send($missing ? 404 : 400, ["error" => $e->getMessage(), "php" => true]);
    }
  }

  if ($path === "holds" || preg_match('#^holds/#', $path)) {
    pos_require_holds();
    pos_dispatch_holds($path, $method, $body, $bid, $branchId, $uid, $auth);
    return true;
  }

  if ($path === "stock/adjust" && $method === "POST") {
    $itemId = trim((string) ($body["item_id"] ?? ""));
    $kind = strtolower((string) ($body["kind"] ?? "adjustment"));
    if ($itemId === "") pos_send(400, ["error" => "Item and quantity required"]);
    if (is_file(__DIR__ . "/pos-idempotency.php")) require_once __DIR__ . "/pos-idempotency.php";
    $idemKey = function_exists("pos_clip_idempotency_key") ? pos_clip_idempotency_key($body["idempotencyKey"] ?? ($body["idempotency_key"] ?? "")) : "";
    if ($idemKey !== "") {
      $cached = pos_idempotent_payload(pos_find_idempotent($bid, $idemKey));
      if (is_array($cached) && !empty($cached["ok"])) pos_send(200, $cached);
    }
    $it = pos_q("SELECT * FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$itemId, $bid]);
    if (!$it) pos_send(400, ["error" => "Item not found"]);
    $setOnHand = array_key_exists("set_on_hand", $body) ? $body["set_on_hand"] : null;
    $plan = pos_stock_adjust_qty($kind, $body["quantity_gm"] ?? null, $it[0]["stock_gm"] ?? 0, $setOnHand);
    if (!empty($plan["error"])) pos_send(400, ["error" => $plan["error"]]);
    $qty = (float) $plan["qty"];
    if (!empty($plan["zero"])) {
      pos_q("UPDATE items SET stock_gm = 0 WHERE id = ? AND business_id = ?", "ss", [$itemId, $bid]);
      if ($branchId) {
        try {
          pos_q(
            "INSERT INTO branch_stocks (id, business_id, branch_id, item_id, stock_gm) VALUES (?,?,?,?,0)
             ON DUPLICATE KEY UPDATE stock_gm = 0",
            "ssss",
            [pos_uuid(), $bid, $branchId, $itemId]
          );
        } catch (Exception $e) { /* optional */ }
      }
      try {
        pos_q("UPDATE stock_batches SET remaining_gm = 0 WHERE business_id = ? AND item_id = ?", "ss", [$bid, $itemId]);
      } catch (Exception $e) { /* optional */ }
    } else {
      pos_q("UPDATE items SET stock_gm = COALESCE(stock_gm, 0) + ? WHERE id = ? AND business_id = ?", "dss", [$qty, $itemId, $bid]);
      if ($branchId) {
        try {
          pos_q(
            "INSERT INTO branch_stocks (id, business_id, branch_id, item_id, stock_gm) VALUES (?,?,?,?,?)
             ON DUPLICATE KEY UPDATE stock_gm = COALESCE(stock_gm, 0) + ?",
            "ssssdd",
            [pos_uuid(), $bid, $branchId, $itemId, $qty, $qty]
          );
        } catch (Exception $e) { /* optional */ }
      }
      $batchId = trim((string) ($body["batch_id"] ?? ""));
      if ($batchId !== "") {
        try {
          pos_q(
            "UPDATE stock_batches SET remaining_gm = GREATEST(0, COALESCE(remaining_gm, 0) + ?) WHERE id = ? AND business_id = ? AND item_id = ?",
            "dsss",
            [$qty, $batchId, $bid, $itemId]
          );
        } catch (Exception $e) { /* optional */ }
      }
    }
    $why = substr(trim((string) ($body["reason"] ?? "")), 0, 64);
    $code = substr(trim((string) ($body["barcode"] ?? "")), 0, 64);
    if ($qty) {
      try {
        pos_q(
          "INSERT INTO stock_movements (id, business_id, branch_id, item_id, kind, quantity_gm, note, created_by, barcode, reason) VALUES (?,?,?,?,?,?,?,?,?,?)",
          "sssssdssss",
          [pos_uuid(), $bid, (string) $branchId, $itemId, (string) ($body["kind"] ?? "adjustment"), $qty, $body["note"] ?? null, $uid, $code !== "" ? $code : null, $why !== "" ? $why : null]
        );
      } catch (Exception $e) {
        try {
          pos_q(
            "INSERT INTO stock_movements (id, business_id, branch_id, item_id, kind, quantity_gm, note, created_by) VALUES (?,?,?,?,?,?,?,?)",
            "sssssdss",
            [pos_uuid(), $bid, (string) $branchId, $itemId, (string) ($body["kind"] ?? "adjustment"), $qty, $body["note"] ?? null, $uid]
          );
        } catch (Exception $e2) { /* optional */ }
      }
    }
    $saved = ["ok" => true, "stock_gm" => (float) $plan["stock"], "applied" => $qty];
    if ($idemKey !== "" && function_exists("pos_save_idempotent")) pos_save_idempotent($bid, $idemKey, "stock", $itemId, $saved);
    pos_send(200, $saved);
  }

  if ($path === "stock/reorder" && $method === "POST") {
    $itemId = trim((string) ($body["item_id"] ?? ""));
    $reorder = max(0, (int) round((float) ($body["reorder_level_gm"] ?? 0)));
    if ($itemId === "") pos_send(400, ["error" => "Item is required"]);
    $it = pos_q("SELECT id, name FROM items WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$itemId, $bid]);
    if (!$it) pos_send(400, ["error" => "Item not found"]);
    pos_q("UPDATE items SET reorder_level_gm = ? WHERE id = ? AND business_id = ?", "dss", [$reorder, $itemId, $bid]);
    pos_send(200, ["ok" => true, "reorder_level_gm" => $reorder]);
  }

  if ($path === "branches" && $method === "POST") {
    $name = trim((string) ($body["name"] ?? ""));
    if ($name === "") pos_send(400, ["error" => "Branch name is required"]);
    $status = strtolower((string) ($body["status"] ?? "active")) === "inactive" ? "inactive" : "active";
    $id = pos_uuid();
    pos_q(
      "INSERT INTO branches (id, business_id, name, address, phone, status) VALUES (?,?,?,?,?,?)",
      "ssssss",
      [$id, $bid, $name, $body["address"] ?? null, $body["phone"] ?? null, $status]
    );
    pos_upsert_branch_login(
      $bid,
      $id,
      $name,
      $body["username"] ?? $body["login_username"] ?? "",
      $body["password"] ?? "",
      true,
      $status
    );
    $rows = pos_list_branches($bid);
    $branch = null;
    foreach ($rows as $row) {
      if (($row["id"] ?? "") === $id) { $branch = $row; break; }
    }
    pos_send(200, ["ok" => true, "branch" => $branch]);
  }

  if (preg_match('#^branches/([^/]+)$#', $path, $m) && $method === "PUT") {
    $id = $m[1];
    $existing = pos_q("SELECT * FROM branches WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$id, $bid]);
    $cur = $existing[0] ?? null;
    if (!$cur) pos_send(400, ["error" => "Branch not found"]);
    $name = trim((string) ($body["name"] ?? $cur["name"] ?? ""));
    if ($name === "") pos_send(400, ["error" => "Branch name is required"]);
    $status = strtolower((string) ($body["status"] ?? $cur["status"] ?? "active")) === "inactive" ? "inactive" : "active";
    $address = array_key_exists("address", $body) ? ($body["address"] ?? null) : ($cur["address"] ?? null);
    $phone = array_key_exists("phone", $body) ? ($body["phone"] ?? null) : ($cur["phone"] ?? null);
    pos_q(
      "UPDATE branches SET name=?, address=?, phone=?, status=? WHERE id=? AND business_id=?",
      "ssssss",
      [$name, $address, $phone, $status, $id, $bid]
    );
    pos_upsert_branch_login(
      $bid,
      $id,
      $name,
      $body["username"] ?? $body["login_username"] ?? "",
      $body["password"] ?? "",
      false,
      $status
    );
    $rows = pos_list_branches($bid);
    $branch = null;
    foreach ($rows as $row) {
      if (($row["id"] ?? "") === $id) { $branch = $row; break; }
    }
    pos_send(200, ["ok" => true, "branch" => $branch]);
  }

  if ($path === "devices" && $method === "POST") {
    $name = trim((string) ($body["name"] ?? ""));
    if ($name === "") pos_send(400, ["error" => "Device name is required"]);
    $id = pos_uuid();
    $code = $body["code"] ?? ("POS-" . strtoupper(base_convert((string) time(), 10, 36)));
    $status = (($body["status"] ?? "") === "active") ? "active" : "inactive";
    pos_q(
      "INSERT INTO pos_devices (id, business_id, branch_id, name, code, status) VALUES (?,?,?,?,?,?)",
      "ssssss",
      [$id, $bid, $body["branch_id"] ?? $branchId, $name, $code, $status]
    );
    $rows = pos_q("SELECT * FROM pos_devices WHERE id = ? LIMIT 1", "s", [$id]);
    pos_send(200, ["ok" => true, "device" => $rows[0] ?? null]);
  }

  if (preg_match('#^devices/([^/]+)$#', $path, $m) && $method === "PATCH") {
    $id = $m[1];
    $want = strtolower((string) ($body["status"] ?? "")) === "active" ? "active" : "inactive";
    $have = pos_q("SELECT id FROM pos_devices WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$id, $bid]);
    if (!$have) pos_send(404, ["error" => "Device not found", "php" => true]);
    pos_q("UPDATE pos_devices SET status = ? WHERE id = ? AND business_id = ?", "sss", [$want, $id, $bid]);
    $rows = pos_q(
      "SELECT d.*, br.name AS branch_name FROM pos_devices d
       LEFT JOIN branches br ON br.id = d.branch_id
       WHERE d.id = ? AND d.business_id = ? LIMIT 1",
      "ss",
      [$id, $bid]
    );
    pos_send(200, ["ok" => true, "device" => $rows[0] ?? null, "php" => true]);
  }

  if ($path === "staff" && $method === "POST") {
    $email = strtolower(trim((string) ($body["email"] ?? "")));
    $password = (string) ($body["password"] ?? "");
    if ($email === "" || $password === "") pos_send(400, ["error" => "Email and password are required"]);
    $role = $body["role"] ?? "staff";
    if (!in_array($role, pos_known_roles(), true)) $role = "staff";
    $perms = is_array($body["permissions"] ?? null) ? $body["permissions"] : pos_default_perms($role);
    $id = pos_uuid();
    $username = $body["username"] ?? explode("@", $email)[0];
    pos_q(
      "INSERT INTO staff_users (
         id, clerk_user_id, email, first_name, last_name, role, status, password_hash,
         business_id, branch_id, permissions_json, username, mobile
       ) VALUES (?,?,?,?,?,?, 'active', ?,?,?,?,?,?)",
      "ssssssssssss",
      [
        $id, "local:{$id}", $email, $body["first_name"] ?? $body["name"] ?? "Staff", $body["last_name"] ?? "",
        $role, pos_hash_password($password), $bid, $body["branch_id"] ?? $branchId,
        json_encode($perms), $username, $body["mobile"] ?? null,
      ]
    );
    $shop = pos_q("SELECT name FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
    if (function_exists("pos_send_welcome_staff")) {
      pos_send_welcome_staff([
        "shopName" => $shop[0]["name"] ?? "",
        "name" => $body["first_name"] ?? $body["name"] ?? "Staff",
        "email" => $email,
        "username" => $username,
        "role" => $role,
      ]);
    }
    if (function_exists("pos_send_credential_alerts")) {
      pos_send_credential_alerts([
        "businessId" => $bid,
        "shopName" => $shop[0]["name"] ?? "",
        "ownerName" => $body["first_name"] ?? $body["name"] ?? "Staff",
        "email" => $email,
        "username" => $username,
        "password" => $password,
        "role" => $role,
        "mobile" => $body["mobile"] ?? "",
      ]);
    }
    pos_send(200, ["ok" => true, "id" => $id]);
  }

  if (preg_match('#^staff/([^/]+)$#', $path, $m) && $method === "PUT") {
    $id = $m[1];
    $have = pos_q("SELECT id, status FROM staff_users WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$id, $bid]);
    if (!$have) throw new Exception("Staff not found");
    if (($have[0]["status"] ?? "") === "deleted") {
      throw new Exception("This user belongs to a deleted business and cannot be changed.");
    }
    $b = $body ?: [];
    $role = $b["role"] ?? "staff";
    if (!in_array($role, pos_known_roles(), true)) $role = "staff";
    $perms = is_array($b["permissions"] ?? null) ? $b["permissions"] : pos_default_perms($role);
    pos_q(
      "UPDATE staff_users SET first_name=?, last_name=?, role=?, status=?, branch_id=?, permissions_json=?, mobile=?, username=?
       WHERE id=? AND business_id=? AND status <> 'deleted'",
      "ssssssssss",
      [
        $b["first_name"] ?? $b["name"] ?? "",
        $b["last_name"] ?? "",
        $role,
        $b["status"] ?? "active",
        $b["branch_id"] ?? null,
        json_encode($perms),
        $b["mobile"] ?? null,
        $b["username"] ?? null,
        $id,
        $bid,
      ]
    );
    if (!empty($b["password"])) {
      if (strlen((string) $b["password"]) < 8) pos_send(400, ["error" => "Password must be 8+ characters"]);
      pos_ensure_staff_lock_columns();
      pos_q(
        "UPDATE staff_users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id=? AND business_id=?",
        "sss",
        [pos_hash_password($b["password"]), $id, $bid]
      );
    }
    pos_send(200, ["ok" => true]);
  }

  return false;
}
