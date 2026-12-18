import { Decimal } from "decimal.js";

// Keep intermediate fractions bounded as well as input literals. Decimal's
// exponent range is wider so we can detect overflow and underflow ourselves.
export const MAX_DIGITS = 4096;
export const MAX_POWER = 32768n;
const PRECISION = 64;
Decimal.set({ precision: PRECISION, rounding: Decimal.ROUND_HALF_EVEN });

export class UndefinedValue extends Error {}

export function undefinedValue(): never {
	throw new UndefinedValue();
}

const magnitude = (n: bigint) => (n < 0n ? -n : n);

function gcd(a: bigint, b: bigint): bigint {
	a = magnitude(a);
	b = magnitude(b);
	while (b !== 0n) [a, b] = [b, a % b];
	return a;
}

export class Rational {
	readonly n: bigint;
	readonly d: bigint;

	constructor(n: bigint, d = 1n) {
		if (d === 0n) undefinedValue();
		const divisor = gcd(n, d) * (d < 0n ? -1n : 1n);
		this.n = n / divisor;
		this.d = d / divisor;
		if (
			magnitude(this.n).toString().length > MAX_DIGITS ||
			this.d.toString().length > MAX_DIGITS
		)
			undefinedValue();
	}

	static parse(text: string): Rational {
		const [mantissa, exponent = "0"] = text
			.replace(",", ".")
			.replace(/[−–]/g, "-")
			.toLowerCase()
			.split("e");
		const [whole, fraction = ""] = mantissa.split(".");
		const shift = Number(exponent) - fraction.length;
		if (!Number.isSafeInteger(shift) || Math.abs(shift) > MAX_DIGITS)
			undefinedValue();
		const digits = BigInt(whole + fraction);
		return shift < 0
			? new Rational(digits, 10n ** BigInt(-shift))
			: new Rational(digits * 10n ** BigInt(shift));
	}
}

export type Real = Rational | Decimal;
export const ZERO = new Rational(0n);
export const ONE = new Rational(1n);
export const TWO = new Rational(2n);
export const integer = (n: number | bigint) => new Rational(BigInt(n));

export function checked(value: Decimal): Decimal {
	if (!value.isFinite() || Math.abs(value.e) > MAX_DIGITS) undefinedValue();
	return value;
}

export function decimal(value: Real): Decimal {
	return value instanceof Rational
		? checked(new Decimal(value.n.toString()).div(value.d.toString()))
		: value;
}

export const PI = checked(Decimal.acos(-1));
export const E = checked(Decimal.exp(1));

export function isZero(value: Real): boolean {
	return value instanceof Rational ? value.n === 0n : value.isZero();
}

export function isNegative(value: Real): boolean {
	return value instanceof Rational ? value.n < 0n : value.lt(0);
}

export function neg(value: Real): Real {
	return value instanceof Rational
		? new Rational(-value.n, value.d)
		: value.neg();
}

export function abs(value: Real): Real {
	return isNegative(value) ? neg(value) : value;
}

export function add(a: Real, b: Real): Real {
	if (a instanceof Rational && b instanceof Rational)
		return new Rational(a.n * b.d + b.n * a.d, a.d * b.d);
	return checked(decimal(a).plus(decimal(b)));
}

export function sub(a: Real, b: Real): Real {
	return add(a, neg(b));
}

export function mul(a: Real, b: Real): Real {
	if (
		(a instanceof Rational && isZero(a)) ||
		(b instanceof Rational && isZero(b))
	)
		return ZERO;
	if (a instanceof Rational && b instanceof Rational)
		return new Rational(a.n * b.n, a.d * b.d);
	return checked(decimal(a).times(decimal(b)));
}

export function div(a: Real, b: Real): Real {
	if (isZero(b)) undefinedValue();
	if (a instanceof Rational && isZero(a)) return ZERO;
	if (a instanceof Rational && b instanceof Rational)
		return new Rational(a.n * b.d, a.d * b.n);
	return checked(decimal(a).div(decimal(b)));
}

function exactInteger(value: Real): bigint | undefined {
	return value instanceof Rational && value.d === 1n ? value.n : undefined;
}

export function integerValue(value: Real): bigint | undefined {
	if (value instanceof Rational) return exactInteger(value);
	return value.isInteger() ? BigInt(value.toFixed(0)) : undefined;
}

export function integerPower(base: Real, exponent: bigint): Real {
	if (exponent === 0n) return ONE;
	if (isZero(base)) return exponent > 0n ? ZERO : undefinedValue();
	if (base instanceof Rational && base.d === 1n) {
		if (base.n === 1n) return ONE;
		if (base.n === -1n) return exponent % 2n === 0n ? ONE : neg(ONE);
	}
	if (magnitude(exponent) > MAX_POWER) undefinedValue();
	let factor = exponent < 0n ? div(ONE, base) : base;
	let result: Real = ONE;
	for (let power = magnitude(exponent); power > 0n; power >>= 1n) {
		if (power % 2n) result = mul(result, factor);
		if (power > 1n) factor = mul(factor, factor);
	}
	return result;
}

// Newton iteration from above the integer root. A non-perfect root remains
// approximate; the equality test uses only integers.
function perfectRoot(value: bigint, degree: bigint): bigint | undefined {
	if (value < 2n || degree === 1n) return value;
	const bits = BigInt(value.toString(2).length);
	if (degree >= bits) return undefined;
	let root = 1n << ((bits + degree - 1n) / degree);
	for (;;) {
		const next =
			((degree - 1n) * root + value / root ** (degree - 1n)) / degree;
		if (next >= root) return root ** degree === value ? root : undefined;
		root = next;
	}
}

function rationalRoot(value: Rational, degree: bigint): Rational | undefined {
	if (degree <= 0n || value.n < 0n) return undefined;
	const n = perfectRoot(value.n, degree);
	const d = perfectRoot(value.d, degree);
	return n === undefined || d === undefined ? undefined : new Rational(n, d);
}

export function positivePower(base: Real, exponent: Real): Real {
	const n = exactInteger(exponent);
	if (n !== undefined) return integerPower(base, n);
	if (isZero(base)) return isNegative(exponent) ? undefinedValue() : ZERO;
	if (base instanceof Rational && exponent instanceof Rational) {
		const root = rationalRoot(base, exponent.d);
		if (root) return integerPower(root, exponent.n);
	}
	const b = decimal(base);
	const e = decimal(exponent);
	// Avoid attempting powers that would overflow or underflow the working range.
	const scaledLog = decimal(ln(base)).times(e);
	if (scaledLog.abs().gt(10000)) undefinedValue();
	// If converting the exact base to Decimal loses its difference from one,
	// the logarithm computed from that difference still retains the precision.
	return checked(b.minus(1).abs().lt(0.1) ? scaledLog.exp() : b.pow(e));
}

export function ln(value: Real): Real {
	if (isZero(value) || isNegative(value)) undefinedValue();
	if (value instanceof Rational) {
		const difference = value.n - value.d;
		if (difference === 0n) return ZERO;
		if (10n * magnitude(difference) < value.d) {
			// ln(1+x) = 2 * atanh(x/(2+x)). Starting with the exact difference
			// avoids rounding an argument very close to one to one itself.
			const x = new Decimal(difference.toString()).div(value.d.toString());
			const t = x.div(x.plus(2));
			const square = t.times(t);
			let term = t;
			let sum = t;
			for (let denominator = 3; ; denominator += 2) {
				term = term.times(square);
				const next = sum.plus(term.div(denominator));
				if (next.eq(sum)) return checked(sum.times(2));
				sum = next;
			}
		}
	}
	return checked(decimal(value).ln());
}

export function sqrt(value: Real): Real {
	if (isNegative(value)) undefinedValue();
	if (value instanceof Rational) {
		const result = rationalRoot(value, 2n);
		if (result) return result;
	}
	return checked(decimal(value).sqrt());
}

// Euclidean algorithm on powers of a common integer. When the logarithm
// is rational, successive exact divisions give its continued fraction.
function integerLog(value: bigint, base: bigint): Rational | undefined {
	let whole = 0n;
	while (value >= base) {
		if (value % base !== 0n) return undefined;
		value /= base;
		whole++;
	}
	if (value === 1n) return new Rational(whole);
	const remainder = integerLog(base, value);
	return (
		remainder && new Rational(whole * remainder.n + remainder.d, remainder.n)
	);
}

export function exactLog(value: Real, base: Real): Rational | undefined {
	if (
		!(value instanceof Rational) ||
		!(base instanceof Rational) ||
		value.n <= 0n ||
		base.n <= 0n ||
		base.n === base.d
	)
		return undefined;
	let n = value.n;
	let d = value.d;
	let p = base.n;
	let q = base.d;
	let sign = 1n;
	if (n < d) {
		[n, d] = [d, n];
		sign = -sign;
	}
	if (p < q) {
		[p, q] = [q, p];
		sign = -sign;
	}
	const power = integerLog(n, p);
	if (!power) return undefined;
	if (q === 1n) {
		if (d !== 1n) return undefined;
	} else {
		const denominatorPower = integerLog(d, q);
		if (
			!denominatorPower ||
			denominatorPower.n !== power.n ||
			denominatorPower.d !== power.d
		)
			return undefined;
	}
	return new Rational(sign * power.n, power.d);
}

export function round(value: Real, places: bigint): Real {
	const factor = integerPower(integer(10), places);
	if (value instanceof Rational) {
		const scaled = mul(value, factor) as Rational;
		const remainder = scaled.n % scaled.d;
		let rounded = scaled.n / scaled.d;
		if (2n * remainder >= scaled.d) rounded++;
		if (2n * remainder < -scaled.d) rounded--;
		return div(integer(rounded), factor);
	}
	const scale = decimal(factor);
	const rounded = value
		.times(scale)
		.toDecimalPlaces(0, Decimal.ROUND_HALF_CEIL)
		.div(scale);
	return Rational.parse(checked(rounded).toString());
}

function terminating(value: Rational): string | undefined {
	let rest = value.d;
	let twos = 0;
	let fives = 0;
	while (rest % 2n === 0n) {
		rest /= 2n;
		twos++;
	}
	while (rest % 5n === 0n) {
		rest /= 5n;
		fives++;
	}
	if (rest !== 1n) return undefined;
	const places = Math.max(twos, fives);
	if (places === 0) return value.n.toString();
	const digits = (
		magnitude(value.n) *
		2n ** BigInt(places - twos) *
		5n ** BigInt(places - fives)
	).toString();
	const sign = value.n < 0n ? "-" : "";
	const point = digits.length - places;
	if (point < -9) {
		const tail = digits.slice(1).replace(/0+$/, "");
		return `${sign}${digits[0]}${tail ? `.${tail}` : ""}e${point - 1}`;
	}
	return (
		sign +
		(point > 0
			? `${digits.slice(0, point)}.${digits.slice(point)}`
			: `0.${"0".repeat(-point)}${digits}`)
	);
}

function stripZeros(text: string): string {
	return text.replace(/\.?(?:0+)$/, "");
}

export function formatReal(value: Real): string {
	let text: string | undefined;
	if (value instanceof Rational) text = terminating(value);
	if (text === undefined) {
		const approximation = decimal(value);
		if (approximation.isZero()) return "0";
		if (
			approximation.e < -10 ||
			(approximation.e >= 15 && !(value instanceof Rational))
		) {
			text = approximation.toExponential(10).replace(/\.?0+e/, "e");
		} else if (value instanceof Rational) {
			// Round repeating fractions using the exact numerator and denominator,
			// including when the integer part is larger than Decimal's precision.
			const scale = 10n ** 10n;
			const numerator = magnitude(value.n) * scale;
			const rounded = (2n * numerator + value.d) / (2n * value.d);
			const digits = rounded.toString().padStart(11, "0");
			text =
				(value.n < 0n ? "-" : "") +
				digits.slice(0, -10) +
				"." +
				digits.slice(-10);
			text = stripZeros(text);
		} else {
			text = stripZeros(approximation.toFixed(10));
		}
	}
	return text.replace(".", ",").replaceAll("-", "−");
}
