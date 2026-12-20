/**
 * Isolated illustrative 13-week cash-flow simulation engine for the public Hero sandbox.
 * Uses integer-paise arithmetic internally and never touches live backend endpoints.
 */

const OPENING_CASH_PAISE = 64000000; // ₹6,40,000.00
const SAFETY_FLOOR_PAISE = 25000000; // ₹2,50,000.00

// Illustrative weekly receivable inflows & scheduled operating/supplier outflows (paise)
const BASE_WEEKLY_INFLOWS_PAISE = [
  11500000, 9500000, 14000000, 8800000, 13200000, 10500000, 14800000,
  9200000, 12600000, 11800000, 13500000, 10900000, 14200000,
];

const BASE_WEEKLY_OUTFLOWS_PAISE = [
  9800000, 11200000, 10400000, 12600000, 10200000, 11400000, 10900000,
  12200000, 10600000, 11500000, 10800000, 11900000, 10700000,
];

export const HERO_DEMO_CONFIG = {
  openingCashPaise: OPENING_CASH_PAISE,
  safetyFloorPaise: SAFETY_FLOOR_PAISE,
  maxDelayDays: 30,
  maxExtraMonthlyExpenseRupees: 150000,
};

export function formatINRCompact(paise) {
  const isNeg = paise < 0;
  const rupees = Math.abs(Math.round(paise / 100));
  const formatted = rupees.toLocaleString("en-IN");
  return `${isNeg ? "-" : ""}₹${formatted}`;
}

export function formatINRShort(paise) {
  const isNeg = paise < 0;
  const rupees = Math.abs(paise) / 100;
  if (rupees >= 100000) {
    return `${isNeg ? "-" : ""}₹${(rupees / 100000).toFixed(2)}L`;
  }
  if (rupees >= 1000) {
    return `${isNeg ? "-" : ""}₹${(rupees / 1000).toFixed(1)}k`;
  }
  return `${isNeg ? "-" : ""}₹${Math.round(rupees)}`;
}

export function runHeroCashSimulation({
  paymentDelayDays = 0,
  extraMonthlyExpenseRupees = 0,
}) {
  const clampedDelay = Math.max(0, Math.min(30, Number(paymentDelayDays) || 0));
  const clampedExtraPaisePerWeek = Math.round(
    ((Math.max(0, Number(extraMonthlyExpenseRupees) || 0) * 100) * 12) / 52
  );

  // Fractional week shift so every day on the slider produces smooth feedback
  const exactWeekShift = clampedDelay / 7;
  const shiftWhole = Math.floor(exactWeekShift);
  const shiftFrac = exactWeekShift - shiftWhole;

  // Build shifted inflows over 13 weeks
  const shiftedInflows = new Array(13).fill(0);
  for (let i = 0; i < 13; i += 1) {
    const inflow = BASE_WEEKLY_INFLOWS_PAISE[i];
    const targetA = i + shiftWhole;
    const targetB = targetA + 1;
    // Slight collection decay when invoices stretch past 14+ days
    const collectionFactor = 1 - (clampedDelay / 30) * 0.08;
    const effectiveInflow = Math.round(inflow * collectionFactor);

    if (targetA < 13) {
      shiftedInflows[targetA] += Math.round(effectiveInflow * (1 - shiftFrac));
    }
    if (targetB < 13) {
      shiftedInflows[targetB] += Math.round(effectiveInflow * shiftFrac);
    }
  }

  let runningP50 = OPENING_CASH_PAISE;
  const weeks = [];
  let firstFloorBreachWeek = null;
  let firstZeroBreachWeek = null;
  let minP50Paise = OPENING_CASH_PAISE;

  for (let idx = 0; idx < 13; idx += 1) {
    const weekNumber = idx + 1;
    const netFlow =
      shiftedInflows[idx] -
      BASE_WEEKLY_OUTFLOWS_PAISE[idx] -
      clampedExtraPaisePerWeek;

    runningP50 += netFlow;

    // Probabilistic spread widens with forecast horizon & delay uncertainty
    const horizonRatio = weekNumber / 13;
    const delayRiskMultiplier = 1 + (clampedDelay / 30) * 0.55;
    const spreadPaise = Math.round(
      (2200000 + 8200000 * Math.sqrt(horizonRatio)) * delayRiskMultiplier
    );

    const p50 = runningP50;
    const p90 = p50 + Math.round(spreadPaise * 0.85);
    const p10 = p50 - spreadPaise;

    if (p50 < minP50Paise) {
      minP50Paise = p50;
    }
    if (firstFloorBreachWeek === null && p50 < SAFETY_FLOOR_PAISE) {
      firstFloorBreachWeek = weekNumber;
    }
    if (firstZeroBreachWeek === null && p50 <= 0) {
      firstZeroBreachWeek = weekNumber;
    }

    weeks.push({
      weekNumber,
      label: `W${weekNumber}`,
      inflowPaise: shiftedInflows[idx],
      outflowPaise: BASE_WEEKLY_OUTFLOWS_PAISE[idx] + clampedExtraPaisePerWeek,
      p10Paise: p10,
      p50Paise: p50,
      p90Paise: p90,
    });
  }

  const finalWeek = weeks[weeks.length - 1];
  const headroomPaise = finalWeek.p50Paise - SAFETY_FLOOR_PAISE;

  let safetyStatus = "healthy";
  let safetyLabel = "Above Safety Floor";
  if (finalWeek.p50Paise < SAFETY_FLOOR_PAISE || firstFloorBreachWeek !== null) {
    if (finalWeek.p50Paise < 0 || firstZeroBreachWeek !== null) {
      safetyStatus = "deficit";
      safetyLabel = `Deficit Risk (W${firstZeroBreachWeek || 13})`;
    } else {
      safetyStatus = "caution";
      safetyLabel = `Floor Breach (W${firstFloorBreachWeek})`;
    }
  } else if (headroomPaise < 8000000) {
    safetyStatus = "caution";
    safetyLabel = "Thin Cash Buffer";
  }

  const runwayWeeksText =
    firstZeroBreachWeek !== null
      ? `${firstZeroBreachWeek} wks`
      : firstFloorBreachWeek !== null
        ? `${firstFloorBreachWeek} wks to floor`
        : "13+ wks";

  return {
    weeks,
    openingCashPaise: OPENING_CASH_PAISE,
    safetyFloorPaise: SAFETY_FLOOR_PAISE,
    projectedP50Paise: finalWeek.p50Paise,
    projectedP10Paise: finalWeek.p10Paise,
    projectedP90Paise: finalWeek.p90Paise,
    minP50Paise,
    headroomPaise,
    safetyStatus,
    safetyLabel,
    runwayWeeksText,
    firstFloorBreachWeek,
  };
}
