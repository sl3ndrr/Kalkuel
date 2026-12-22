export type Expression =
	| { kind: "number"; text: string }
	| { kind: "name"; name: string }
	| { kind: "reference"; index: number }
	| { kind: "group"; body: Expression }
	| { kind: "unary"; op: string; body: Expression }
	| { kind: "postfix"; op: string; body: Expression }
	| { kind: "binary"; op: string; left: Expression; right: Expression }
	| { kind: "call"; name: string; args: Expression[] }
	| { kind: "list"; items: Expression[] }
	| { kind: "assignment"; name: string; body: Expression };

export class CalculatorError extends Error {
	readonly incomplete: boolean;
	constructor(message: string, incomplete = false) {
		super(message);
		this.incomplete = incomplete;
	}
}

export const functions = new Set([
	"sqrt",
	"root",
	"abs",
	"sin",
	"cos",
	"tan",
	"asin",
	"acos",
	"atan",
	"exp",
	"round",
	"ln",
	"log",
	"mean",
	"stdev",
	"stdevp",
	"npr",
	"ncr",
]);

type Token = {
	kind: "number" | "name" | "reference" | "operator" | "end";
	text: string;
};

export const MAX_SOURCE_LENGTH = 4096;

// Periods and nonbreaking spaces between complete three-digit groups
// separate thousands. Other periods are accepted as decimal-key aliases.
export const numberToken =
	/(?:[1-9]\d{0,2}(?:[.\u00a0\u202f]\d{3})+(?![\d.]|[\u00a0\u202f]\d)(?:,\d*)?|\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+−–-]?\d+)?/;
const groupedNumber = /^[1-9]\d{0,2}(?:[.\u00a0\u202f]\d{3})+(?:,\d*)?(?:[eE][+−–-]?\d+)?$/;
export const isGroupedNumber = (text: string) => groupedNumber.test(text);
const numberAtStart = new RegExp(`^${numberToken.source}`);

function tokenize(source: string): Token[] {
	if (source.length > MAX_SOURCE_LENGTH)
		throw new CalculatorError("Der Ausdruck ist zu lang.");
	const tokens: Token[] = [];
	let position = 0;

	while (position < source.length) {
		const rest = source.slice(position);
		const character = source[position];
		if (/\s/.test(character)) {
			position++;
			continue;
		}

		const number = rest.match(numberAtStart);
		const name = rest.match(/^(?:[a-zA-Z_][a-zA-Z_0-9]*'*|π)/);
		const reference = rest.match(/^#\d+/);
		const operator =
			(
				{ "−": "-", "–": "-", "×": "*", "·": "*", "÷": "/" } as Record<
					string,
					string
				>
			)[character] ?? character;

		let token: Token;
		let consumed = 1;
		if (number) {
			token = {
				kind: "number",
				text: isGroupedNumber(number[0])
					? number[0].replace(/[.\u00a0\u202f]/g, "")
					: number[0],
			};
			consumed = number[0].length;
		} else if (name) {
			token = { kind: "name", text: name[0] };
			consumed = name[0].length;
		} else if (reference) {
			token = { kind: "reference", text: reference[0] };
			consumed = reference[0].length;
		} else if (rest.startsWith("**")) {
			token = { kind: "operator", text: "^" };
			consumed = 2;
		} else if ("+-*/^%!=°()[];√²³".includes(operator)) {
			token = { kind: "operator", text: operator };
		} else if (character === "#" && rest.length === 1) {
			throw new CalculatorError("Zeilennummer fehlt.", true);
		} else if (character === "," || character === ".") {
			throw new CalculatorError("Ziffer fehlt.", rest.length === 1);
		} else {
			throw new CalculatorError(`Ungültiges Zeichen: ${character}`);
		}
		if (token.kind === "number" && tokens.at(-1)?.kind === "number") {
			throw new CalculatorError("Ungültige Zahl.");
		}
		tokens.push(token);
		if (tokens.length > 1024)
			throw new CalculatorError("Der Ausdruck ist zu lang.");
		position += consumed;
	}

	tokens.push({ kind: "end", text: "" });
	return tokens;
}

export const precedence: Record<string, number> = {
	"+": 10,
	"-": 10,
	"*": 20,
	"/": 20,
	implicit: 20,
	npr: 25,
	ncr: 25,
	"^": 40,
};

class Parser {
	private position = 0;
	private readonly tokens: Token[];
	constructor(tokens: Token[]) {
		this.tokens = tokens;
	}

	private current(): Token {
		return this.tokens[this.position];
	}

	private consume(): Token {
		return this.tokens[this.position++];
	}

	private is(text: string): boolean {
		return this.current().text === text;
	}

	private atEnd(): boolean {
		return this.current().kind === "end";
	}

	parse(): Expression {
		let expression: Expression;
		if (this.current().kind === "name" && this.tokens[1].text === "=") {
			const name = this.consume().text;
			this.consume();
			expression = { kind: "assignment", name, body: this.expression(0, 0) };
		} else {
			expression = this.expression(0, 0);
		}

		if (!this.atEnd()) {
			throw new CalculatorError(`Unerwartetes Zeichen: ${this.current().text}`);
		}
		return expression;
	}

	private expression(minimum: number, depth: number): Expression {
		if (depth > 100)
			throw new CalculatorError("Der Ausdruck ist zu tief verschachtelt.");
		let left = this.prefix(depth);
		while (!this.atEnd()) {
			const token = this.current();
			if (
				token.kind === "operator" &&
				["!", "%", "°", "²", "³"].includes(token.text)
			) {
				if (50 < minimum) break;
				this.consume();
				if (token.text === "²" || token.text === "³") {
					left = {
						kind: "binary",
						op: "^",
						left,
						right: { kind: "number", text: token.text === "²" ? "2" : "3" },
					};
				} else {
					left = { kind: "postfix", op: token.text, body: left };
				}
				continue;
			}

			const operator = token.text.toLowerCase();
			let op =
				Object.hasOwn(precedence, operator) && operator !== "implicit"
					? operator
					: "";
			if (!op) {
				const startsOperand =
					token.kind === "name" ||
					token.kind === "reference" ||
					token.kind === "number" ||
					["(", "[", "√"].includes(token.text);
				if (
					!startsOperand ||
					(token.kind === "number" && left.kind === "number")
				)
					break;
				op = "implicit";
			}

			const priority = precedence[op];
			if (priority < minimum) break;
			if (op !== "implicit") this.consume();
			const right = this.expression(priority + (op === "^" ? 0 : 1), depth + 1);
			left = { kind: "binary", op, left, right };
		}
		return left;
	}

	private prefix(depth: number): Expression {
		const token = this.current();
		if (token.kind === "end")
			throw new CalculatorError("Ausdruck unvollständig.", true);
		if (depth > 0 && (token.text === ")" || token.text === "]")) {
			throw new CalculatorError("Ausdruck unvollständig.", true);
		}
		this.consume();
		if (token.kind === "number") return { kind: "number", text: token.text };
		if (token.kind === "reference")
			return { kind: "reference", index: Number(token.text.slice(1)) };
		if (token.kind === "name") {
			const name = token.text.toLowerCase();
			if (functions.has(name) && this.is("(")) {
				this.consume();
				return { kind: "call", name, args: this.arguments(")", depth) };
			}
			if (functions.has(name) && this.atEnd())
				throw new CalculatorError("Funktionsargument fehlt.", true);
			return { kind: "name", name: token.text };
		}

		if (token.text === "+" || token.text === "-") {
			return {
				kind: "unary",
				op: token.text,
				body: this.expression(30, depth + 1),
			};
		}
		if (token.text === "√") {
			const body = this.expression(41, depth + 1);
			return { kind: "call", name: "sqrt", args: [body] };
		}
		if (token.text === "(") {
			const body = this.expression(0, depth + 1);
			this.close(")");
			return { kind: "group", body };
		}
		if (token.text === "[")
			return { kind: "list", items: this.arguments("]", depth) };
		throw new CalculatorError(`Unerwartetes Zeichen: ${token.text}`);
	}

	private close(delimiter: string): void {
		if (this.is(delimiter)) this.consume();
		else if (!this.atEnd())
			throw new CalculatorError(`Fehlende Klammer: ${delimiter}`);
	}

	private arguments(delimiter: string, depth: number): Expression[] {
		if (this.is(delimiter)) {
			this.consume();
			return [];
		}
		const args = [this.expression(0, depth + 1)];
		while (this.is(";")) {
			this.consume();
			args.push(this.expression(0, depth + 1));
		}
		this.close(delimiter);
		return args;
	}
}

export function parse(source: string): Expression {
	return new Parser(tokenize(source)).parse();
}

export function isLiteral(expression: Expression): boolean {
	return (
		expression.kind === "number" ||
		(expression.kind === "unary" && expression.body.kind === "number")
	);
}

export function escapeMath(text: string): string {
	return text.replace(
		/[&<>"']/g,
		(character) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[character] ?? character,
	);
}

const operatorText: Record<string, string> = {
	"-": "−",
	"*": "·",
	implicit: "&#x2062;",
	npr: "nPr",
	ncr: "nCr",
};
const functionText: Record<string, string> = { npr: "nPr", ncr: "nCr" };

export function mathMarkup(expression: Expression, previous?: string): string {
	const number = (value: string) =>
		`<mn>${escapeMath(value.replace(".", ",").replaceAll("-", "−"))}</mn>`;
	const operator = (value: string) =>
		`<mo>${operatorText[value] ?? escapeMath(value)}</mo>`;
	const identifier = (value: string) => `<mi>${escapeMath(value)}</mi>`;
	const row = (content: string) => `<mrow>${content}</mrow>`;
	const enclosed = (contents: string, open = "(", close = ")") =>
		operator(open) + contents + operator(close);
	const render = (node: Expression): string => {
		switch (node.kind) {
			case "number":
				return number(node.text);
			case "name":
				if (node.name.toLowerCase() === "ans" && previous !== undefined) {
					if (previous === "undefiniert") return "<mtext>undefiniert</mtext>";
					if (previous.startsWith("[") || previous.includes("i")) {
						return enclosed(`<mtext>${escapeMath(previous)}</mtext>`);
					}
					return previous.startsWith("−")
						? enclosed(number(previous))
						: number(previous);
				}
				return identifier(node.name.toLowerCase() === "pi" ? "π" : node.name);
			case "reference":
				return `<mtext>${escapeMath(`#${node.index}`)}</mtext>`;
			case "group":
				return enclosed(render(node.body));
			case "unary":
				return operator(node.op) + render(node.body);
			case "postfix":
				return render(node.body) + operator(node.op);
			case "binary": {
				const left = render(node.left);
				const right = render(node.right);
				if (node.op === "/") return `<mfrac>${row(left)}${row(right)}</mfrac>`;
				if (node.op === "^") return `<msup>${row(left)}${row(right)}</msup>`;
				return left + operator(node.op) + right;
			}
			case "list":
				return enclosed(node.items.map(render).join(operator(";")), "[", "]");
			case "assignment":
				return identifier(node.name) + operator("=") + render(node.body);
			case "call": {
				const args = node.args.map(render);
				if (node.name === "sqrt" && args.length === 1)
					return `<msqrt>${args[0]}</msqrt>`;
				if (node.name === "root" && args.length === 2)
					return `<mroot>${row(args[1])}${row(args[0])}</mroot>`;
				if (node.name === "abs" && args.length === 1)
					return enclosed(args[0], "|", "|");
				return (
					identifier(functionText[node.name] ?? node.name) +
					enclosed(args.join(operator(";")))
				);
			}
		}
	};
	return render(expression);
}
