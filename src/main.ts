import {
	Maximize2,
	Minimize2,
	ChevronsLeft,
	ChevronsRight,
	Settings,
	Moon,
	Keyboard,
	Undo2,
	Redo2,
	Trash2,
	Grid2x2,
	X,
	TriangleAlert,
	createElement,
	type IconNode,
} from "lucide";
import { evaluate, type Angle, type Result } from "./engine.ts";
import { Sheet } from "./sheet.ts";
import { insert, keyboard, type Layer } from "./keypad.ts";
import { move, resizeLayout, ripple, shake } from "./motion.ts";
import { setupKeypadResize } from "./keypad-resize.ts";
import { setupPreferences } from "./preferences.ts";
import { setupRowMenu } from "./row-menu.ts";
import {
	caretPositions,
	closestPosition,
	editExpression,
	moveBlockCaret,
	moveCaret,
	normalizeDecimalInput,
	normalizeExpression,
} from "./editor-model.ts";
import { EditorView } from "./editor-view.ts";
import { formatGroupedNumbers, type ThousandsStyle } from "./number-display.ts";
import { MAX_SOURCE_LENGTH } from "./parser.ts";

import { get } from "./dom.ts";

const all = (s: string) => document.querySelectorAll<HTMLButtonElement>(s);
const root = document.documentElement;
const rows = get("#rows");
const keys = get("#keys");
const icon = (node: IconNode) => createElement(node, { "aria-hidden": "true" });
// Keep the moving background separate from the button labels.
function selectButton(button: HTMLButtonElement, pressed: boolean) {
	button.ariaPressed = String(pressed);
	if (!pressed) return;
	const group = button.parentElement;
	if (!group) return;
	const mark =
		group.querySelector<HTMLElement>(".indicator") ??
		document.createElement("span");
	if (mark.parentElement === button) return;
	const previous = mark.parentElement;
	mark.className = "indicator";
	button.prepend(mark);
	if (previous && button.offsetWidth) {
		const shift = previous.offsetLeft - button.offsetLeft;
		const ratio = previous.offsetWidth / button.offsetWidth;
		move(mark, `translateX(${shift}px) scaleX(${ratio})`, 360, 0, false);
	}
}
const icons: Record<string, IconNode> = {
	moon: Moon,
	settings: Settings,
	keyboard: Keyboard,
	undo: Undo2,
	redo: Redo2,
	trash: Trash2,
	grid: Grid2x2,
};
for (const button of all("[data-icon]")) {
	button.append(icon(icons[button.dataset.icon ?? ""]));
	if (button.ariaLabel) button.title = button.ariaLabel;
}
function load(key: string) {
	try {
		return localStorage.getItem(`kalkuel.${key}`);
	} catch {
		return null;
	}
}
function save(key: string, value: string) {
	try {
		localStorage.setItem(`kalkuel.${key}`, value);
	} catch {
		get("#storage-error").hidden = false;
	}
}
function initial() {
	try {
		const data = JSON.parse(load("lines") ?? "null");
		if (Array.isArray(data) && data.every((t) => typeof t === "string"))
			return load("number-format") === "grouped"
				? data
				: data.map((text: string) => normalizeDecimalInput(text, true));
	} catch {}
	return ["(12 + 8) * 3", "sqrt(3^2 + 4^2)", "sin(30)", ""];
}
const sheet = new Sheet(initial());
sheet.focus(sheet.lines.length - 1);
let angle: Angle = load("angle") === "rad" ? "rad" : "deg";
let complex = load("complex") === "true";
let linear = load("linear") === "true";
let thousands: ThousandsStyle =
	load("thousands-separator") === "dot" ? "dot" : "space";
let layer: Layer = "basic";
let upper = false;
const current = () => get<HTMLInputElement>(".active input", rows);
const inputs = new Map<number, HTMLElement>();
const editors = new WeakMap<HTMLInputElement, EditorView>();
let results: Result[] = [];

function structured(field: HTMLInputElement) {
	return (
		!linear &&
		field.dataset.edit !== "true" &&
		field.value.length <= MAX_SOURCE_LENGTH
	);
}

function prepareField(
	field: HTMLInputElement,
	index: number,
	start = field.selectionStart ?? field.value.length,
	end = field.selectionEnd ?? start,
) {
	if (!structured(field) || field.dataset.composing === "true") return false;
	const line = sheet.lines[index];
	if (!line || line.text !== field.value) return false;
	const next = normalizeExpression(line.text, start, end);
	if (next.text === line.text) return false;
	// This is an equivalent linear encoding of existing structures. Record
	// history only for changes to the expression, not for entering the editor.
	line.text = next.text;
	line.cursor = next.end;
	field.value = next.text;
	field.setSelectionRange(next.start, next.end);
	return true;
}

function showSelection(field: HTMLInputElement) {
	const expr = field.closest(".expr");
	if (!expr) return;
	expr.classList.toggle("structured", structured(field));
	editors.get(field)?.render(!structured(field), thousands);
	if (
		document.activeElement === field &&
		sheet.lines[sheet.active].text === field.value
	) {
		sheet.rememberCursor(
			(field.selectionDirection === "backward"
				? field.selectionStart
				: field.selectionEnd) ?? field.value.length,
		);
	}
}

function editSource(field: HTMLInputElement) {
	field.dataset.edit = "true";
	field.focus({ preventScroll: true });
	showSelection(field);
}

function createRow(id: number) {
	const row = document.createElement("div");
	row.className = "row";
	row.innerHTML =
		'<span class="index"></span><div class="expr"><input autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="none" placeholder="Ausdruck eingeben"><div class="formula" aria-hidden="true"></div></div><div class="answer" aria-live="polite"><button class="value"></button><button class="toggle"><span class="frac"><span>1</span><span>2</span></span></button></div><button class="remove"></button><span class="error"></span>';
	const field = get<HTMLInputElement>("input", row);
	const idx = () => sheet.lines.findIndex((line) => line.id === id);
	editors.set(
		field,
		new EditorView(field, get(".formula", row), (start, end, direction) => {
			const changed = prepareField(field, idx(), start, end);
			if (changed) {
				start = field.selectionStart ?? start;
				end = field.selectionEnd ?? end;
			}
			field.focus({ preventScroll: true });
			const positions = caretPositions(field.value);
			field.setSelectionRange(
				closestPosition(positions, start),
				closestPosition(positions, end),
				direction,
			);
			if (changed) render();
			showSelection(field);
		}),
	);
	field.onselectionchange = () => showSelection(field);
	get(".expr", row).ondblclick = () => editSource(field);
	get(".remove", row).append(icon(X));
	get(".remove", row).onclick = () => {
		sheet.remove(idx());
		refresh();
	};
	get(".toggle", row).onclick = () => {
		sheet.toggle(idx());
		render();
		if (idx() === sheet.active) reveal();
		move(get(".value", row), "translateY(7px) scale(.93)");
	};
	get(".value", row).onclick = () => {
		const index = idx();
		if (index >= sheet.active) {
			sheet.focus(index);
			sheet.enter();
			refresh();
		}
		apply(`#${index + 1}`);
	};
	row.onclick = (e) => {
		if (!(e.target as Element).closest("button,.expr")) {
			field.focus({ preventScroll: true });
			field.setSelectionRange(field.value.length, field.value.length);
			showSelection(field);
		}
	};
	field.onfocus = () => {
		const changed = prepareField(field, idx());
		if (idx() !== sheet.active) {
			sheet.focus(idx());
			render();
			reveal();
		} else if (changed) render();
		else {
			showError(row, results[idx()], true);
		}
		showSelection(field);
	};
	field.onblur = () => {
		const wasEditing = field.dataset.edit === "true";
		delete field.dataset.edit;
		const line = sheet.lines[idx()];
		const canonical = normalizeDecimalInput(field.value);
		const changed =
			line && line.text === field.value && canonical !== field.value;
		if (changed) line.text = canonical;
		if (changed || (wasEditing && !linear)) render();
		else showSelection(field);
		requestAnimationFrame(() => {
			if (document.activeElement !== field && row.classList.contains("active"))
				showError(row, results[idx()], false);
		});
	};
	field.addEventListener("compositionstart", () => {
		field.dataset.composing = "true";
	});
	field.addEventListener("compositionend", () => {
		delete field.dataset.composing;
		field.dispatchEvent(new Event("input"));
	});
	field.addEventListener("beforeinput", (event) => {
		if (
			structured(field) &&
			event.cancelable &&
			!event.isComposing &&
			event.inputType === "insertText" &&
			event.data === "^"
		) {
			event.preventDefault();
			apply("^");
		}
	});
	field.oninput = () => {
		sheet.focus(idx());
		const start = field.selectionStart ?? field.value.length;
		const end = field.selectionEnd ?? start;
		const next =
			structured(field) && field.dataset.composing !== "true"
				? normalizeExpression(field.value, start, end)
				: { text: field.value, start, end };
		sheet.edit(next.text);
		sheet.rememberCursor(next.end);
		if (field.value !== next.text) {
			field.value = next.text;
			field.setSelectionRange(next.start, next.end);
		}
		render();
		reveal();
	};
	return row;
}
function showError(
	row: HTMLElement,
	result: Result | undefined,
	editing: boolean,
) {
	const error = get(".error", row);
	const message =
		result?.error && !(result.incomplete && editing) ? result.error : "";
	const field = get("input", row);
	if (message !== error.textContent) {
		error.textContent = message;
		if (message) {
			error.prepend(icon(TriangleAlert));
			shake(error);
		}
	}
	field.setAttribute("aria-invalid", String(!!message));
}
function render() {
	results = evaluate(
		sheet.lines.map((line) => line.text),
		angle,
		complex,
	);
	const ids = new Set(sheet.lines.map((line) => line.id));
	for (const [id, el] of inputs)
		if (!ids.has(id)) {
			el.remove();
			inputs.delete(id);
		}
	sheet.lines.forEach(({ text, id, fraction, cursor }, i) => {
		const active = i === sheet.active;
		const result = results[i];
		let row = inputs.get(id);
		if (!row) {
			row = createRow(id);
			inputs.set(id, row);
			rows.insertBefore(row, rows.children[i] ?? null);
			move(row, "translateY(-9px) scale(.99)");
		}
		row.classList.toggle("active", active);
		const field = get<HTMLInputElement>("input", row);
		if (field.value !== text) {
			field.value = text;
			const caret = Math.min(cursor ?? text.length, text.length);
			field.setSelectionRange(caret, caret);
		}
		field.ariaLabel = `Zeile ${i + 1}`;
		field.setAttribute("aria-describedby", `error${id}`);
		get(".error", row).id = `error${id}`;
		get(".index", row).textContent = String(i + 1);
		const remove = get<HTMLButtonElement>(".remove", row);
		remove.ariaLabel = remove.title = `Zeile ${i + 1} löschen`;
		remove.disabled = sheet.lines.length === 1 && !text;
		showSelection(field);
		const answer = get(".answer", row);
		answer.hidden = !result.value || result.literal === true;
		const value = get(".value", row);
		const asFraction = fraction && result.fraction;
		const displayedFraction = asFraction
			? asFraction.map((part) => formatGroupedNumbers(part, thousands))
			: undefined;
		const displayedValue = formatGroupedNumbers(result.value ?? "", thousands);
		if (displayedFraction && !linear) {
			value.innerHTML = `<math><mfrac><mn>${displayedFraction[0]}</mn><mn>${displayedFraction[1]}</mn></mfrac></math>`;
		} else
			value.textContent = displayedFraction
				? displayedFraction.join("/")
				: displayedValue;
		value.title = `${i < sheet.active ? "Verweis einfügen" : "In neuer Zeile verwenden"} (#${i + 1})`;
		value.ariaLabel = `Ergebnis ${displayedFraction ? displayedFraction.join(" durch ") : displayedValue} – ${value.title}`;
		const toggle = get(".toggle", row);
		toggle.hidden = !result.fraction;
		toggle.title = toggle.ariaLabel = asFraction
			? "Als Dezimalzahl anzeigen"
			: "Als Bruch anzeigen";
		toggle.setAttribute("aria-pressed", String(!!asFraction));
		showError(row, result, active && document.activeElement === field);
	});
	get<HTMLButtonElement>("#undo").disabled = !sheet.canUndo;
	get<HTMLButtonElement>("#redo").disabled = !sheet.canRedo;
	get<HTMLButtonElement>("#clear").disabled =
		sheet.lines.length === 1 && !sheet.lines[0].text;
	for (const button of all("[data-angle]")) {
		button.disabled = complex;
		selectButton(button, (complex ? "rad" : angle) === button.dataset.angle);
	}
	save("lines", JSON.stringify(sheet.lines.map((line) => line.text)));
	save("number-format", "grouped");
}
function reveal() {
	const row = get(".active", rows);
	const y = row.offsetTop;
	const pad = 8;
	if (y - pad < rows.scrollTop) rows.scrollTop = y - pad;
	else if (y + row.offsetHeight + pad > rows.scrollTop + rows.clientHeight)
		rows.scrollTop = y + row.offsetHeight + pad - rows.clientHeight;
}
function focus(caret?: number) {
	const input = current();
	if (caret !== undefined && prepareField(input, sheet.active, caret)) {
		caret = input.selectionStart ?? caret;
		render();
	}
	input.focus({ preventScroll: true });
	if (caret !== undefined) {
		if (structured(input))
			caret = closestPosition(caretPositions(input.value), caret);
		input.setSelectionRange(caret, caret);
	}
	showSelection(input);
	reveal();
}
function refresh(caret?: number) {
	render();
	focus(caret ?? sheet.lines[sheet.active].cursor ?? current().value.length);
}
function useAns(code: string, input: HTMLInputElement) {
	return (
		!input.value &&
		results[sheet.active]?.ans !== undefined &&
		["+", "*", "×", "·", "/", "÷", "frac", "^", "^2"].includes(code)
	);
}
function apply(code: string) {
	const input = current();
	const start = input.selectionStart ?? 0,
		end = input.selectionEnd ?? 0;
	if (code === "left" || code === "right") {
		focus(
			structured(input)
				? moveCaret(input.value, start, end, code)
				: code === "left"
					? Math.max(0, start !== end ? start : start - 1)
					: end !== start
						? end
						: end + 1,
		);
	} else if (code === "enter") {
		sheet.enter();
		refresh();
	} else if (code === "back" && !input.value && sheet.lines.length > 1) {
		const i = sheet.active;
		sheet.remove(i);
		sheet.focus(Math.max(i - 1, 0));
		refresh();
	} else {
		const previous = useAns(code, input);
		const text = previous ? "ans" : input.value;
		const from = previous ? text.length : start;
		const to = previous ? text.length : end;
		const next = structured(input)
			? editExpression(code, text, from, to)
			: insert(code, text, from, to);
		sheet.rememberCursor(start);
		sheet.edit(next.text);
		sheet.rememberCursor(next.caret);
		refresh(next.caret);
	}
}
function drawKeys(animate = true) {
	keyboard(keys, layer, upper, complex);
	if (animate)
		Array.from(keys.children).forEach((el, i) => {
			move(el, "translateY(12px)", 330, i * 24);
		});
	for (const b of all("[data-layer]"))
		selectButton(b, b.dataset.layer === layer);
}
keys.onclick = (event) => {
	const code = (event.target as Element).closest("button")?.dataset.code;
	if (code === "shift") {
		upper = !upper;
		drawKeys(false);
		get("[data-code=shift]").focus();
	} else if (code) apply(code);
};
for (const b of all("[data-layer]"))
	b.onclick = () => {
		if (layer === b.dataset.layer) return;
		layer = b.dataset.layer as Layer;
		drawKeys();
	};
for (const b of all("[data-angle]"))
	b.onclick = () => {
		angle = b.dataset.angle as Angle;
		save("angle", angle);
		render();
		for (const answer of all(".answer:not([hidden]) .value"))
			move(answer, "translateY(4px)");
	};
get("#undo").onclick = () => {
	sheet.undo();
	refresh();
};
get("#redo").onclick = () => {
	sheet.redo();
	refresh();
};
const { openDialog, closeDialog } = setupPreferences({
	load,
	save,
	focus,
	selectButton,
});
const confirmDialog = get<HTMLDialogElement>("#confirm");
get("#clear").onclick = () => openDialog(confirmDialog);
get("#cancel").onclick = () => closeDialog(confirmDialog);
get("#erase").onclick = () => {
	closeDialog(confirmDialog, () => {
		sheet.clear();
		refresh();
	});
};
document.addEventListener("keydown", (e) => {
	if (
		document.querySelector("dialog[open]") ||
		e.isComposing ||
		e.defaultPrevented
	)
		return;
	const ctrl = e.ctrlKey || e.metaKey;
	const key = e.key.toLowerCase();
	// On German keyboard layouts the physical circumflex key is a dead key.
	const typedKey =
		e.key === "Dead" && e.code === "Backquote" && !e.shiftKey ? "^" : e.key;
	if (ctrl && (key === "z" || key === "y")) {
		e.preventDefault();
		if (key === "y" || e.shiftKey) sheet.redo();
		else sheet.undo();
		refresh();
		return;
	}
	const input = current();
	if (e.key === "F2") {
		e.preventDefault();
		if (input.dataset.edit === "true") {
			delete input.dataset.edit;
			render();
			focus(sheet.lines[sheet.active].cursor);
		} else editSource(input);
		return;
	}
	if (e.key === "Escape" && document.activeElement === input) {
		delete input.dataset.edit;
		render();
		focus(input.value.length);
		return;
	}
	if (document.activeElement !== input) {
		if (ctrl || e.altKey || typedKey.length !== 1 || typedKey === " ") return;
		focus();
	}
	if (e.key === "Enter") {
		e.preventDefault();
		sheet.enter(ctrl ? input.value : "");
		refresh();
	} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
		e.preventDefault();
		const start = input.selectionStart ?? 0;
		const end = input.selectionEnd ?? start;
		const caret = structured(input)
			? moveCaret(
					input.value,
					start,
					end,
					e.key === "ArrowDown" ? "down" : "up",
				)
			: undefined;
		if (caret !== undefined) focus(caret);
		else {
			sheet.focus(sheet.active + (e.key === "ArrowDown" ? 1 : -1));
			refresh();
		}
	} else if (ctrl && e.key === "Delete") {
		e.preventDefault();
		sheet.remove(sheet.active);
		refresh();
	} else if (e.key === "Backspace" && !input.value && sheet.lines.length > 1) {
		e.preventDefault();
		apply("back");
	} else if (
		!ctrl &&
		!e.altKey &&
		e.code === "NumpadDecimal" &&
		(e.key === "." || e.key === ",")
	) {
		e.preventDefault();
		apply(",");
	} else if (structured(input) && !ctrl && !e.altKey) {
		if (["Tab", "Home", "End", "ArrowLeft", "ArrowRight"].includes(e.key)) {
			const start = input.selectionStart ?? 0;
			const end = input.selectionEnd ?? start;
			const backward = input.selectionDirection === "backward";
			const anchor = backward ? end : start;
			const position = backward ? start : end;
			if (e.key === "Tab") {
				const caret = moveBlockCaret(
					input.value,
					position,
					e.shiftKey ? "previous" : "next",
				);
				if (caret !== undefined && caret !== position) {
					e.preventDefault();
					focus(caret);
				}
				return;
			}
			e.preventDefault();
			const caret =
				e.key === "Home" || e.key === "End"
					? moveBlockCaret(
							input.value,
							position,
							e.key === "Home" ? "home" : "end",
						)
					: moveCaret(
							input.value,
							e.shiftKey ? position : start,
							e.shiftKey ? position : end,
							e.key === "ArrowLeft" ? "left" : "right",
						);
			if (e.shiftKey) {
				const target = caret ?? position;
				input.setSelectionRange(
					Math.min(anchor, target),
					Math.max(anchor, target),
					target < anchor ? "backward" : "forward",
				);
				showSelection(input);
			} else focus(caret);
		} else if (
			e.key === "Backspace" ||
			e.key === "Delete" ||
			typedKey.length === 1
		) {
			e.preventDefault();
			apply(
				e.key === "Backspace" ? "back" : e.key === "Delete" ? "delete" : typedKey,
			);
		}
	} else if (!ctrl && !e.altKey && useAns(e.key, input)) {
		e.preventDefault();
		apply(e.key);
	} else if (
		!ctrl &&
		e.key === ")" &&
		input.value[input.selectionStart ?? 0] === ")"
	) {
		e.preventDefault();
		apply(")");
	}
});
document.addEventListener("pointerdown", (e) => {
	const button = (e.target as Element).closest("button");
	if (!button || button.disabled) return;
	if (button.closest(".deck,.answer") && e.pointerType === "mouse")
		e.preventDefault();
	if (button.closest("#keys")) ripple(button, e.clientX, e.clientY);
});
document.addEventListener("pointerup", (e) => {
	const button = (e.target as Element).closest("button");
	if (button && !button.disabled) move(button, "scale(.94)", 335, 0, false);
});
const expand = get<HTMLButtonElement>("#expand");
const keypadLayout = get<HTMLButtonElement>("#keypad-layout");
const { sync: syncKeypadSize, motion: keypadMotion } = setupKeypadResize(
	load,
	save,
);
function syncSize() {
	const expanded = root.classList.contains("expanded");
	expand.replaceChildren(icon(expanded ? Minimize2 : Maximize2));
	expand.ariaPressed = String(expanded);
	expand.title = expand.ariaLabel = expanded
		? "Kompakte Ansicht"
		: "Fenster ausfüllen";
	const sideKeypad = root.classList.contains("side-keypad");
	keypadLayout.replaceChildren(icon(sideKeypad ? ChevronsLeft : ChevronsRight));
	keypadLayout.ariaPressed = String(sideKeypad);
	keypadLayout.title = sideKeypad
		? "Tastatur auf volle Breite erweitern"
		: "Tastatur nach rechts schieben";
}
expand.onclick = () => {
	keypadMotion.cancel();
	resizeLayout(get("main"), () => {
		save("expanded", String(root.classList.toggle("expanded")));
		syncSize();
		syncKeypadSize();
	});
};
keypadLayout.onclick = () => {
	keypadMotion.toggle(() => {
		save("side-keypad", String(root.classList.toggle("side-keypad")));
		syncSize();
		syncKeypadSize();
	});
	move(get("svg", keypadLayout), "rotate(180deg)", 360, 0, false);
};
syncSize();
const customMenu = get<HTMLInputElement>("#context-menu");
customMenu.checked = load("context-menu") !== "false";
customMenu.onchange = () => save("context-menu", String(customMenu.checked));
let copyFormat: "latex" | "text" =
	load("copy-format") === "text" ? "text" : "latex";
const copyChoices = all("[data-copy-format]");
function showCopyFormat() {
	for (const button of copyChoices)
		selectButton(button, button.dataset.copyFormat === copyFormat);
}
for (const button of copyChoices) {
	button.onclick = () => {
		copyFormat = button.dataset.copyFormat === "text" ? "text" : "latex";
		save("copy-format", copyFormat);
		showCopyFormat();
	};
}
showCopyFormat();
const thousandsChoices = all("[data-thousands-separator]");
function showThousandsStyle() {
	for (const button of thousandsChoices)
		selectButton(button, button.dataset.thousandsSeparator === thousands);
}
for (const button of thousandsChoices) {
	button.onclick = () => {
		thousands = button.dataset.thousandsSeparator === "dot" ? "dot" : "space";
		save("thousands-separator", thousands);
		showThousandsStyle();
		render();
	};
}
showThousandsStyle();
setupRowMenu(
	rows,
	sheet,
	(index) => results[index],
	refresh,
	() => copyFormat,
);
for (const key of ["complex", "large", "linear", "contrast"]) {
	const cb = get<HTMLInputElement>(`#${key}`);
	cb.checked = load(key) === "true";
	root.classList.toggle(key, cb.checked);
	cb.onchange = () => {
		root.classList.toggle(key, cb.checked);
		save(key, String(cb.checked));
		if (key === "complex") {
			complex = cb.checked;
			drawKeys();
		}
		if (key === "linear") linear = cb.checked;
		render();
	};
}
drawKeys(false);
refresh();
new ResizeObserver(reveal).observe(rows);
requestAnimationFrame(() =>
	requestAnimationFrame(() => root.classList.add("ready")),
);
