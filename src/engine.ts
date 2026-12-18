import Complex from "complex.js";
import {
	CalculatorError,
	escapeMath,
	functions,
	isLiteral,
	mathMarkup,
	parse,
	type Expression,
} from "./parser.ts";

export type Angle = "deg" | "rad";
export type Result = {
	value?: string;
	fraction?: [string, string];
	error?: string;
	incomplete?: boolean;
	literal?: boolean;
	math?: string;
	ans?: string;
};

type Numeric = number | Complex;
type Value = Numeric | Numeric[];
type Context = {
	degrees: boolean;
	complex: boolean;
	variables: Map<string, Value>;
	rows: (Value | undefined)[];
	ans?: Value;
};

function numeric(value: Value): Numeric {
	if (Array.isArray(value))
		throw new CalculatorError("Hier wird eine einzelne Zahl erwartet.");
	return value;
}

function complexNumber(value: Numeric): Complex {
	return typeof value === "number" ? new Complex(value) : value;
}

function realNumber(value: Numeric): number {
	if (typeof value === "number") return value;
	return value.im === 0 ? value.re : NaN;
}

function unaryFunction(
	value: Numeric,
	context: Context,
	real: (value: number) => Numeric,
	complex: (value: Complex) => Numeric,
): Numeric {
	if (typeof value === "number") {
		const result = real(value);
		if (!context.complex || typeof result !== "number" || !Number.isNaN(result))
			return result;
	}
	return context.complex ? complex(complexNumber(value)) : NaN;
}

function factorial(value: Numeric): number {
	const n = realNumber(value);
	if (!Number.isInteger(n) || n < 0 || n > 170) return NaN;
	let result = 1;
	for (let i = 2; i <= n; i++) result *= i;
	return result;
}

function combinations(a: Numeric, b: Numeric, ordered: boolean): number {
	const n = realNumber(a);
	let k = realNumber(b);
	if (
		!Number.isSafeInteger(n) ||
		!Number.isSafeInteger(k) ||
		n < 0 ||
		k < 0 ||
		k > n
	)
		return NaN;
	if (!ordered) k = Math.min(k, n - k);
	if (k > 1024) return NaN;
	let result = 1;
	for (let i = 1; i <= k; i++) {
		result *= ordered ? n - i + 1 : (n - i + 1) / i;
		if (!Number.isFinite(result)) return NaN;
	}
	return Number.isSafeInteger(Math.round(result)) ? Math.round(result) : result;
}

function binary(op: string, a: Numeric, b: Numeric, context: Context): Numeric {
	if (op === "npr" || op === "ncr") return combinations(a, b, op === "npr");
	if (op === "implicit") op = "*";
	if (typeof a === "number" && typeof b === "number") {
		switch (op) {
			case "+":
				return a + b;
			case "-":
				return a - b;
			case "*":
				return a * b;
			case "/":
				return a / b;
			case "^": {
				const result = a ** b;
				if (!context.complex || !Number.isNaN(result)) return result;
				return new Complex(a).pow(b);
			}
		}
	}
	if (!context.complex) return NaN;
	const left = complexNumber(a);
	switch (op) {
		case "+":
			return left.add(b);
		case "-":
			return left.sub(b);
		case "*":
			return left.mul(b);
		case "/":
			return left.div(b);
		case "^":
			return left.pow(b);
		default:
			throw new CalculatorError(`Unbekannter Operator: ${op}`);
	}
}

function scale(value: Numeric, factor: number): Numeric {
	return typeof value === "number" ? value * factor : value.mul(factor);
}

function root(degree: Numeric, value: Numeric, context: Context): Numeric {
	const n = realNumber(degree);
	if (
		typeof value === "number" &&
		value < 0 &&
		Number.isInteger(n) &&
		Math.abs(n % 2) === 1
	) {
		return -((-value) ** (1 / n));
	}
	if (n === 0) return NaN;
	return binary("^", value, binary("/", 1, degree, context), context);
}

function round(value: Numeric, places: Numeric): Numeric {
	const digits = realNumber(places);
	if (!Number.isInteger(digits) || Math.abs(digits) > 100) return NaN;
	const factor = 10 ** digits;
	const rounded = (x: number) => {
		const scaled = x * factor;
		return Number.isFinite(scaled) ? Math.round(scaled) / factor : x;
	};
	return typeof value === "number"
		? rounded(value)
		: new Complex(rounded(value.re), rounded(value.im));
}

function trig(
	name: "sin" | "cos" | "tan",
	argument: Numeric,
	context: Context,
): Numeric {
	const radians = context.degrees ? scale(argument, Math.PI / 180) : argument;
	return unaryFunction(
		radians,
		context,
		(value) => {
			if (name === "tan" && Math.abs(Math.cos(value)) < 1e-15) return NaN;
			const result = Math[name](value);
			return Math.abs(value) > 1e-12 && Math.abs(result) < 1e-15 ? 0 : result;
		},
		(value) => value[name](),
	);
}

function inverseTrig(
	name: "asin" | "acos" | "atan",
	value: Numeric,
	context: Context,
): Numeric {
	const radians = unaryFunction(
		value,
		context,
		(argument) => Math[name](argument),
		(argument) => argument[name](),
	);
	return context.degrees ? scale(radians, 180 / Math.PI) : radians;
}

function statistics(
	name: "mean" | "stdev" | "stdevp",
	args: Value[],
	context: Context,
): Numeric {
	const count = args.reduce<number>(
		(sum, value) => sum + (Array.isArray(value) ? value.length : 1),
		0,
	);
	if (count > 10000) throw new CalculatorError("Zu viele Listenelemente.");
	const values = args.flat();
	if (!count) return NaN;
	if (name === "mean") {
		return values.reduce<Numeric>(
			(sum, value) => binary("+", sum, scale(value, 1 / count), context),
			0,
		);
	}
	if (name === "stdev" && count < 2) return NaN;
	const numbers = values.map(realNumber);
	const mean = numbers.reduce((sum, value) => sum + value / count, 0);
	const spread = numbers.reduce(
		(norm, value) => Math.hypot(norm, value - mean),
		0,
	);
	return spread / Math.sqrt(name === "stdev" ? count - 1 : count);
}

function functionValue(name: string, args: Value[], context: Context): Numeric {
	if (args.length === 0)
		throw new CalculatorError("Funktionsargument fehlt.", true);
	if (name === "mean" || name === "stdev" || name === "stdevp")
		return statistics(name, args, context);

	const range =
		name === "root" || name === "npr" || name === "ncr"
			? [2, 2]
			: name === "round" || name === "log"
				? [1, 2]
				: [1, 1];
	if (args.length < range[0] || args.length > range[1]) {
		throw new CalculatorError(
			"Falsche Anzahl an Funktionsargumenten.",
			args.length < range[0],
		);
	}
	const values = args.map(numeric);
	const a = values[0];
	const b = values[1];
	switch (name) {
		case "sqrt":
			return unaryFunction(a, context, Math.sqrt, (value) => value.sqrt());
		case "root":
			return root(a, b, context);
		case "abs":
			return typeof a === "number" ? Math.abs(a) : a.abs();
		case "sin":
		case "cos":
		case "tan":
			return trig(name, a, context);
		case "asin":
		case "acos":
		case "atan":
			return inverseTrig(name, a, context);
		case "exp":
			return unaryFunction(a, context, Math.exp, (value) => value.exp());
		case "ln":
			return unaryFunction(a, context, Math.log, (value) => value.log());
		case "log": {
			if (b === undefined)
				return unaryFunction(a, context, Math.log10, (value) =>
					value.log().div(Math.LN10),
				);
			const numerator = unaryFunction(a, context, Math.log, (value) =>
				value.log(),
			);
			const denominator = unaryFunction(b, context, Math.log, (value) =>
				value.log(),
			);
			return binary("/", numerator, denominator, context);
		}
		case "round":
			return round(a, b ?? 0);
		case "npr":
			return combinations(a, b, true);
		case "ncr":
			return combinations(a, b, false);
		default:
			throw new CalculatorError(`Unbekannte Funktion: ${name}`);
	}
}

const constants = new Set(["π", "pi", "e", "i", "ans"]);

function nameValue(name: string, context: Context): Value {
	switch (name.toLowerCase()) {
		case "π":
		case "pi":
			return Math.PI;
		case "e":
			return Math.E;
		case "i":
			if (context.complex) return new Complex(0, 1);
			throw new CalculatorError("Aktiviere den komplexen Modus für i.");
		case "ans":
			if (context.ans !== undefined) return context.ans;
			throw new CalculatorError("Es gibt kein vorheriges Ergebnis.");
	}
	const value = context.variables.get(name);
	if (value !== undefined) return value;
	throw new CalculatorError(`Unbekannte Variable: ${name}`);
}

function expressionValue(expression: Expression, context: Context): Value {
	switch (expression.kind) {
		case "number":
			return Number(
				expression.text
					.replace(",", ".")
					.replaceAll("−", "-")
					.replaceAll("–", "-"),
			);
		case "name":
			return nameValue(expression.name, context);
		case "reference": {
			if (expression.index === 0)
				throw new CalculatorError("Die verknüpfte Zeile wurde gelöscht.");
			const value = context.rows[expression.index - 1];
			if (value === undefined)
				throw new CalculatorError(
					`Kein Ergebnis in Zeile ${expression.index}.`,
				);
			return value;
		}
		case "assignment": {
			const name = expression.name.toLowerCase();
			if (constants.has(name) || functions.has(name))
				throw new CalculatorError("Dieser Name ist reserviert.");
			const value = expressionValue(expression.body, context);
			context.variables.set(expression.name, value);
			return value;
		}
		case "group":
			return expressionValue(expression.body, context);
		case "list":
			return expression.items.map((item) =>
				numeric(expressionValue(item, context)),
			);
		case "unary": {
			const value = numeric(expressionValue(expression.body, context));
			return expression.op === "-" ? scale(value, -1) : value;
		}
		case "postfix": {
			const value = numeric(expressionValue(expression.body, context));
			if (expression.op === "!") return factorial(value);
			if (expression.op === "%") return scale(value, 0.01);
			return context.degrees ? value : scale(value, Math.PI / 180);
		}
		case "binary": {
			const a = numeric(expressionValue(expression.left, context));
			const b = numeric(expressionValue(expression.right, context));
			return binary(expression.op, a, b, context);
		}
		case "call":
			return functionValue(
				expression.name,
				expression.args.map((arg) => expressionValue(arg, context)),
				context,
			);
	}
}

function formatNumber(value: number): string {
	if (!Number.isFinite(value)) return "undefiniert";
	if (value === 0) return "0";
	const magnitude = Math.abs(value);
	const text =
		magnitude >= 1e-10 && magnitude < 1e15
			? value.toFixed(10).replace(/\.?0+$/, "")
			: value.toExponential(10).replace(/\.?0+e/, "e");
	return text.replace(".", ",").replaceAll("-", "−");
}

function formatNumeric(value: Numeric): string {
	if (typeof value === "number") return formatNumber(value);
	if (!Number.isFinite(value.re) || !Number.isFinite(value.im))
		return "undefiniert";
	const tolerance = 1e-14 * Math.max(Math.abs(value.re), Math.abs(value.im));
	const re = Math.abs(value.re) < tolerance ? 0 : value.re;
	const im = Math.abs(value.im) < tolerance ? 0 : value.im;
	if (im === 0) return formatNumber(re);
	const magnitude = formatNumber(Math.abs(im));
	const imaginary = magnitude === "1" ? "i" : `${magnitude}i`;
	if (re === 0) return (im < 0 ? "−" : "") + imaginary;
	return formatNumber(re) + (im < 0 ? " − " : " + ") + imaginary;
}

function format(value: Value): string {
	return Array.isArray(value)
		? `[${value.map(formatNumeric).join("; ")}]`
		: formatNumeric(value);
}

function fraction(value: Value): [string, string] | undefined {
	if (Array.isArray(value)) return undefined;
	const n = realNumber(value);
	const magnitude = Math.abs(n);
	if (
		!Number.isFinite(n) ||
		Number.isInteger(n) ||
		magnitude > Number.MAX_SAFE_INTEGER
	)
		return undefined;

	let p = 1;
	let q = 0;
	let previousP = 0;
	let previousQ = 1;
	let rest = magnitude;
	for (let iteration = 0; iteration < 32; iteration++) {
		const integer = Math.floor(rest);
		const numerator = integer * p + previousP;
		const denominator = integer * q + previousQ;
		if (denominator > 100000 || !Number.isSafeInteger(numerator)) break;
		if (
			numerator !== 0 &&
			denominator !== 1 &&
			Math.abs(numerator / denominator - magnitude) <=
				Math.max(1e-12, 2 * Number.EPSILON * magnitude)
		) {
			return [(n < 0 ? "−" : "") + numerator, String(denominator)];
		}
		[previousP, p] = [p, numerator];
		[previousQ, q] = [q, denominator];
		const remainder = rest - integer;
		if (remainder === 0) break;
		rest = 1 / remainder;
	}
	return undefined;
}

export function evaluate(
	lines: string[],
	angle: Angle,
	complex: boolean,
): Result[] {
	const context: Context = {
		degrees: angle === "deg" && !complex,
		complex,
		variables: new Map(),
		rows: [],
	};
	return lines.map((line) => {
		const ans = context.ans === undefined ? undefined : format(context.ans);
		const result: Result = { ans };
		let value: Value | undefined;
		if (line.trim()) {
			try {
				const expression = parse(line);
				result.math = mathMarkup(expression, ans);
				result.literal = isLiteral(expression);
				value = expressionValue(expression, context);
				result.value = format(value);
				result.fraction = fraction(value);
				context.ans = value;
			} catch (error) {
				if (!result.math) result.math = `<mtext>${escapeMath(line)}</mtext>`;
				if (error instanceof CalculatorError && error.incomplete) {
					result.incomplete = true;
				}
				result.error =
					error instanceof CalculatorError
						? error.message
						: "Berechnung fehlgeschlagen.";
			}
		}
		context.rows.push(value);
		return result;
	});
}
