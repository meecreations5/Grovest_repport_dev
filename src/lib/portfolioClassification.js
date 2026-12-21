import { PORTFOLIO_PRODUCT_TYPES, PORTFOLIO_PRODUCT_LABELS } from "@/lib/constants/portfolio";
import { manualInvestmentTypeHint } from "@/lib/manualInvestmentWorkbookRouting";
const normaliseHeader = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const TYPE_MAP = new Map([
  ["mutual fund", PORTFOLIO_PRODUCT_TYPES.MUTUAL_FUND], ["mf", PORTFOLIO_PRODUCT_TYPES.MUTUAL_FUND], ["sip", PORTFOLIO_PRODUCT_TYPES.MUTUAL_FUND],
  ["direct equity", PORTFOLIO_PRODUCT_TYPES.STOCK_DELIVERY], ["delivery equity", PORTFOLIO_PRODUCT_TYPES.STOCK_DELIVERY], ["stock delivery", PORTFOLIO_PRODUCT_TYPES.STOCK_DELIVERY], ["equity", PORTFOLIO_PRODUCT_TYPES.STOCK_DELIVERY],
  ["ulip", PORTFOLIO_PRODUCT_TYPES.ULIP], ["pms", PORTFOLIO_PRODUCT_TYPES.PMS], ["bond", PORTFOLIO_PRODUCT_TYPES.BOND], ["bonds", PORTFOLIO_PRODUCT_TYPES.BOND],
  ["fixed deposit", PORTFOLIO_PRODUCT_TYPES.FIXED_DEPOSIT], ["fd", PORTFOLIO_PRODUCT_TYPES.FIXED_DEPOSIT], ["gold", PORTFOLIO_PRODUCT_TYPES.GOLD],
  ["real estate", PORTFOLIO_PRODUCT_TYPES.REAL_ESTATE], ["etf", PORTFOLIO_PRODUCT_TYPES.ETF], ["other", PORTFOLIO_PRODUCT_TYPES.OTHER],
  ["aif", PORTFOLIO_PRODUCT_TYPES.OTHER], ["nps", PORTFOLIO_PRODUCT_TYPES.OTHER], ["ppf", PORTFOLIO_PRODUCT_TYPES.OTHER], ["epf", PORTFOLIO_PRODUCT_TYPES.OTHER]
]);

export function normaliseInvestmentType(value) {
  const text = normaliseHeader(value);
  if (TYPE_MAP.has(text)) return TYPE_MAP.get(text);
  if (text.includes("mutual")) return PORTFOLIO_PRODUCT_TYPES.MUTUAL_FUND;
  // e.g. "Equity PMS" / "Aggressive Equity PMS" is PMS, not delivery stock.
  if (manualInvestmentTypeHint(text) === "pms" || manualInvestmentTypeHint(text) === "ambiguous_pms_aif") return PORTFOLIO_PRODUCT_TYPES.PMS;
  if (text.includes("equity") || text.includes("stock")) return PORTFOLIO_PRODUCT_TYPES.STOCK_DELIVERY;
  if (text.includes("ulip")) return PORTFOLIO_PRODUCT_TYPES.ULIP;
  if (text.includes("bond")) return PORTFOLIO_PRODUCT_TYPES.BOND;
  if (text.includes("deposit")) return PORTFOLIO_PRODUCT_TYPES.FIXED_DEPOSIT;
  if (text.includes("gold")) return PORTFOLIO_PRODUCT_TYPES.GOLD;
  if (text.includes("real")) return PORTFOLIO_PRODUCT_TYPES.REAL_ESTATE;
  if (text.includes("etf")) return PORTFOLIO_PRODUCT_TYPES.ETF;
  return PORTFOLIO_PRODUCT_TYPES.OTHER;
}

export const investmentTypeOptions = Object.entries(PORTFOLIO_PRODUCT_LABELS).map(([value,label]) => ({value,label}));
export const investmentModeOptions = ["Lump Sum", "SIP", "Both", "Delivery", "ULIP Fund", "Other"];
export function normaliseInvestmentMode(value) {
  const text = normaliseHeader(value);
  if (["sip lump sum", "lump sum sip", "both", "sip and lump sum"].includes(text)) return "Both";
  if (["lumpsum", "lump sum", "one time"].includes(text)) return "Lump Sum";
  return investmentModeOptions.find(mode => normaliseHeader(mode) === text) || String(value ?? "").trim();
}
export function editablePortfolioGoals(investor = {}) {
  const rows = investor.bucketList?.length ? investor.bucketList : (investor.goals || []);
  const used = new Set(rows.map(g => String(g.id || g.goalId || "")).filter(Boolean));
  return rows.map((g,i) => {
    let id = String(g.id || g.goalId || "");
    if (!id) { id = `goal-${i+1}`; while (used.has(id)) id += "-legacy"; used.add(id); }
    return {...g, id};
  });
}
