import {
	type Expression,
	functions,
	numberToken,
	parse,
	precedence as priorities,
} from "./parser.ts";

const commandFunctions: Record<string, string> = {
	sin: "sin",
	cos: "cos",
	tan: "tan",
	arcsin: "asin",
	arccos: "acos",
	arctan: "atan",
	asin: "asin",
	acos: "acos",
	atan: "atan",
	ln: "ln",
	log: "log",
	exp: "exp",
};

const latexFunctions: Record<string, string> = {
	sin: "sin",
	cos: "cos",
	tan: "tan",
	asin: "arcsin",
	acos: "arccos",
	atan: "arctan",
	ln: "ln",
	log: "log",
	exp: "exp",
};

const normalizeNumber = (text: string) => text.replace(/[−–]/g, "-");
const normalizeName = (name: string) => (/^(pi|π)$/i.test(name) ? "pi" : name);
const functionLiteral = new RegExp(
	`^(?:${numberToken.source}|[a-zA-Z][a-zA-Z_0-9]*'*)`,
);

function render(
	expression: Expression,
	format: "latex" | "source" | "text",
): string {
	const latex = format === "latex";
	const brackets = (text: string) =>
		latex ? `\\left(${text}\\right)` : `(${text})`;
	const identifier = (name: string) => {
		if (normalizeName(name) === "pi") {
			if (latex) return "\\pi";
			return format === "source" ? "π" : "pi";
		}
		if (!latex || /^[a-zA-Z]'*$/.test(name)) return name;
		return `\\mathrm{${name.replaceAll("_", "\\_")}}`;
	};
	const unwrap = (node: Expression): Expression => {
		while (node.kind === "group") node = node.body;
		return node;
	};
	const priority = (expression: Expression): number => {
		const node = unwrap(expression);
		if (node.kind === "binary")
			return latex && node.op === "/" ? 60 : priorities[node.op];
		if (node.kind === "unary") return 30;
		if (node.kind === "postfix") return 50;
		return 60;
	};
	const child = (node: Expression, minimum: number): string => {
		const text = visit(node);
		return priority(node) < minimum ? brackets(text) : text;
	};
	const superscriptBase = (expression: Expression, minimum: number): string => {
		const node = unwrap(expression);
		return node.kind === "postfix" && node.op === "°"
			? brackets(visit(node))
			: child(node, minimum);
	};
	const visit = (expression: Expression): string => {
		const node = unwrap(expression);
		switch (node.kind) {
			case "number": {
				const text = normalizeNumber(node.text);
				return latex ? text.replaceAll(",", "{,}") : text;
			}
			case "name":
				return identifier(node.name);
			case "reference":
				return `${latex ? "\\" : ""}#${node.index}`;
			case "assignment":
				return `${identifier(node.name)}=${visit(node.body)}`;
			case "unary":
				return node.op + child(node.body, 30);
			case "postfix": {
				const op = latex
					? ({ "%": "\\%", "°": "^{\\circ}" }[node.op] ?? node.op)
					: node.op;
				const base =
					latex && node.op === "°"
						? superscriptBase(node.body, 50)
						: child(node.body, 50);
				return base + op;
			}
			case "binary": {
				if (latex && node.op === "/")
					return `\\frac{${visit(node.left)}}{${visit(node.right)}}`;
				if (latex && node.op === "^")
					return `${superscriptBase(node.left, 41)}^{${visit(node.right)}}`;
				const precedence = priorities[node.op];
				const left = child(node.left, precedence + (node.op === "^" ? 1 : 0));
				const right = child(node.right, precedence + (node.op === "^" ? 0 : 1));
				const op = node.op === "implicit" ? "*" : node.op;
				if (op === "*")
					return latex
						? `${left}\\cdot${/^[a-zA-Z]/.test(right) ? " " : ""}${right}`
						: `${left}*${right}`;
				if (op === "npr" || op === "ncr")
					return latex
						? `\\operatorname{${op}}${brackets(`${visit(node.left)};${visit(node.right)}`)}`
						: `${left} ${op} ${right}`;
				return left + op + right;
			}
			case "list": {
				const items = node.items.map(visit).join(";");
				return latex ? `\\left[${items}\\right]` : `[${items}]`;
			}
			case "call": {
				const args = node.args.map(visit);
				if (!latex) return `${node.name}(${args.join(";")})`;
				if (node.name === "sqrt" && args.length === 1)
					return `\\sqrt{${args[0]}}`;
				if (node.name === "root" && args.length === 2)
					return `\\sqrt[${args[0]}]{${args[1]}}`;
				if (node.name === "abs" && args.length === 1)
					return `\\left|${args[0]}\\right|`;
				if (node.name === "log" && args.length === 2)
					return `\\log_{${args[1]}}${brackets(args[0])}`;
				const name = Object.hasOwn(latexFunctions, node.name)
					? `\\${latexFunctions[node.name]}`
					: `\\operatorname{${node.name}}`;
				return name + brackets(args.join(";"));
			}
			case "group":
				return visit(node.body);
		}
	};
	return visit(expression);
}

// Convert a small set of math commands to grouped calculator syntax. The
// calculator's own parser then handles arithmetic and validates the result.
class LatexReader {
	private position = 0;
	private readonly source: string;
	constructor(source: string) {
		this.source = source;
	}

	private rest(): string {
		return this.source.slice(this.position);
	}

	private take(text: string): boolean {
		if (!this.rest().startsWith(text)) return false;
		this.position += text.length;
		return true;
	}

	private expect(text: string): void {
		if (!this.take(text)) throw new Error("Unclosed LaTeX group");
	}

	private skipSpace(): void {
		this.position += this.rest().match(/^\s*/)?.[0].length ?? 0;
	}

	read(end = "", depth = 0): string {
		if (depth > 100) throw new Error("LaTeX nesting limit");
		let result = "";
		while (this.position < this.source.length) {
			if (end && this.take(end)) return result;
			result += this.unit(depth);
		}
		if (end) throw new Error("Unclosed LaTeX group");
		return result;
	}

	private enclosed(open: string, close: string, depth: number): string {
		this.expect(open);
		return this.read(close, depth + 1);
	}

	private leftRight(depth: number): { open: string; body: string } {
		this.skipSpace();
		const open = this.rest()[0];
		const close = ({ "(": ")", "[": "]", "|": "|" } as Record<string, string>)[
			open
		];
		if (!close) throw new Error("Unsupported LaTeX delimiter");
		this.position++;
		const body = this.read("\\right", depth + 1);
		this.skipSpace();
		this.expect(close);
		return { open, body };
	}

	private argument(depth: number): string {
		this.skipSpace();
		if (!this.rest()) throw new Error("Missing LaTeX argument");
		const text = this.rest().startsWith("{")
			? this.enclosed("{", "}", depth)
			: this.unit(depth + 1);
		if (!text.trim()) throw new Error("Empty LaTeX argument");
		return text;
	}

	private functionArgument(depth: number): string {
		this.skipSpace();
		if (this.take("\\left")) {
			const { open, body } = this.leftRight(depth);
			if (open === "(") return body;
			return open === "[" ? `[${body}]` : `abs(${body})`;
		}
		if (this.rest().startsWith("(")) return this.enclosed("(", ")", depth);
		if (this.rest().startsWith("{")) return this.enclosed("{", "}", depth);
		const literal = this.rest().match(functionLiteral)?.[0];
		if (literal) this.position += literal.length;
		const value = literal ?? this.argument(depth);
		// TeX's unparenthesized function notation has ambiguous scope.
		this.skipSpace();
		if (
			this.rest() &&
			!/^[+\-*/);}\]]|^\\(?:cdot|times|div|right)\b/.test(this.rest())
		)
			throw new Error("Ambiguous LaTeX function argument");
		return value;
	}

	private functionCall(name: string, depth: number): string {
		this.skipSpace();
		const base =
			name === "log" && this.take("_") ? this.argument(depth) : undefined;
		const body = this.functionArgument(depth + 1);
		return ` ${name}(${body}${base === undefined ? "" : `;${base}`})`;
	}

	private command(depth: number): string {
		const command = this.rest().match(/^\\(?:[a-zA-Z]+|[^a-zA-Z])/u)?.[0];
		if (!command) throw new Error("Missing LaTeX command");
		this.position += command.length;
		const name = command.slice(1);
		if ([",", ";", ":", "!", " ", "quad", "qquad"].includes(name)) return " ";
		if (name === "cdot" || name === "times") return "*";
		if (name === "div") return "/";
		if (name === "%") return "%";
		if (name === "#") return "#";
		if (name === "pi") return " pi ";
		if (name === "left") {
			const { open, body } = this.leftRight(depth);
			if (open === "(") return `(${body})`;
			if (open === "[") return `[${body}]`;
			return ` abs(${body})`;
		}
		if (
			name === "frac" ||
			name === "dfrac" ||
			name === "tfrac" ||
			name === "binom"
		) {
			const first = this.argument(depth);
			const second = this.argument(depth);
			return name === "binom"
				? ` ncr(${first};${second})`
				: `((${first})/(${second}))`;
		}
		if (name === "sqrt") {
			this.skipSpace();
			const index = this.rest().startsWith("[")
				? this.enclosed("[", "]", depth)
				: undefined;
			const body = this.argument(depth);
			return index === undefined ? ` sqrt(${body})` : ` root(${index};${body})`;
		}
		if (name === "operatorname" || name === "mathrm" || name === "mathit") {
			this.skipSpace();
			const match = this.rest().match(
				/^\{((?:[a-zA-Z_]|\\_)(?:[a-zA-Z_0-9]|\\_)*'*)\}/,
			);
			if (!match) throw new Error("Unsupported LaTeX identifier");
			this.position += match[0].length;
			const identifier = match[1].replaceAll("\\_", "_");
			if (name !== "operatorname") return ` ${identifier} `;
			if (functions.has(identifier.toLowerCase()))
				return this.functionCall(identifier.toLowerCase(), depth);
		}
		if (Object.hasOwn(commandFunctions, name))
			return this.functionCall(commandFunctions[name], depth);
		if (functions.has(name)) return this.functionCall(name, depth);
		throw new Error("Unsupported LaTeX command");
	}

	private unit(depth: number): string {
		if (depth > 100) throw new Error("LaTeX nesting limit");
		if (this.take("{,}")) return ",";
		if (this.take("^{\\circ}") || this.take("^\\circ")) return "°";
		const first = this.rest()[0];
		if (first === "\\") return this.command(depth);
		if (first === "{") return `(${this.enclosed("{", "}", depth)})`;
		if (first === "(") return `(${this.enclosed("(", ")", depth)})`;
		if (first === "[") return `[${this.enclosed("[", "]", depth)}]`;
		if (first === "|") return ` abs(${this.enclosed("|", "|", depth)})`;
		if ("})]$&".includes(first)) throw new Error("Unexpected LaTeX delimiter");
		this.position++;
		return first;
	}
}

function unwrapMath(text: string): string {
	const delimiters = [
		["$$", "$$"],
		["$", "$"],
		["\\(", "\\)"],
		["\\[", "\\]"],
	];
	for (const [open, close] of delimiters) {
		if (!text.startsWith(open)) continue;
		if (text.length < open.length + close.length || !text.endsWith(close))
			throw new Error("Unclosed LaTeX delimiter");
		return text.slice(open.length, -close.length);
	}
	return text;
}

export function fromLatex(text: string): string {
	if (text.length > 32768 || !/[\\$]|\^\s*\{|\{,\}/.test(text)) return text;
	try {
		const source = unwrapMath(text.trim());
		const expression = parse(new LatexReader(source).read());
		return render(expression, "source");
	} catch {
		return text;
	}
}

export function toLatex(text: string): string | null {
	try {
		return render(parse(fromLatex(text)), "latex");
	} catch {
		return null;
	}
}

export function toPlain(text: string): string {
	try {
		return render(parse(fromLatex(text)), "text");
	} catch {
		return text;
	}
}
