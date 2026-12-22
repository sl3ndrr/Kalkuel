import {
	ArrowBigUp,
	ArrowLeft,
	ArrowRight,
	CornerDownLeft,
	Delete,
	createElement,
} from "lucide";

type Key = [code: string, label?: string, style?: string, name?: string];
const enter: Key = ["enter", "", "enter wide", "Neue Zeile"];
const back: Key = ["back", "", "edit", "Rücktaste"];
const power: Key = ["^", "x<sup>y</sup>", "", "Potenz"];
const sqrt: Key = [
	"sqrt",
	"<math><msqrt><mi>x</mi></msqrt></math>",
	"",
	"Quadratwurzel",
];
const root: Key = [
	"root",
	"<math><mroot><mi>x</mi><mi>n</mi></mroot></math>",
	"",
	"n-te Wurzel",
];
const abs: Key = ["abs", "|x|", "", "Betrag"];
const pi: Key = ["π", "π", "", "Pi"];
const names: Record<string, string> = {
	sin: "Sinus",
	cos: "Kosinus",
	tan: "Tangens",
	asin: "Arkussinus",
	acos: "Arkuskosinus",
	atan: "Arkustangens",
	mean: "Mittelwert",
	stdev: "Standardabweichung der Stichprobe",
	stdevp: "Standardabweichung der Grundgesamtheit",
	nPr: "Permutationen",
	nCr: "Kombinationen",
	"!": "Fakultät",
	ln: "Natürlicher Logarithmus",
	log: "Zehnerlogarithmus",
	round: "Runden",
	";": "Argumente trennen",
	",": "Dezimalkomma",
	ans: "Vorheriges Ergebnis",
	"%": "Prozent",
};
export type Layer = "basic" | "letters" | "functions";
const numbers = (s: string): Key[] => Array.from(s, (n) => [n, n, "digit"]);
const math: Key[][] = [
	[["sin"], ["cos"], ["tan"], power, sqrt, root],
	[
		["asin", "sin<sup>−1</sup>"],
		["acos", "cos<sup>−1</sup>"],
		["atan", "tan<sup>−1</sup>"],
		["exp", "e<sup>x</sup>"],
		["abs"],
		["round"],
	],
	[["mean"], ["stdev"], ["stdevp"], ["ln"], ["log"], back],
	[["nPr"], ["nCr"], ["!"], ["e"], pi, ["enter", "", "enter", "Neue Zeile"]],
];
export function keyboard(
	container: HTMLElement,
	layer: Layer,
	upper: boolean,
	complex: boolean,
) {
	const basic: Key[][] = [
		[
			["^2", "x<sup>2</sup>", "", "Quadrieren"],
			power,
			abs,
			...numbers("789"),
			["÷", "÷", "op", "Geteilt durch"],
			[complex ? "i" : "%"],
			[
				"frac",
				'<span class="frac"><span>a</span><span>b</span></span>',
				"",
				"Bruch",
			],
		],
		[
			sqrt,
			root,
			pi,
			...numbers("456"),
			["×", "×", "op", "Mal"],
			["left", "", "edit", "Cursor nach links"],
			["right", "", "edit", "Cursor nach rechts"],
		],
		[
			["sin"],
			["cos"],
			["tan"],
			...numbers("123"),
			["−", "−", "op", "Minus"],
			["back", "", "edit wide", "Rücktaste"],
		],
		[
			["("],
			[")"],
			[";"],
			...numbers("0,"),
			["ans", "ans", "digit ans"],
			["+", "+", "op", "Plus"],
			enter,
		],
	];
	const letters = (s: string): Key[] =>
		Array.from(upper ? s.toUpperCase() : s, (c) => [c]);
	const abc: Key[][] = [
		letters("qwertyuiop"),
		letters("asdfghjkl"),
		[["=", "=", "op"], ...letters("zxcvbnm"), [";"], back],
		[["shift", "", "edit", "Umschalttaste"], ...letters("()[]!'°"), enter],
	];
	const icons: Record<string, typeof Delete> = {
		back: Delete,
		left: ArrowLeft,
		right: ArrowRight,
		enter: CornerDownLeft,
		shift: ArrowBigUp,
	};
	container.className = layer;
	container.replaceChildren();
	const rows = layer === "basic" ? basic : layer === "letters" ? abc : math;
	for (const keys of rows) {
		const row = document.createElement("div");
		for (const [code, label = code, style = "", name = names[code]] of keys) {
			const key = document.createElement("button");
			key.dataset.code = code;
			key.className = style;
			if (icons[code])
				key.append(createElement(icons[code], { "aria-hidden": "true" }));
			else key.innerHTML = label;
			if (name) {
				key.setAttribute("aria-label", name);
				key.title = name;
			}
			if (code === "shift") key.setAttribute("aria-pressed", String(upper));
			row.append(key);
		}
		container.append(row);
	}
}

// Find where a missing opening parenthesis belongs. A completed inner
// expression contributes no open delimiter. Inside a list, only the current
// element is wrapped, and an assignment keeps its name outside the group.
function missingOpeningStart(text: string, caret: number): number | undefined {
	const open: { delimiter: "(" | "["; from: number }[] = [];
	let from = 0;
	for (let index = 0; index < caret; index++) {
		const character = text[index];
		const block = open.at(-1);
		if (character === "(" || character === "[")
			open.push({ delimiter: character, from: index + 1 });
		else if (
			(character === ")" && block?.delimiter === "(") ||
			(character === "]" && block?.delimiter === "[")
		)
			open.pop();
		else if (character === ";" && block?.delimiter === "[")
			block.from = index + 1;
		else if (character === "=" && !block) from = index + 1;
	}
	const block = open.at(-1);
	return block?.delimiter === "(" ? undefined : (block?.from ?? from);
}

export function insert(code: string, text: string, start: number, end: number) {
	const selected = text.slice(start, end);
	if (code === ")" && !selected) {
		const from = missingOpeningStart(text, start);
		if (from !== undefined) {
			const rest = text.slice(text[start] === ")" ? start + 1 : start);
			return {
				text: `${text.slice(0, from)}(${text.slice(from, start)})${rest}`,
				caret: start + 2,
			};
		}
	}
	let next = code,
		offset = 0;
	if (
		/^(sqrt|root|abs|sin|cos|tan|asin|acos|atan|mean|stdevp?|nPr|nCr|exp|round|ln|log)$/.test(
			code,
		)
	) {
		next = `${code}(${selected})`;
		offset = selected ? 0 : 1;
	} else if (code === "(" || code === "[") {
		next = code + selected + (code === "(" ? ")" : "]");
		offset = selected ? 0 : 1;
	} else if (
		(code === ")" || code === "]") &&
		!selected &&
		text[start] === code
	) {
		return { text, caret: start + 1 };
	} else if (code === "frac") {
		if (selected) next = `(${selected})/()`;
		else if (start && /[0-9πa-z)\]]$/i.test(text.slice(0, start))) next = "/()";
		else next = "()/()";
		offset = next === "()/()" ? 4 : 1;
	} else if ((code === "^2" || code === "^" || code === "%") && selected) {
		next = `(${selected})${code}`;
	} else if (code === "back") {
		if (!selected) {
			if (
				start &&
				(text[start - 1] + text[end] === "()" ||
					text[start - 1] + text[end] === "[]")
			)
				end++;
			start = Math.max(0, start - 1);
		}
		next = "";
	}
	return {
		text: text.slice(0, start) + next + text.slice(end),
		caret: start + next.length - offset,
	};
}
