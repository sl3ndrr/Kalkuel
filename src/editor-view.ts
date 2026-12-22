import {
	callSeparators,
	caretPositions,
	expressionLayout,
	type Layout,
	normalizeDecimalInput,
} from "./editor-model.ts";
import {
	digitGroupPositions,
	thousandsSeparator,
	type ThousandsStyle,
} from "./number-display.ts";
import { escapeMath, isGroupedNumber, numberToken } from "./parser.ts";
import "./editor.css";

const operatorDisplay: Record<string, string> = {
	"*": "·",
	"-": "−",
	"–": "−",
};
const wholeNumber = new RegExp(`^(?:${numberToken.source})$`);

function mathMarkup(
	text: string,
	start: number,
	end: number,
	focused: boolean,
	caret: number,
	thousands: ThousandsStyle,
) {
	const displayed = normalizeDecimalInput(text);
	const layout = expressionLayout(text);
	const positions = new Set(caretPositions(text, layout));
	const drawn = new Set<number>();
	function cursor(position: number): string {
		if (drawn.has(position) || !positions.has(position)) return "";
		drawn.add(position);
		const active = focused && position === caret;
		// Keep markers within the glyph height so radicals don't stretch to fit them.
		return `<mspace data-position="${position}"${active ? ' class="editor-caret"' : ""} width="0" height=".66em" depth=".04em"></mspace>`;
	}
	const invisible = (from: number, to: number) =>
		Array.from({ length: to - from + 1 }, (_, index) =>
			cursor(from + index),
		).join("");
	const row = (content: string) => `<mrow>${content}</mrow>`;
	const selected = (from: number, to: number) =>
		focused && from >= start && to <= end && from < to;
	function separator(highlighted: boolean) {
		const selection = highlighted ? ' class="editor-selection"' : "";
		return thousandsSeparator(thousands) === "."
			? `<mn${selection}>.</mn>`
			: `<mspace${selection} width=".2em"></mspace>`;
	}
	function raw(from: number, to: number) {
		let markup = "";
		const token = displayed.slice(from, to);
		const grouped = isGroupedNumber(token);
		const groups =
			!grouped && wholeNumber.test(token)
				? digitGroupPositions(token)
				: undefined;
		for (let index = from; index < to; index++) {
			const character = displayed[index];
			if (groups?.has(index - from))
				markup += separator(selected(index - 1, index + 1));
			if (grouped && /[.\u00a0\u202f]/.test(character)) {
				markup += cursor(index) + separator(selected(index, index + 1));
				continue;
			}
			const tag = /\d|[.,]/.test(character)
				? "mn"
				: /[+−–*×·÷/^()[\]!%;=°-]/.test(character)
					? "mo"
					: "mtext";
			const value = /\s/.test(character)
				? "&#xA0;"
				: escapeMath(operatorDisplay[character] ?? character);
			markup +=
				cursor(index) +
				`<${tag}${selected(index, index + 1) ? ' class="editor-selection"' : ""}>${value}</${tag}>`;
		}
		return markup + cursor(to);
	}
	function sequence(from: number, to: number, children: Layout[]) {
		let position = from;
		let markup = "";
		for (const child of children) {
			markup += raw(position, child.from) + visit(child);
			position = child.to;
		}
		return markup + raw(position, to);
	}
	function operand(node: Layout) {
		const content = visit(node);
		return row(
			content +
				(node.from === node.to
					? '<mspace class="editor-slot" width=".65em" height=".75em" depth=".15em"></mspace>'
					: ""),
		);
	}
	function visit(node: Layout): string {
		switch (node.kind) {
			case "text":
				return raw(node.from, node.to);
			case "row":
				return sequence(node.from, node.to, node.children);
			case "group":
				return row(sequence(node.from, node.to, [node.body]));
			case "fraction":
				return (
					cursor(node.from) +
					`<mfrac${selected(node.from, node.to) ? ' class="editor-selection"' : ""}>${operand(node.numerator)}${operand(node.denominator)}</mfrac>` +
					cursor(node.to)
				);
			case "power": {
				if (node.canonical) {
					return `<msup>${row(visit(node.base))}${operand(node.exponent)}</msup>${cursor(node.to)}`;
				}
				const exponent =
					invisible(node.base.to, node.exponent.from) +
					visit(node.exponent) +
					invisible(node.exponent.to, node.to);
				return `<msup>${row(visit(node.base))}${row(exponent)}</msup>`;
			}
			case "call": {
				const content = node.args.body;
				const separators = callSeparators(text, node);
				if (node.name === "sqrt" && separators.length === 0) {
					return (
						cursor(node.from) +
						`<msqrt>${operand(content)}</msqrt>` +
						cursor(node.to)
					);
				}
				if (node.name === "root" && separators.length === 1) {
					const separator = separators[0];
					const degree = sequence(
						content.from,
						separator.from,
						content.children.filter((child) => child.to <= separator.from),
					);
					const radicand = sequence(
						separator.to,
						content.to,
						content.children.filter((child) => child.from >= separator.to),
					);
					return (
						cursor(node.from) +
						`<mroot>${row(radicand)}${row(degree)}</mroot>` +
						cursor(node.to)
					);
				}
				if (node.name === "abs" && separators.length === 0) {
					return (
						cursor(node.from) +
						row(`<mo>|</mo>${operand(content)}<mo>|</mo>`) +
						cursor(node.to)
					);
				}
				return sequence(node.from, node.to, [node.args]);
			}
		}
	}
	return visit(layout);
}

export class EditorView {
	private previous = "";
	private pointer: { id: number; anchor: number } | undefined;
	private readonly field: HTMLInputElement;
	private readonly formula: HTMLElement;
	private readonly select: (
		start: number,
		end: number,
		direction: "forward" | "backward" | "none",
	) => void;
	constructor(
		field: HTMLInputElement,
		formula: HTMLElement,
		select: (
			start: number,
			end: number,
			direction: "forward" | "backward" | "none",
		) => void,
	) {
		this.field = field;
		this.formula = formula;
		this.select = select;
		// A row can move beside the keypad without changing the selection.
		const resize = new ResizeObserver(() => this.revealCaret());
		field.addEventListener("focus", () => resize.observe(formula));
		field.addEventListener("blur", () => resize.disconnect());
		formula.onpointerdown = (event) => {
			if (event.button !== 0) return;
			event.preventDefault();
			const position = this.positionAt(event.clientX, event.clientY);
			if (position === undefined) {
				this.select(0, 0, "none");
				return;
			}
			const anchor = event.shiftKey
				? (field.selectionStart ?? position)
				: position;
			this.pointer = { id: event.pointerId, anchor };
			formula.setPointerCapture(event.pointerId);
			this.updatePointer(position);
		};
		formula.onpointermove = (event) => {
			if (this.pointer?.id !== event.pointerId) return;
			const position = this.positionAt(event.clientX, event.clientY);
			if (position !== undefined) this.updatePointer(position);
		};
		formula.onlostpointercapture = () => {
			this.pointer = undefined;
		};
	}

	render(linear: boolean, thousands: ThousandsStyle) {
		const { field, formula } = this;
		const start = field.selectionStart ?? 0;
		const end = field.selectionEnd ?? start;
		const focused = document.activeElement === field;
		const caret = field.selectionDirection === "backward" ? start : end;
		const key = JSON.stringify([
			field.value,
			start,
			end,
			focused,
			caret,
			linear,
			thousands,
		]);
		if (key === this.previous) return;
		this.previous = key;
		formula.hidden = linear;
		if (linear) return;
		formula.innerHTML = field.value
			? `<math display="block">${mathMarkup(field.value, start, end, focused, caret, thousands)}</math>`
			: `<math display="block">${mathMarkup("", 0, 0, focused, 0, thousands)}</math><span class="editor-placeholder">${escapeMath(field.placeholder)}</span>`;
		this.revealCaret();
	}

	private revealCaret() {
		const { formula } = this;
		const active = formula.querySelector(".editor-caret");
		if (active) {
			const scroller = formula.getBoundingClientRect();
			const box = active.getBoundingClientRect();
			if (box.left < scroller.left + 2)
				formula.scrollLeft -= scroller.left + 2 - box.left;
			else if (box.right > scroller.right - 2)
				formula.scrollLeft += box.right - scroller.right + 2;
		}
	}

	private updatePointer(position: number) {
		const anchor = this.pointer?.anchor ?? position;
		this.select(
			Math.min(anchor, position),
			Math.max(anchor, position),
			position < anchor ? "backward" : "forward",
		);
	}

	private positionAt(x: number, y: number) {
		let distance = Infinity;
		let position: number | undefined;
		for (const marker of this.formula.querySelectorAll<HTMLElement>(
			"[data-position]",
		)) {
			const box = marker.getBoundingClientRect();
			const dx = x - box.left;
			const dy = y - (box.top + box.bottom) / 2;
			const score = dx * dx + dy * dy * 2;
			if (score < distance) {
				distance = score;
				position = Number(marker.dataset.position);
			}
		}
		return position;
	}
}
