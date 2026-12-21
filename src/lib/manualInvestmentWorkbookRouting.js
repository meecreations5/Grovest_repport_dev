import { parseManualNumericCell } from "./manualSingleInvestmentImportSafety.js";

/**
 * Narrow signature for the simplified Manual Investments worksheet.
 * This is deliberately separate from generic provider sheet mapping: manual
 * holdings require an explicitly selected GrowVest investor and the existing
 * one-investor identity/cashflow validation workflow.
 */
const clean = (value) => String(value ?? "").trim();
const header = (value) => clean(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const nameKey = (value) => header(value).replace(/\s+/g, " ");

export function detectSimpleManualInvestmentWorkbook(sheets = []) {
  const sheet = sheets.find((item) => header(item.sheetName) === "manual investments");
  if (!sheet) return null;
  const matrix = Array.isArray(sheet.matrix) ? sheet.matrix : [];
  const typeHeaders = new Set(["investment type", "product type", "asset type", "type"]);
  const investmentHeaders = new Set(["product investment name", "investment name", "instrument name", "scheme name", "stock name", "fund name"]);
  const headerIndex = matrix.findIndex((row) => {
    const fields = new Set((Array.isArray(row) ? row : []).map(header));
    return [...typeHeaders].some((value) => fields.has(value))
      && [...investmentHeaders].some((value) => fields.has(value));
  });
  // Sheet name alone is authoritative for routing: never pass a malformed
  // Manual Investments worksheet into the generic provider commit path.
  if (headerIndex < 0) return {
    sheetName: sheet.sheetName, holdingCount: 0, investorName: "",
    multipleInvestorNames: false, missingInvestorNames: true,
    containsSampleBanner: false, invalidHeader: true
  };
  const columns = (matrix[headerIndex] || []).map(header);
  const nameCol = columns.findIndex((value) => ["investor name", "client name"].includes(value));
  const panCol = columns.findIndex((value) => ["pan", "pan number", "investor pan", "client pan", "pan no"].includes(value));
  const investmentCol = columns.findIndex((value) => investmentHeaders.has(value));
  const holdingRows = matrix.slice(headerIndex + 1).filter((row) => clean(row?.[investmentCol]) && !/^(?:grand )?total$|^summary$/i.test(clean(row?.[investmentCol])));
  const amountSummary = (aliases) => {
    const col = columns.findIndex((value) => aliases.includes(value));
    if (col < 0 || !holdingRows.length) return null;
    const values = holdingRows.map((row) => {
      try {
        const parsed = parseManualNumericCell(row?.[col]);
        return parsed.provided ? parsed.value : NaN;
      } catch { return NaN; }
    });
    return values.every((value) => Number.isFinite(value) && value >= 0) ? Math.round(values.reduce((a,b) => a + b, 0) * 100) / 100 : null;
  };
  const names = [...new Map(holdingRows.map((row) => nameCol >= 0 ? clean(row?.[nameCol]) : "").filter(Boolean)
    .map((name) => [nameKey(name), name])).values()];
  const pans = holdingRows.map((row) => clean(row?.[panCol]).replace(/\s+/g, "").toUpperCase());
  const uniquePans = new Set(pans);
  const investorPan = panCol >= 0 && uniquePans.size === 1 && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pans[0] || "") ? pans[0] : "";
  const containsSampleBanner = matrix.slice(0, headerIndex).some((row) =>
    (Array.isArray(row) ? row : []).some((cell) => /filled sample data only/i.test(clean(cell))));
  return {
    sheetName: sheet.sheetName,
    holdingCount: holdingRows.length,
    investedAmount: amountSummary(["invested amount", "total invested", "investment amount", "cost value"]),
    currentValue: amountSummary(["current value", "market value", "fund value", "valuation"]),
    investorPan,
    investorName: names.length === 1 ? names[0] : "",
    multipleInvestorNames: names.length > 1,
    missingInvestorNames: nameCol < 0 || holdingRows.some((row) => !clean(row?.[nameCol])),
    invalidHeader: false,
    containsSampleBanner
  };
}

/** PMS labels must not fall into the 'equity' delivery-stock branch. */
export function manualInvestmentTypeHint(value) {
  const text = header(value);
  if (text.includes("pms") && text.includes("aif")) return "ambiguous_pms_aif";
  if (text.includes("pms")) return "pms";
  if (text.includes("aif")) return "aif";
  if (text.includes("mutual fund") || text === "mf" || text === "sip") return "mutual_fund";
  if (text.includes("equity") || text.includes("stock")) return "stock_delivery";
  return "unspecified";
}

/** Recognise explicit manual markers, including older preview payloads. */
export function isManualInvestmentPreview(item = {}) {
  return item.reportType === "growvest_manual_investment"
    || item.manualInvestmentTemplate === true
    || header(item.sheetName) === "manual investments";
}
