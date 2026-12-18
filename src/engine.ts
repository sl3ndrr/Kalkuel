import {
	CalculatorError,
	escapeMath,
	functions,
	isLiteral,
	mathMarkup,
	parse,
	type Expression,
} from "./parser.ts";
import {
	degreeInverse,
	degreeTrig,
	I,
	N_ONE,
	N_ZERO,
	Numeric,
	number,
} from "./numeric.ts";
import {
	abs,
	div,
	E,
	exactLog,
	formatReal,
	integer,
	integerValue,
	isNegative,
	isZero,
	MAX_DIGITS,
	PI,
	Rational,
	type Real,
	UndefinedValue,
	undefinedValue,
} from "./real.ts";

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

function realNumber(value: Numeric): Real {
	return value.real ? value.re : undefinedValue();
}

function wholeNumber(value: Numeric): bigint {
	return integerValue(realNumber(value)) ?? undefinedValue();
}

const factorialResultLimit = 10n ** BigInt(MAX_DIGITS);

function factorial(value: Numeric): Numeric {
	const n = wholeNumber(value);
	if (n < 0n) undefinedValue();
	let result = 1n;
	for (let i = 2n; i <= n; i++) {
		result *= i;
		// Stop as soon as the exact integer would exceed the Rational limit.
		if (result >= factorialResultLimit)
			throw new CalculatorError(
				`Fakultät außerhalb des Rechenbereichs (maximal ${MAX_DIGITS} Ziffern).`,
			);
	}
	return number(result);
}

function combinations(a: Numeric, b: Numeric, ordered: boolean): Numeric {
	const n = wholeNumber(a);
	let k = wholeNumber(b);
	if (n < 0n || k < 0n || k > n) undefinedValue();
	if (!ordered && k > n - k) k = n - k;
	if (k > 1024n) undefinedValue();
	let result = N_ONE;
	for (let i = 1n; i <= k; i++) {
		result = result.mul(number(n - i + 1n));
		if (!ordered) result = result.div(number(i));
	}
	return result;
}

function binary(op: string, a: Numeric, b: Numeric, context: Context): Numeric {
	switch (op) {
		case "npr":
		case "ncr":
			return combinations(a, b, op === "npr");
		case "+":
			return a.add(b);
		case "-":
			return a.sub(b);
		case "*":
		case "implicit":
			return a.mul(b);
		case "/":
			return a.div(b);
		case "^":
			return a.pow(b, context.complex);
		default:
			throw new CalculatorError(`Unbekannter Operator: ${op}`);
	}
}

function root(degree: Numeric, value: Numeric, context: Context): Numeric {
	const n = degree.real ? integerValue(degree.re) : undefined;
	const exponent = N_ONE.div(degree);
	if (value.real && isNegative(value.re) && n !== undefined && n % 2n !== 0n)
		return value
			.scale(integer(-1))
			.pow(exponent, context.complex)
			.scale(integer(-1));
	return value.pow(exponent, context.complex);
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
	if (!count || (name === "stdev" && count < 2)) undefinedValue();
	const values = args.flat();
	const mean = values
		.reduce((sum, value) => sum.add(value), N_ZERO)
		.div(number(count));
	if (name === "mean") return mean;
	realNumber(mean);
	const squares = values.reduce((sum, value) => {
		realNumber(value);
		const deviation = value.sub(mean);
		return sum.add(deviation.mul(deviation));
	}, N_ZERO);
	return squares
		.div(number(name === "stdev" ? count - 1 : count))
		.sqrt(context.complex);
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
			return a.sqrt(context.complex);
		case "root":
			return root(a, b, context);
		case "abs":
			return new Numeric(a.abs());
		case "sin":
		case "cos":
		case "tan":
			return context.degrees
				? new Numeric(degreeTrig(name, realNumber(a)))
				: a.trig(name);
		case "asin":
		case "acos":
		case "atan":
			return context.degrees
				? new Numeric(degreeInverse(name, realNumber(a)))
				: a.inverseTrig(name, context.complex);
		case "exp":
			return a.exp();
		case "ln":
			return a.log(context.complex);
		case "log": {
			const base = b ?? number(10);
			const exact = a.real && base.real ? exactLog(a.re, base.re) : undefined;
			return exact
				? new Numeric(exact)
				: a.log(context.complex).div(base.log(context.complex));
		}
		case "round": {
			const places = wholeNumber(b ?? N_ZERO);
			if (places < -100n || places > 100n) undefinedValue();
			return a.round(places);
		}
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
			return new Numeric(PI);
		case "e":
			return new Numeric(E);
		case "i":
			if (context.complex) return I;
			throw new CalculatorError("Aktiviere den komplexen Modus für i.");
		case "ans":
			if (context.ans !== undefined) return context.ans;
			throw new CalculatorError("Es gibt kein vorheriges Ergebnis.");
	}
	const value = context.variables.get(name);
	if (value !== undefined) return value;
	throw new CalculatorError(`Unbekannte Variable: ${name}`);
}

// Parentheses and a leading sign do not change a percentage operand's
// meaning. Other operators/functions evaluate it as an ordinary fraction.
function percentageOperand(expression: Expression): boolean {
	if (expression.kind === "group" || expression.kind === "unary")
		return percentageOperand(expression.body);
	return expression.kind === "postfix" && expression.op === "%";
}

function expressionValue(expression: Expression, context: Context): Value {
	switch (expression.kind) {
		case "number":
			return new Numeric(Rational.parse(expression.text));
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
			return expression.op === "-" ? value.scale(integer(-1)) : value;
		}
		case "postfix": {
			const value = numeric(expressionValue(expression.body, context));
			if (expression.op === "!") return factorial(value);
			if (expression.op === "%") return value.div(number(100));
			return context.degrees ? value : value.scale(div(PI, integer(180)));
		}
		case "binary": {
			const a = numeric(expressionValue(expression.left, context));
			let b = numeric(expressionValue(expression.right, context));
			if (
				(expression.op === "+" || expression.op === "-") &&
				percentageOperand(expression.right)
			)
				b = a.mul(b);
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

function formatNumeric(value: Numeric): string {
	if (value.real) return formatReal(value.re);
	const magnitude = formatReal(abs(value.im));
	const imaginary = magnitude === "1" ? "i" : `${magnitude}i`;
	if (isZero(value.re)) return (isNegative(value.im) ? "−" : "") + imaginary;
	return (
		formatReal(value.re) + (isNegative(value.im) ? " − " : " + ") + imaginary
	);
}

function format(value: Value): string {
	return Array.isArray(value)
		? `[${value.map(formatNumeric).join("; ")}]`
		: formatNumeric(value);
}

function fraction(value: Value): [string, string] | undefined {
	if (
		Array.isArray(value) ||
		!value.real ||
		!(value.re instanceof Rational) ||
		value.re.d === 1n
	)
		return undefined;
	return [value.re.n.toString().replace("-", "−"), value.re.d.toString()];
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
				value = undefined;
				if (error instanceof UndefinedValue) {
					result.value = "undefiniert";
					result.literal = false;
				} else {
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
		}
		context.rows.push(value);
		return result;
	});
}
