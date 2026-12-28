function clampMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function anniversary(start, years) {
  const year = start.getUTCFullYear() + years;
  const month = start.getUTCMonth();
  const day = Math.min(start.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  return new Date(Date.UTC(
    year,
    month,
    day,
    start.getUTCHours(),
    start.getUTCMinutes(),
    start.getUTCSeconds(),
    start.getUTCMilliseconds()
  ));
}

function elapsedYears(purchaseDate, asOf = new Date()) {
  const start = new Date(purchaseDate);
  const end = new Date(asOf);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return 0;
  let fullYears = Math.max(0, end.getUTCFullYear() - start.getUTCFullYear());
  while (fullYears > 0 && anniversary(start, fullYears) > end) fullYears -= 1;
  while (anniversary(start, fullYears + 1) <= end) fullYears += 1;
  const periodStart = anniversary(start, fullYears);
  const periodEnd = anniversary(start, fullYears + 1);
  const fraction = (end.getTime() - periodStart.getTime()) / (periodEnd.getTime() - periodStart.getTime());
  return fullYears + fraction;
}

export function depreciationSchedule(asset, asOf = new Date()) {
  const cost = Math.max(0, Number(asset.purchaseCost) || 0);
  const salvage = Math.min(cost, Math.max(0, Number(asset.salvageValue) || 0));
  const life = Math.max(1, Math.floor(Number(asset.usefulLife) || 1));
  const method = asset.depreciationMethod === "declining_balance" ? "declining_balance" : "straight_line";
  const rows = [];
  let opening = cost;
  const rate = Math.min(1, 2 / life);

  for (let year = 1; year <= life; year += 1) {
    const annual = method === "straight_line"
      ? (cost - salvage) / life
      : Math.max(0, opening * rate);
    const depreciation = clampMoney(Math.min(annual, Math.max(0, opening - salvage)));
    const closing = clampMoney(Math.max(salvage, opening - depreciation));
    rows.push({
      year,
      openingBookValue: clampMoney(opening),
      depreciation,
      accumulatedDepreciation: clampMoney(cost - closing),
      closingBookValue: closing
    });
    opening = closing;
  }

  const yearsElapsed = elapsedYears(asset.purchaseDate, asOf);
  const fullYears = Math.min(life, Math.floor(yearsElapsed));
  const fraction = fullYears < life ? yearsElapsed - fullYears : 0;
  const accumulated = fullYears === 0
    ? 0
    : rows[fullYears - 1].accumulatedDepreciation;
  const partial = fullYears < life ? rows[fullYears].depreciation * fraction : 0;
  const accumulatedDepreciation = clampMoney(Math.min(cost - salvage, accumulated + partial));
  const currentBookValue = clampMoney(Math.max(salvage, cost - accumulatedDepreciation));

  return {
    method,
    usefulLife: life,
    yearsElapsed: Number(yearsElapsed.toFixed(4)),
    accumulatedDepreciation,
    currentBookValue,
    schedule: rows
  };
}

export function applyDepreciation(asset, asOf = new Date()) {
  return { ...asset, ...depreciationSchedule(asset, asOf) };
}
