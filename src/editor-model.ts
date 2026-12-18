import { insert } from "./keypad.ts";
import {
	CalculatorError,
	functions,
	MAX_SOURCE_LENGTH,
	parse,
	precedence,
} from "./parser.ts";

type Range = { from: number; to: number };
type Row = Range & { kind: "row"; children: Layout[] };
type Group = Range & {
	kind: "group";
	body: Row;
	closed: boolean;
	open: string;
};
export type Fraction = Range & {
	kind: "fraction";
	numerator: Layout;
	denominator: Layout;
	canonical: boolean;
};
type Power = Range & { kind: "power"; base: Layout; exponent: Layout };
type Call = Range & { kind: "call"; name: string; args: Group };
export type Layout =
	Row | Group | Fraction | Power | Call | (Range & { kind: "text" });
type Token = Range & { text: string; normalized: string; operand: boolean };

// An editor layout also accepts partial expressions and unknown characters so
// the cursor and already constructed fractions survive a calculation error.
const lex =
	/\s+|(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+−–-]?\d+)?|(?:[a-zA-Z_][a-zA-Z_0-9]*'*|π)|#\d+|\*\*|./gs;
const normalized: Record<string, string> = {
	"−": "-",
	"–": "-",
	"×": "*",
	"·": "*",
	"÷": "/",
	"**": "^",
};
const textNode = (from: number, to: number): Layout => ({
	kind: "text",
	from,
	to,
});
const operandContent = (node: Layout): Layout =>
	node.kind === "group" && node.open === "(" ? node.body : node;

export function expressionLayout(text: string): Row {
	if (text.length > MAX_SOURCE_LENGTH)
		return {
			kind: "row",
			from: 0,
			to: text.length,
			children: [textNode(0, text.length)],
		};
	const tokens: Token[] = Array.from(text.matchAll(lex))
		.filter(([s]) => !/^\s+$/.test(s))
		.map(({ 0: s, index }) => ({
			text: s,
			normalized: normalized[s] ?? s.toLowerCase(),
			from: index,
			to: index + s.length,
			operand: /^[\d.,a-z_π#([√]/i.test(s),
		}));
	if (tokens.length > 1024)
		return {
			kind: "row",
			from: 0,
			to: text.length,
			children: [textNode(0, text.length)],
		};
	let index = 0;
	const peek = () => tokens[index];
	const at = (s: string) => peek()?.text === s;

	function row(from: number, close: string, depth: number): Row {
		const children: Layout[] = [];
		while (peek() && !at(close)) {
			const previous = index;
			const node = expression(0, depth);
			if (index === previous) {
				const token = tokens[index++];
				children.push(textNode(token.from, token.to));
			} else children.push(node);
		}
		return { kind: "row", children, from, to: peek()?.from ?? text.length };
	}

	function group(open: Token, depth: number, atomic = true): Layout {
		const close = open.text === "(" ? ")" : "]";
		const body = row(open.to, close, depth + 1);
		const closed = at(close);
		const to = closed ? tokens[index++].to : body.to;
		const node = body.children.length === 1 ? body.children[0] : undefined;
		// The complete fraction is parenthesized in the linear source so that it
		// acts as an atom even when followed by a power or implicit product.
		if (
			atomic &&
			open.text === "(" &&
			closed &&
			node?.kind === "fraction" &&
			!node.canonical &&
			node.from === open.to &&
			node.to === body.to &&
			text[node.from] === "(" &&
			text[node.to - 1] === ")" &&
			text[node.numerator.from - 1] === "(" &&
			text.slice(node.numerator.to, node.denominator.from) === ")/(" &&
			text[node.denominator.to] === ")"
		) {
			return { ...node, from: open.from, to, canonical: true };
		}
		return {
			kind: "group",
			from: open.from,
			to,
			body,
			closed,
			open: open.text,
		};
	}

	function expression(minimum: number, depth: number): Layout {
		const token = peek();
		if (!token || /[)\];=]/.test(token.text) || depth > 100)
			return textNode(token?.from ?? text.length, token?.from ?? text.length);
		index++;
		let left: Layout = textNode(token.from, token.to);
		if (token.text === "(" || token.text === "[") {
			left = group(token, depth);
		} else if (token.normalized === "+" || token.normalized === "-") {
			const right = expression(30, depth + 1);
			left = {
				kind: "row",
				from: token.from,
				to: right.to,
				children: [left, right],
			};
		} else if (token.text === "√") {
			const right = expression(41, depth + 1);
			left = {
				kind: "row",
				from: token.from,
				to: right.to,
				children: [left, right],
			};
		} else if (functions.has(token.normalized) && at("(")) {
			const args = group(tokens[index++], depth, false);
			if (args.kind === "group")
				left = {
					kind: "call",
					from: token.from,
					to: args.to,
					name: token.normalized,
					args,
				};
			else
				left = {
					kind: "row",
					from: token.from,
					to: args.to,
					children: [left, args],
				};
		}
		// A lone binary operator is still editable while its operand is missing.
		while (peek()) {
			const next = peek();
			if (/^[!%°²³]$/.test(next.text)) {
				if (minimum > 50) break;
				index++;
				left = {
					kind: "row",
					from: left.from,
					to: next.to,
					children: [left, textNode(next.from, next.to)],
				};
				continue;
			}
			const op =
				Object.hasOwn(precedence, next.normalized) &&
				next.normalized !== "implicit"
					? next.normalized
					: next.operand
						? "implicit"
						: "";
			const priority = precedence[op];
			if (!op || priority < minimum) break;
			if (op !== "implicit") index++;
			const right = expression(priority + (op === "^" ? 0 : 1), depth + 1);
			if (op === "/")
				left = {
					kind: "fraction",
					from: left.from,
					to: right.to,
					numerator: operandContent(left),
					denominator: operandContent(right),
					canonical: false,
				};
			else if (op === "^")
				left = {
					kind: "power",
					from: left.from,
					to: right.to,
					base: left,
					exponent: operandContent(right),
				};
			else
				left = {
					kind: "row",
					from: left.from,
					to: right.to,
					children: [left, right],
				};
			if (right.from === right.to) break;
		}
		return left;
	}

	return row(0, "", 0);
}

export function layoutChildren(node: Layout): Layout[] {
	switch (node.kind) {
		case "row":
			return node.children;
		case "group":
			return [node.body];
		case "fraction":
			return [node.numerator, node.denominator];
		case "power":
			return [node.base, node.exponent];
		case "call":
			return [node.args];
		case "text":
			return [];
	}
}

export function fractions(layout: Layout): Fraction[] {
	return [
		...layoutChildren(layout).flatMap(fractions),
		...(layout.kind === "fraction" ? [layout] : []),
	];
}

// Migrate ordinary division strings (including pasted expressions) into the
// editable representation and translate native selection offsets along with them.
export function normalizeFractions(
	text: string,
	start = text.length,
	end = start,
) {
	const layout = expressionLayout(text);
	if (!fractions(layout).some((part) => !part.canonical))
		return { text, start, end };
	let incomplete = false;
	try {
		parse(text);
	} catch (error) {
		if (!(error instanceof CalculatorError && error.incomplete))
			return { text, start, end };
		incomplete = true;
	}
	let result = "";
	const positions: number[] = [];
	function copy(from: number, to: number) {
		for (let i = from; i <= to; i++) positions[i] = result.length + i - from;
		result += text.slice(from, to);
	}
	function visit(node: Layout) {
		if (node.kind === "fraction" && !node.canonical) {
			const before = result.length;
			result += "((";
			for (let i = node.from; i < node.numerator.from; i++)
				positions[i] = result.length;
			visit(node.numerator);
			for (let i = node.numerator.to + 1; i < node.denominator.from; i++)
				positions[i] = result.length;
			result += ")/(";
			visit(node.denominator);
			for (let i = node.denominator.to + 1; i < node.to; i++)
				positions[i] = result.length;
			result += "))";
			positions[node.from] = before;
			positions[node.to] = result.length;
			return;
		}
		let offset = node.from;
		for (const child of layoutChildren(node)) {
			copy(offset, child.from);
			visit(child);
			offset = child.to;
		}
		copy(offset, node.to);
	}
	visit(layout);
	// Additional delimiters must not take an otherwise valid legacy expression
	// over the calculator's length or depth limit.
	try {
		parse(result);
	} catch (error) {
		if (!incomplete || !(error instanceof CalculatorError && error.incomplete))
			return { text, start, end };
	}
	return {
		text: result,
		start: positions[start] ?? result.length,
		end: positions[end] ?? result.length,
	};
}

export function caretPositions(
	text: string,
	parts = fractions(expressionLayout(text)),
): number[] {
	return Array.from({ length: text.length + 1 }, (_, index) => index).filter(
		(index) =>
			!parts.some(
				(part) =>
					part.canonical &&
					((index > part.from && index < part.numerator.from) ||
						(index > part.numerator.to && index < part.denominator.from) ||
						(index > part.denominator.to && index < part.to)),
			),
	);
}

export function closestPosition(positions: number[], value: number): number {
	return positions.reduce(
		(best, position) =>
			Math.abs(position - value) < Math.abs(best - value) ? position : best,
		positions[0] ?? 0,
	);
}

export function moveCaret(
	text: string,
	start: number,
	end: number,
	direction: "left" | "right" | "up" | "down",
) {
	const parts = fractions(expressionLayout(text)).filter(
		(part) => part.canonical,
	);
	const positions = caretPositions(text, parts);
	if (direction === "left")
		return start !== end
			? start
			: (positions.findLast((position) => position < start) ?? start);
	if (direction === "right")
		return start !== end
			? end
			: (positions.find((position) => position > end) ?? end);
	for (const part of parts) {
		const from = direction === "up" ? part.denominator : part.numerator;
		const to = direction === "up" ? part.numerator : part.denominator;
		if (start >= from.from && start <= from.to) {
			return closestPosition(
				positions.filter(
					(position) => position >= to.from && position <= to.to,
				),
				to.from + Math.min(start - from.from, to.to - to.from),
			);
		}
	}
	return undefined;
}

function selectedRange(
	parts: Fraction[],
	start: number,
	end: number,
): [number, number] {
	for (const part of parts) {
		if (start === end || end <= part.from || start >= part.to) continue;
		const contained = [part.numerator, part.denominator].some(
			(range) => start >= range.from && end <= range.to,
		);
		if (!contained) {
			start = Math.min(start, part.from);
			end = Math.max(end, part.to);
		}
	}
	return [start, end];
}

// Find the local expression to the left of the caret, respecting the enclosing
// numerator, denominator, brackets, function argument and assignment.
function expressionStart(text: string, layout: Layout, caret: number): number {
	let start = 0;
	function visit(node: Layout) {
		if (caret < node.from || caret > node.to) return;
		if (
			node.kind === "group" &&
			caret >= node.body.from &&
			caret <= node.body.to
		)
			start = node.body.from;
		if (node.kind === "fraction") {
			for (const part of [node.numerator, node.denominator])
				if (caret >= part.from && caret <= part.to) start = part.from;
		}
		if (
			node.kind === "power" &&
			text[node.exponent.from - 1] === "(" &&
			caret >= node.exponent.from &&
			caret <= node.exponent.to
		)
			start = node.exponent.from;
		for (const child of layoutChildren(node)) visit(child);
	}
	visit(layout);
	let depth = 0;
	for (let i = start; i < caret; i++) {
		const char = text[i];
		if (char === "(" || char === "[") depth++;
		else if (char === ")" || char === "]") depth--;
		else if (!depth && (char === "=" || char === ";")) start = i + 1;
	}
	while (start < caret && /\s/.test(text[start])) start++;
	if (/[+−–*×·÷/^-]$/.test(text.slice(start, caret).trimEnd())) return caret;
	return start;
}

export function editExpression(
	code: string,
	text: string,
	start: number,
	end = start,
) {
	const normalized = normalizeFractions(text, start, end);
	({ text, start, end } = normalized);
	const layout = expressionLayout(text);
	const parts = fractions(layout).filter((part) => part.canonical);
	const positions = caretPositions(text, parts);
	start = closestPosition(positions, start);
	end = closestPosition(positions, end);
	[start, end] = selectedRange(parts, start, end);
	const replace = (value: string, caret: number, from = start, to = end) => ({
		text: text.slice(0, from) + value + text.slice(to),
		caret,
	});
	if (["frac", "/", "÷"].includes(code)) {
		const from = start !== end ? start : expressionStart(text, layout, start);
		const numerator = text.slice(from, end);
		return replace(
			`((${numerator})/())`,
			numerator ? from + numerator.length + 5 : from + 2,
			from,
			end,
		);
	}
	if (start === end) {
		for (const part of parts) {
			const num = part.numerator;
			const den = part.denominator;
			if (
				(code === "(" && (start === part.from || start === part.to)) ||
				(code === ")" && start === part.to && text[start] !== ")")
			) {
				return replace(
					`(${text.slice(part.from, part.to)})`,
					part.to + 2,
					part.from,
					part.to,
				);
			}
			if (code === ")" && (start === num.to || start === den.to)) {
				const after =
					text[part.to] === ")" && positions.includes(part.to + 1)
						? part.to + 1
						: part.to;
				return { text, caret: start === num.to ? den.from : after };
			}
			if (code === "back") {
				if (start === part.to) return { text, caret: den.to };
				if (start === den.from) {
					if (den.from === den.to)
						return replace(
							text.slice(num.from, num.to),
							part.from + num.to - num.from,
							part.from,
							part.to,
						);
					return { text, caret: num.to };
				}
				if (start === num.from) return { text, caret: part.from };
			}
			if (code === "delete") {
				if (start === part.from) return { text, caret: num.from };
				if (start === num.to) return { text, caret: den.from };
				if (start === den.to) return { text, caret: part.to };
			}
		}
	}
	if (code === "delete")
		return replace(
			"",
			start,
			start,
			start === end ? Math.min(text.length, end + 1) : end,
		);
	const next = insert(code, text, start, end);
	return { text: next.text, caret: next.caret };
}
