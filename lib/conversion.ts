export type ConversionMode = "send" | "receive";
export type ConversionInputs = { amount: string; mode: ConversionMode; feePercent: string; fixedFee: string; spreadPercent: string };
export type ConversionEstimate = { paid: number; received: number; fee: number; effectiveRate: number; surplus?: number };

export function decimalInput(value: unknown): number | null {
  if (typeof value !== "string" || value.length > 32 || !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return null;
  const number = Number(value);
  // Reject nonzero amounts that underflow to 0, including extreme exponents.
  return Number.isFinite(number) && number >= 0 && (number !== 0 || !/[1-9]/.test(value.split(/e/i)[0])) ? number : null;
}

const digitsByCurrency = new Map<string, number>();
export function currencyDigits(currency: string) {
  if (!/^[A-Z]{3}$/.test(currency)) return 2;
  let digits = digitsByCurrency.get(currency);
  if (digits === undefined) {
    digits = new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    digitsByCurrency.set(currency, digits);
  }
  return digits;
}

// A decimal is units × 10^(-scale). Preserve the entered digits through the
// ceiling and forward check, including when the exact payment is a whole cent.
type Decimal = { units: bigint; scale: number };
const ten = BigInt(10), one = BigInt(1), zero = BigInt(0);
function decimal(value: string | number): Decimal {
  const [text, exponent = "0"] = String(value).trim().toLowerCase().split("e");
  const [whole, part = ""] = text.split(".");
  const units = BigInt(whole + part);
  return { units, scale: units === zero ? 0 : part.length - Number(exponent) };
}
function asNumber(value: Decimal) {
  return Number(`${value.units}e${-value.scale}`);
}
function difference(a: Decimal, b: Decimal): Decimal {
  const scale = Math.max(a.scale, b.scale);
  const units = a.units * ten ** BigInt(scale - a.scale) - b.units * ten ** BigInt(scale - b.scale);
  return { units, scale };
}
function product(a: Decimal, b: Decimal): Decimal {
  return { units: a.units * b.units, scale: a.scale + b.scale };
}
function afterPercent(text: string) {
  const percent = decimal(text);
  return difference(decimal(1), { units: percent.units, scale: percent.scale + 2 });
}

// Invert received = paid × netRate − fixedFee × effectiveRate. Divide only
// once, in units of the payment currency, with an exact ceiling.
function minimumPayment(target: Decimal, fixedCost: Decimal, netRate: Decimal, digits: number): Decimal {
  const required = difference(target, { units: -fixedCost.units, scale: fixedCost.scale });
  const power = digits + netRate.scale - required.scale;
  const numerator = required.units * ten ** BigInt(Math.max(0, power));
  const denominator = netRate.units * ten ** BigInt(Math.max(0, -power));
  return { units: (numerator + denominator - one) / denominator, scale: digits };
}

// Omitting the payment currency keeps the unrounded analytical inverse for
// callers that have no settlement unit. The dashboard always supplies it.
export function estimateConversion(input: ConversionInputs, rate: number, from?: string): ConversionEstimate | null {
  const amount = decimalInput(input.amount), feePercent = decimalInput(input.feePercent);
  const fixedFee = decimalInput(input.fixedFee), spread = decimalInput(input.spreadPercent);
  if (amount === null || feePercent === null || fixedFee === null || spread === null || feePercent >= 100 || spread >= 100 || !Number.isFinite(rate) || rate <= 0 || !["send", "receive"].includes(input.mode)) return null;
  const fx = product(decimal(rate), afterPercent(input.spreadPercent));
  const effectiveRate = asNumber(fx);
  if (!Number.isFinite(effectiveRate) || effectiveRate <= 0) return null;
  if (input.mode === "receive" && from === undefined) {
    const paid = (amount / effectiveRate + fixedFee) / (1 - feePercent / 100);
    const fee = paid * (feePercent / 100) + fixedFee;
    return Number.isFinite(paid) && Number.isFinite(fee) ? { paid, received: amount, fee, effectiveRate } : null;
  }
  const requested = decimal(input.amount), fixed = decimal(input.fixedFee);
  const retained = afterPercent(input.feePercent);
  const reverse = input.mode === "receive";
  const payment = reverse
    ? minimumPayment(requested, product(fixed, fx), product(retained, fx), currencyDigits(from!))
    : requested;
  const paid = asNumber(payment);
  if (!Number.isFinite(paid) || difference(decimal(paid), payment).units !== zero) return null;

  // Reapply the original fees to the rounded payment, not the theoretical one.
  const net = difference(product(payment, retained), fixed);
  if (net.units < zero) return null;
  const payout = product(net, fx);
  const fee = asNumber(difference(payment, net)), received = asNumber(payout);
  if (!Number.isFinite(received) || !Number.isFinite(fee) || (received === 0 && payout.units > zero)) return null;
  if (!reverse) return { paid, received, fee, effectiveRate };
  const excess = difference(payout, requested);
  if (excess.units < zero) return null;
  return { paid, received, fee, effectiveRate, surplus: asNumber(excess) };
}

export function formatAmount(value: number, currency = "USD") {
  const digits = currencyDigits(currency);
  if (value > 0 && value < 1e-8) return "<0.00000001";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: value > 0 && value < 10 ** -digits ? 8 : digits,
  });
}
