import {
	Braces,
	ClipboardPaste,
	Copy,
	CopyPlus,
	Equal,
	Trash2,
	createElement,
	type IconNode,
} from "lucide";
import { fromLatex, toLatex, toPlain } from "./latex.ts";
import { normalizeDecimalInput } from "./editor-model.ts";
import type { Sheet } from "./sheet.ts";
import type { Result } from "./engine.ts";
import { get } from "./dom.ts";
import "./row-menu.css";

export function setupRowMenu(
	rows: HTMLElement,
	sheet: Sheet,
	resultAt: (index: number) => Result,
	refresh: () => void,
	copyFormat: () => "latex" | "text",
) {
	const menu = get("#row-menu");
	const notice = get("#notice");
	const enabled = get<HTMLInputElement>("#context-menu");
	let timer: number;
	function paste(field: HTMLInputElement, text: string) {
		if (!text) return;
		const start = field.selectionStart ?? 0;
		const end = field.selectionEnd ?? 0;
		const lines = text.split(/\r\n|\n|\r/);
		if (lines.length > 1) {
			const index = Array.from(rows.children).indexOf(
				field.closest(".row") as Element,
			);
			if (index < 0) return;
			sheet.focus(index);
			sheet.rememberCursor(start);
			sheet.pasteLines(
				lines.map((line) => normalizeDecimalInput(fromLatex(line))),
				start,
				end,
			);
			refresh();
			return;
		}
		const converted = fromLatex(text);
		const plain = normalizeDecimalInput(converted);
		// A pasted fraction must remain one operand, e.g. after a division sign.
		const nested =
			converted !== text &&
			converted !== "π" &&
			(start > 0 || end < field.value.length);
		field.setRangeText(nested ? `(${plain})` : plain, start, end, "end");
		field.dispatchEvent(new Event("input", { bubbles: true }));
	}
	function notify(message: string) {
		clearTimeout(timer);
		notice.textContent = message;
		timer = window.setTimeout(() => {
			notice.textContent = "";
		}, 2600);
	}

	rows.addEventListener("paste", (event) => {
		const text = event.clipboardData?.getData("text/plain");
		if (!(event.target instanceof HTMLInputElement) || !text) return;
		event.preventDefault();
		paste(event.target, text);
	});
	rows.addEventListener("copy", (event) => {
		const field = event.target;
		if (!(field instanceof HTMLInputElement) || !event.clipboardData) return;
		const start = field.selectionStart ?? 0;
		const end = field.selectionEnd ?? start;
		const source = start === end ? field.value : field.value.slice(start, end);
		if (!source) return;
		const text =
			copyFormat() === "latex"
				? (toLatex(source) ?? toPlain(source))
				: toPlain(source);
		event.clipboardData.setData("text/plain", text);
		event.preventDefault();
		notify("Kopiert");
	});

	function item(
		label: string,
		icon: IconNode,
		action: () => void,
		disabled = false,
	) {
		const button = document.createElement("button");
		button.setAttribute("role", "menuitem");
		button.tabIndex = -1;
		button.disabled = disabled;
		button.append(createElement(icon, { "aria-hidden": "true" }), label);
		button.onclick = () => {
			menu.hidePopover();
			action();
		};
		menu.append(button);
	}

	function copy(
		label: string,
		icon: IconNode,
		text: string | null | undefined,
	) {
		item(
			label,
			icon,
			async () => {
				try {
					await navigator.clipboard.writeText(text ?? "");
					notify("Kopiert");
				} catch {
					notify(
						"Kopieren nicht möglich. Prüfe den Zugriff auf die Zwischenablage.",
					);
				}
			},
			!text,
		);
	}

	const buttons = () =>
		Array.from(menu.querySelectorAll<HTMLButtonElement>("button:enabled"));
	function open(row: Element, x: number, y: number) {
		const index = Array.from(rows.children).indexOf(row);
		const line = sheet.lines[index];
		const field = row.querySelector("input");
		if (!field || !line) return;
		const result = resultAt(index);
		const value =
			line.fraction && result.fraction
				? result.fraction.join("/")
				: result.value;
		menu.replaceChildren();
		const title = document.createElement("strong");
		title.textContent = `Zeile ${index + 1}`;
		menu.append(title);
		copy("Als LaTeX kopieren", Braces, toLatex(line.text));
		copy("Als Text kopieren", Copy, toPlain(line.text));
		copy("Ergebnis kopieren", Equal, value);
		menu.append(document.createElement("hr"));
		item("Einfügen", ClipboardPaste, async () => {
			try {
				const text = await navigator.clipboard.readText();
				if (!field.isConnected || !text) return;
				field.focus({ preventScroll: true });
				paste(field, text);
			} catch {
				notify("Bitte mit Strg + V oder ⌘ + V einfügen.");
			}
		});
		item("Zeile duplizieren", CopyPlus, () => {
			sheet.focus(index);
			sheet.enter(line.text);
			refresh();
		});
		item(
			"Zeile löschen",
			Trash2,
			() => {
				sheet.remove(index);
				refresh();
			},
			!line.text && sheet.lines.length === 1,
		);
		menu.showPopover();
		menu.style.left = `${Math.max(6, Math.min(x, innerWidth - menu.offsetWidth - 6))}px`;
		menu.style.top = `${Math.max(6, Math.min(y, innerHeight - menu.offsetHeight - 6))}px`;
		buttons()[0]?.focus({ preventScroll: true });
	}

	rows.addEventListener("contextmenu", (event) => {
		const row = (event.target as Element).closest(".row");
		if (!row || !enabled.checked || event.shiftKey || !menu.showPopover) return;
		event.preventDefault();
		open(row, event.clientX, event.clientY);
	});
	rows.addEventListener("keydown", (event) => {
		if (!enabled.checked || !menu.showPopover) return;
		if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10"))
			return;
		const row = (event.target as Element).closest(".row");
		if (!row) return;
		event.preventDefault();
		const box = row.getBoundingClientRect();
		open(row, box.left + 32, box.bottom);
	});
	menu.onkeydown = (event) => {
		event.stopPropagation();
		if (event.key === "Tab") {
			menu.hidePopover();
			return;
		}
		const items = buttons();
		const i =
			document.activeElement instanceof HTMLButtonElement
				? items.indexOf(document.activeElement)
				: -1;
		const targets: Record<string, number> = {
			ArrowUp: i - 1,
			ArrowDown: i + 1,
			Home: 0,
			End: items.length - 1,
		};
		if (!Object.hasOwn(targets, event.key)) return;
		event.preventDefault();
		items[(targets[event.key] + items.length) % items.length]?.focus();
	};
}
