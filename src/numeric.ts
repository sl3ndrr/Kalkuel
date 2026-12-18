import { Decimal } from "decimal.js";
import {
	abs,
	add,
	checked,
	decimal,
	div,
	integer,
	integerPower,
	integerValue,
	isNegative,
	isZero,
	ln,
	MAX_POWER,
	mul,
	neg,
	ONE,
	PI,
	positivePower,
	Rational,
	type Real,
	round,
	sqrt,
	sub,
	TWO,
	undefinedValue,
	ZERO,
} from "./real.ts";

export class Numeric {
	readonly re: Real;
	readonly im: Real;

	constructor(re: Real, im: Real = ZERO) {
		this.re = re;
		this.im = im;
	}

	get real(): boolean {
		return isZero(this.im);
	}

	add(b: Numeric): Numeric {
		return new Numeric(add(this.re, b.re), add(this.im, b.im));
	}

	sub(b: Numeric): Numeric {
		return new Numeric(sub(this.re, b.re), sub(this.im, b.im));
	}

	mul(b: Numeric): Numeric {
		if (this.real && b.real) return new Numeric(mul(this.re, b.re));
		return new Numeric(
			sub(mul(this.re, b.re), mul(this.im, b.im)),
			add(mul(this.re, b.im), mul(this.im, b.re)),
		);
	}

	div(b: Numeric): Numeric {
		if (b.real) return new Numeric(div(this.re, b.re), div(this.im, b.re));
		const norm = add(mul(b.re, b.re), mul(b.im, b.im));
		return new Numeric(
			div(add(mul(this.re, b.re), mul(this.im, b.im)), norm),
			div(sub(mul(this.im, b.re), mul(this.re, b.im)), norm),
		);
	}

	scale(factor: Real): Numeric {
		return new Numeric(mul(this.re, factor), mul(this.im, factor));
	}

	abs(): Real {
		return this.real
			? abs(this.re)
			: sqrt(add(mul(this.re, this.re), mul(this.im, this.im)));
	}

	sqrt(complex: boolean): Numeric {
		if (this.real) {
			if (!isNegative(this.re)) return new Numeric(sqrt(this.re));
			if (!complex) undefinedValue();
			return new Numeric(ZERO, sqrt(neg(this.re)));
		}
		const length = this.abs();
		// Choose the component that avoids subtracting nearly equal values.
		if (!isNegative(this.re)) {
			const re = sqrt(div(add(length, this.re), TWO));
			return new Numeric(re, div(this.im, mul(TWO, re)));
		}
		const im = sqrt(div(sub(length, this.re), TWO));
		const signed = isNegative(this.im) ? neg(im) : im;
		return new Numeric(div(this.im, mul(TWO, signed)), signed);
	}

	pow(exponent: Numeric, complex: boolean): Numeric {
		const n = exponent.real ? integerValue(exponent.re) : undefined;
		if (n !== undefined) {
			if (this.real) {
				const result = integerPower(this.re, n);
				return new Numeric(
					exponent.re instanceof Rational ? result : decimal(result),
				);
			}
			if (n > MAX_POWER || n < -MAX_POWER) undefinedValue();
			let factor = n < 0n ? N_ONE.div(this) : this;
			let result = N_ONE;
			for (let power = n < 0n ? -n : n; power > 0n; power >>= 1n) {
				if (power % 2n) result = result.mul(factor);
				if (power > 1n) factor = factor.mul(factor);
			}
			return exponent.re instanceof Rational
				? result
				: new Numeric(decimal(result.re), decimal(result.im));
		}
		if (this.real && exponent.real && !isNegative(this.re))
			return new Numeric(positivePower(this.re, exponent.re));
		if (!complex) undefinedValue();
		if (
			exponent.real &&
			exponent.re instanceof Rational &&
			exponent.re.d === 2n
		)
			return this.sqrt(true).pow(new Numeric(integer(exponent.re.n)), true);
		if (this.real && isZero(this.re))
			return !isZero(exponent.re) && !isNegative(exponent.re)
				? N_ZERO
				: undefinedValue();
		return this.log(true).mul(exponent).exp();
	}

	log(complex: boolean): Numeric {
		if (this.real && !isNegative(this.re)) {
			return new Numeric(ln(this.re));
		}
		if (!complex) undefinedValue();
		return new Numeric(
			ln(this.abs()),
			this.real
				? PI
				: checked(Decimal.atan2(decimal(this.im), decimal(this.re))),
		);
	}

	exp(): Numeric {
		if (decimal(this.re).abs().gt(10000)) undefinedValue();
		const magnitude = isZero(this.re) ? ONE : checked(decimal(this.re).exp());
		if (this.real) return new Numeric(magnitude);
		return new Numeric(cosRadians(this.im), sinRadians(this.im)).scale(
			magnitude,
		);
	}

	trig(name: "sin" | "cos" | "tan"): Numeric {
		if (this.real) {
			if (name === "sin") return new Numeric(sinRadians(this.re));
			if (name === "cos") return new Numeric(cosRadians(this.re));
			const sine = sinRadians(this.re);
			const cosine = cosRadians(this.re);
			return new Numeric(div(sine, cosine));
		}
		const a = sinRadians(this.re);
		const b = cosRadians(this.re);
		if (decimal(this.im).abs().gt(10000)) undefinedValue();
		const sh = checked(decimal(this.im).sinh());
		const ch = checked(decimal(this.im).cosh());
		const sine = new Numeric(mul(a, ch), mul(b, sh));
		const cosine = new Numeric(mul(b, ch), neg(mul(a, sh)));
		return name === "sin" ? sine : name === "cos" ? cosine : sine.div(cosine);
	}

	inverseTrig(name: "asin" | "acos" | "atan", complex: boolean): Numeric {
		if (this.real) {
			const real = decimal(this.re);
			const withinUnit =
				this.re instanceof Rational
					? this.re.n >= -this.re.d && this.re.n <= this.re.d
					: real.abs().lte(1);
			if (name === "atan" || withinUnit)
				return new Numeric(
					isZero(this.re) && name !== "acos" ? ZERO : checked(real[name]()),
				);
		}
		if (!complex) undefinedValue();
		if (name === "atan") {
			const iz = I.mul(this);
			const result = I.mul(
				N_ONE.sub(iz).log(true).sub(N_ONE.add(iz).log(true)),
			).scale(new Rational(1n, 2n));
			// On the imaginary-axis branch cuts, preserve the calculator's
			// established choice of the positive real half-angle.
			return isZero(this.re) ? new Numeric(abs(result.re), result.im) : result;
		}
		const asin = I.mul(this)
			.add(N_ONE.sub(this.mul(this)).sqrt(true))
			.log(true)
			.mul(I)
			.scale(integer(-1));
		return name === "asin" ? asin : new Numeric(div(PI, TWO)).sub(asin);
	}

	round(places: bigint): Numeric {
		return new Numeric(round(this.re, places), round(this.im, places));
	}
}

export const N_ZERO = new Numeric(ZERO);
export const N_ONE = new Numeric(ONE);
export const I = new Numeric(ZERO, ONE);
export const number = (n: number | bigint) => new Numeric(integer(n));

// For angles constructed with the approximation of π, detect exact matches
// to its quadrants before calling the transcendental functions.
function quadrant(value: Real): number | undefined {
	if (isZero(value)) return 0;
	if (value instanceof Rational) return undefined;
	if (value.e > 40) return undefined;
	const halfPi = decimal(div(PI, TWO));
	const multiple = value.div(halfPi).round();
	if (!multiple.times(halfPi).eq(value)) return undefined;
	return multiple.mod(4).plus(4).mod(4).toNumber();
}

function sinRadians(value: Real): Real {
	if (decimal(value).e > 900) undefinedValue();
	const known = quadrant(value);
	return known === undefined
		? checked(decimal(value).sin())
		: integer([0, 1, 0, -1][known]);
}

function cosRadians(value: Real): Real {
	if (decimal(value).e > 900) undefinedValue();
	const known = quadrant(value);
	return known === undefined
		? checked(decimal(value).cos())
		: integer([1, 0, -1, 0][known]);
}

export function degreeTrig(name: "sin" | "cos" | "tan", angle: Real): Real {
	if (angle instanceof Rational) {
		const period = 360n * angle.d;
		const normalized = ((angle.n % period) + period) % period;
		if (normalized % angle.d === 0n) {
			const degrees = Number(normalized / angle.d);
			if (name === "tan") {
				if (degrees % 180 === 90) undefinedValue();
				if (degrees % 45 === 0)
					return integer([0, 1, 0, -1][(degrees / 45) % 4]);
			} else {
				const shifted = (degrees + (name === "cos" ? 90 : 0)) % 360;
				if (shifted % 30 === 0) {
					const halves = [
						0,
						1,
						undefined,
						2,
						undefined,
						1,
						0,
						-1,
						undefined,
						-2,
						undefined,
						-1,
					][shifted / 30];
					if (halves !== undefined) return new Rational(BigInt(halves), 2n);
				}
			}
		}
		// Reduce to the nearest quadrant before converting to decimal. Tiny
		// offsets from a multiple of 90° survive the conversion this way.
		const quarter = (normalized + 45n * angle.d) / (90n * angle.d);
		const offset = new Rational(normalized - quarter * 90n * angle.d, angle.d);
		const radians = mul(offset, div(PI, integer(180)));
		const sine = sinRadians(radians);
		const cosine = cosRadians(radians);
		const quadrant = Number(quarter % 4n);
		if (name === "sin") return [sine, cosine, neg(sine), neg(cosine)][quadrant];
		if (name === "cos") return [cosine, neg(sine), neg(cosine), sine][quadrant];
		return quadrant % 2 === 0 ? div(sine, cosine) : neg(div(cosine, sine));
	}
	return new Numeric(mul(angle, div(PI, integer(180)))).trig(name).re;
}

export function degreeInverse(
	name: "asin" | "acos" | "atan",
	value: Real,
): Real {
	if (value instanceof Rational) {
		const numerator = value.n;
		const denominator = value.d;
		if (
			name === "atan" &&
			denominator === 1n &&
			numerator >= -1n &&
			numerator <= 1n
		)
			return integer(45n * numerator);
		if (name !== "atan") {
			const doubled = 2n * numerator;
			if (doubled % denominator === 0n) {
				const index = Number(doubled / denominator) + 2;
				const arcsine = [-90, -30, 0, 30, 90][index];
				if (arcsine !== undefined)
					return integer(name === "asin" ? arcsine : 90 - arcsine);
			}
		}
	}
	return mul(
		new Numeric(value).inverseTrig(name, false).re,
		div(integer(180), PI),
	);
}
