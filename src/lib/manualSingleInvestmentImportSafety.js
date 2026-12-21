/**
 * Identity isolation for the simple one-investor Manual Investment worksheet.
 * This deliberately does not affect the multi-account PMS workbook or any
 * monthly reporting/reconciliation rules.
 */
const clean = (value) => String(value ?? "").trim();
const nameKey = (value) => clean(value).toLowerCase().replace(/\brepresented\s+by\b.*$/i, "").replace(/\brep\s+by\b.*$/i, "").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
const panKey = (value) => clean(value).toUpperCase().replace(/\s+/g, "");
const validPan = (value) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(value);

function workbookError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  error.code = "manual_workbook_validation_failed";
  return error;
}

/**
 * Unlike the multi-investor PMS importer, this route has a selected investor.
 * Every identity supplied in either sheet must belong to that investor.
 * Old single-investor templates without identity columns remain supported.
 */
export function validateSingleInvestorManualIdentity({ holdings = [], transactions = [], investor = {} } = {}) {
  const expectedPan = panKey(investor.panNumber || investor.panNormalized || "");
  const expectedName = nameKey(investor.fullName || investor.name || "");
  const errors = [];
  const warnings = [];
  for (const [sheet, rows] of [["Manual Investments", holdings], ["Transactions (Optional)", transactions]]) {
    for (const row of rows) {
      const rawPan = clean(row.panInput);
      const rawName = clean(row.investorNameInput);
      const location = `${sheet}, row ${row.rowNumber || "?"}`;
      const inputPan = panKey(rawPan);
      if (rawPan && !validPan(inputPan)) {
        errors.push(`${location}: PAN number is invalid.`);
        continue;
      }
      if (rawPan && !expectedPan) {
        errors.push(`${location}: selected investor profile has no PAN available to verify this row.`);
        continue;
      }
      if (rawPan && expectedPan && inputPan !== expectedPan) {
        errors.push(`${location}: PAN belongs to a different investor. This row cannot be imported into the selected profile.`);
        continue;
      }
      if (rawName && expectedName && nameKey(rawName) !== expectedName) {
        if (rawPan && inputPan === expectedPan) {
          warnings.push(`${location}: PAN matches, but investor name differs from the selected profile. Verify spelling.`);
        } else {
          errors.push(`${location}: investor name does not match the selected investor profile.`);
        }
      }
    }
  }
  if (errors.length) {
    throw workbookError(`${errors.slice(0, 5).join(" ")}${errors.length > 5 ? ` (+${errors.length - 5} more identity error(s))` : ""}`);
  }
  return warnings;
}

/** Fail before writing if two rows resolve to the same underlying holding. */
export function validateManualHoldingIds(positionIds = [], rowNumbers = []) {
  const seen = new Map();
  for (const [index, id] of positionIds.entries()) {
    if (!id) continue;
    if (seen.has(id)) {
      throw workbookError(`Manual Investments rows ${seen.get(id)} and ${rowNumbers[index] || index + 1} refer to the same holding/folio. Keep one updated row per holding.`);
    }
    seen.set(id, rowNumbers[index] || index + 1);
  }
}

/** Prevent silent overwrites when the legacy transaction key omits instrument/reference. */
export function validateManualTransactionIds(transactionIds = [], transactions = []) {
  const seen = new Map();
  for (const [index, id] of transactionIds.entries()) {
    if (!id) continue;
    const row = transactions[index] || {};
    if (seen.has(id)) {
      const first = seen.get(id);
      throw workbookError(`Transactions (Optional) rows ${first.rowNumber || "?"} and ${row.rowNumber || "?"} resolve to the same transaction record. Importing both would overwrite one financial event. Review the date, folio, type, amount, units and rate; keep one row per distinct transaction.`);
    }
    seen.set(id, row);
  }
}

/**
 * Empty numeric cells in a daily workbook are not the number zero. Reject
 * unparseable/formula-error text instead of converting it into a financial
 * value that might replace an existing investor's saved holding.
 */
export function parseManualNumericCell(value, { rowNumber = "?", label = "Amount", sheetName = "Manual Investments", allowNegative = false } = {}) {
  if (value == null || String(value).trim() === "" || /^[\s\-\u2013\u2014]+$/.test(String(value))) {
    return { provided: false, value: 0 };
  }
  let result;
  if (typeof value === "number") {
    result = value;
  } else {
    let raw = String(value).trim().replace(/\u00a0/g, " ");
    const wrappedNegative = /^\(.*\)$/.test(raw);
    if (wrappedNegative) raw = raw.slice(1, -1).trim();
    raw = raw.replace(/^(?:INR|RS\.?|\u20b9)\s*/i, "").replace(/,/g, "").replace(/\s/g, "");
    if (!/^\d+(?:\.\d+)?$/.test(raw) && !/^-\d+(?:\.\d+)?$/.test(raw)) {
      throw workbookError(`${sheetName} row ${rowNumber}: ${label} must be a valid numeric amount (INR). Do not use text, foreign currency or Excel errors.`);
    }
    result = Number(raw) * (wrappedNegative ? -1 : 1);
  }
  if (!Number.isFinite(result) || (!allowNegative && result < 0)) {
    throw workbookError(`${sheetName} row ${rowNumber}: ${label} must be a finite, non-negative INR number.`);
  }
  return { provided: true, value: result };
}

/**
 * Resolve sparse daily refreshes. A blank valuation leaves the saved value
 * AND its original source date intact. An explicit numeric zero is honoured.
 * Calculated current value is allowed only when both quantity and rate were
 * supplied in the current workbook; never multiply a new quantity by a stale
 * previous NAV and silently give it a fresh valuation date.
 */
export function resolveManualHoldingFinancials(row, existing = null, importDate = "", { allowUndated = false } = {}) {
  const hasCost = Boolean(row.hasTotalInvestedInput || row.hasDerivedInvestedAmount);
  const hasValue = Boolean(row.hasCurrentValueInput || row.hasDerivedCurrentValue);
  const priorValue = existing?.currentValue == null ? NaN : Number(existing.currentValue);
  if (!hasValue && !Number.isFinite(priorValue)) {
    throw workbookError(`Manual Investments row ${row.rowNumber}: Current Value is blank and there is no previous saved valuation for this holding. Enter a current value or both Units / Quantity and Current NAV / Rate.`);
  }
  const preservedValuation = !hasValue;
  const currentValue = hasValue ? Number(row.currentValue) : priorValue;
  const priorCost = Number(existing?.totalInvested ?? existing?.investedAmount ?? 0);
  const totalInvested = hasCost ? Number(row.totalInvested) : priorCost;
  const previousAverage = Number(existing?.averageBuyRate ?? existing?.averagePurchaseNav ?? 0);
  const averageBuyRate = row.hasAverageBuyRateInput ? Number(row.averageBuyRate) : previousAverage;
  const previousRate = Number(existing?.currentRate ?? existing?.currentNav ?? 0);
  const currentRate = row.hasCurrentRateInput ? Number(row.currentRate) : previousRate;
  const previousUnits = Number(
    row.productType === "stock_delivery"
      ? (existing?.quantity ?? existing?.totalUnits ?? 0)
      : (existing?.totalUnits ?? existing?.quantity ?? 0)
  );
  const quantity = row.hasQuantityInput ? Number(row.quantity) : previousUnits;
  const valuationDate = preservedValuation
    ? String(existing?.valuationDate || existing?.navDate || "")
    : String(row.valuationDateInput || (allowUndated ? "" : importDate));
  const valuationDateBasis = preservedValuation
    ? String(existing?.valuationDateBasis || "previous_saved_valuation")
    : (row.valuationDateInput ? "manual_workbook_valuation_date" : (allowUndated ? "manual_source_date_unknown" : "manual_import_date"));
  return {
    ...row,
    currentValue: Number(currentValue.toFixed(2)),
    totalInvested: Number(totalInvested.toFixed(2)),
    averageBuyRate,
    currentRate,
    quantity,
    valuationDate,
    valuationDateBasis,
    preservedValuation
  };
}
