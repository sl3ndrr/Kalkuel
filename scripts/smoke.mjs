import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { strict as assert } from "node:assert";
import { extname } from "node:path";
import { once } from "node:events";
import { toPlain } from "../src/latex.ts";
const mime = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
	".png": "image/png",
	".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
	try {
		const path = req.url.split("?")[0];
		if (!/^\/Kalkuel\/[\w./-]*$/.test(path) || path.includes(".."))
			throw Error();
		const file = path.slice("/Kalkuel/".length) || "index.html";
		const bytes = await readFile(`dist/${file}`);
		res.writeHead(200, { "Content-Type": mime[extname(file)] });
		res.end(bytes);
	} catch {
		res.writeHead(404);
		res.end();
	}
}).listen(0, "127.0.0.1");
await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}/Kalkuel/`;
let browser;
async function checkPhone(userAgent, labels) {
	const phone = await browser.newPage({
		userAgent,
		viewport: { width: 375, height: 812 },
		hasTouch: true,
	});
	phone.setDefaultTimeout(5000);
	await phone.goto(url);
	const notice = phone.locator(".phone-page");
	assert.equal(await notice.locator(".phone-eyebrow").textContent(), "HINWEIS");
	assert.equal(
		await notice.locator("h1").textContent(),
		"Kalkül ist für größere Bildschirme gemacht",
	);
	assert.deepEqual(
		await notice.locator(".phone-app strong").allTextContents(),
		labels,
	);
	for (const [store, host] of [
		["Google Play", "play.google.com"],
		["App Store", "apps.apple.com"],
	]) {
		const link = notice.getByRole("link", { name: new RegExp(store) });
		assert.equal(new URL(await link.getAttribute("href")).host, host);
		assert.ok(
			await link.locator("img").evaluate(async (img) => {
				await img.decode();
				return (
					new URL(img.src).origin === location.origin && img.naturalWidth > 0
				);
			}),
		);
	}
	await notice.getByRole("link", { name: "Kalkül im Browser öffnen" }).tap();
	await phone.getByRole("textbox").first().waitFor();
	await phone.close();
}

async function checkFractions(page, field) {
	const formula = page.locator(".active .formula:visible");
	const fraction = formula.locator("mfrac");
	const result = page.locator(".active .value");
	const font = () =>
		formula.locator("math").evaluate((el) => getComputedStyle(el).fontFamily);
	await field.fill("");
	await page.keyboard.type("12+6");
	const family = await font();
	await page.keyboard.press("/");
	await fraction.locator(":scope > :last-child .editor-caret").waitFor();
	assert.equal(
		await fraction.locator(":scope > :first-child").textContent(),
		"6",
	);
	await page.keyboard.type("2+1");
	assert.equal(await result.textContent(), "14");
	await page.keyboard.press("ArrowUp");
	await fraction.locator(":scope > :first-child .editor-caret").waitFor();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("End");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("(");
	assert.equal(await formula.locator("mo").nth(1).textContent(), "(");
	assert.equal(await formula.locator("mo").last().textContent(), ")");
	await page.keyboard.type("+4");
	assert.equal(await result.textContent(), "18");
	assert.equal(await font(), family);
	await fraction.locator("mn").first().tap();
	await fraction.locator(":scope > :first-child .editor-caret").waitFor();
	await page.keyboard.press("ArrowDown");
	await fraction.locator(":scope > :last-child .editor-caret").waitFor();
	await field.fill("");
	for (const key of ["8", "frac", "4", "right", "+", "1"])
		await page.locator(`[data-code="${key}"]`).tap();
	assert.equal(await result.textContent(), "3");
	assert.equal(await fraction.count(), 1);
	await field.press("F2");
	assert.equal(await formula.isVisible(), false);
	await field.press("Escape");
	await fraction.waitFor();
	await field.fill("");
	await page.keyboard.type("(-8)^(1/3");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press(")");
	assert.equal(await result.textContent(), "undefiniert");
	await formula.locator("msup mfrac").waitFor();
	// An existing fraction and multiplication must stay outside the new numerator.
	for (const key of ["/", "÷", "frac"]) {
		await field.fill("");
		await field.evaluate((el) => {
			const data = new DataTransfer();
			data.setData("text/plain", "\\frac{2}{3}\\cdot7+1");
			el.dispatchEvent(
				new ClipboardEvent("paste", { bubbles: true, clipboardData: data }),
			);
		});
		assert.equal(toPlain(await field.inputValue()), "2/3*7+1");
		if (key === "/") await page.keyboard.press(key);
		else await page.locator(`[data-code="${key}"]`).tap();
		assert.equal(await fraction.count(), 2);
		assert.deepEqual(
			await fraction.locator(":scope > :first-child").allTextContents(),
			["2", "1"],
		);
		await fraction
			.nth(1)
			.locator(":scope > :last-child .editor-caret")
			.waitFor();
		await page.keyboard.type("2");
		assert.equal(toPlain(await field.inputValue()), "2/3*7+1/2");
		assert.equal(await result.textContent(), "5,1666666667");
	}
	await field.fill("");
	await page.keyboard.type("2/3");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.type("*7+1");
	const lastDigit = await formula.locator("mn").last().boundingBox();
	await page.mouse.click(
		lastDigit.x + lastDigit.width,
		lastDigit.y + lastDigit.height / 2,
	);
	assert.equal(
		await field.evaluate((el) => el.selectionStart),
		(await field.inputValue()).length,
	);
	await page.keyboard.type("/2");
	assert.equal(toPlain(await field.inputValue()), "2/3*7+1/2");
}

async function checkNoticeLayout(page) {
	const notice = page.locator("#notice");
	const main = page.locator("main");
	const before = await main.boundingBox();
	await notice.evaluate((el) => {
		el.textContent = "Kopiert";
	});
	assert.deepEqual(
		await main.boundingBox(),
		before,
		"Notice must not move the calculator",
	);
	await notice.evaluate((el) => {
		el.textContent = "";
	});
	assert.deepEqual(await main.boundingBox(), before);
}

async function checkClipboard(page, field) {
	// Exercise the copy event without overwriting the machine's clipboard.
	const copy = (selection) =>
		field.evaluate((el, selection) => {
			el.focus();
			el.setSelectionRange(
				...(selection ?? [el.value.length, el.value.length]),
			);
			const data = new DataTransfer();
			const event = new ClipboardEvent("copy", {
				bubbles: true,
				cancelable: true,
				clipboardData: data,
			});
			el.dispatchEvent(event);
			return {
				text: data.getData("text/plain"),
				handled: event.defaultPrevented,
			};
		}, selection);
	await field.fill("2/3*7+1");
	// Verify the real keyboard shortcut generates the copy event, without
	// letting the test modify the system clipboard.
	await field.evaluate((el) => {
		el.focus();
		el.setSelectionRange(el.value.length, el.value.length);
		document.addEventListener(
			"copy",
			(event) => {
				event.preventDefault();
				event.stopImmediatePropagation();
				el.dataset.copyShortcut = "true";
			},
			{ capture: true, once: true },
		);
	});
	await page.keyboard.press("Control+c");
	assert.equal(await field.getAttribute("data-copy-shortcut"), "true");
	const before = await page.locator("main").boundingBox();
	assert.deepEqual(await copy(), {
		text: "\\frac{2}{3}\\cdot7+1",
		handled: true,
	});
	assert.equal(await page.locator("#notice").textContent(), "Kopiert");
	assert.deepEqual(await page.locator("main").boundingBox(), before);
	await page.waitForFunction(
		() => document.getElementById("notice")?.textContent === "",
	);
	assert.deepEqual(await page.locator("main").boundingBox(), before);
	const endOfFraction = (await field.inputValue()).indexOf("*");
	assert.deepEqual(await copy([0, endOfFraction]), {
		text: "\\frac{2}{3}",
		handled: true,
	});
	await page.locator('[data-open="settings"]').tap();
	const latex = page.locator('[data-copy-format="latex"]');
	const plain = page.locator('[data-copy-format="text"]');
	assert.equal(await latex.getAttribute("aria-pressed"), "true");
	await plain.tap();
	assert.equal(await plain.getAttribute("aria-pressed"), "true");
	await page.keyboard.press("Escape");
	assert.deepEqual(await copy(), { text: "2/3*7+1", handled: true });
	assert.deepEqual(await copy([0, endOfFraction]), {
		text: "2/3",
		handled: true,
	});
	await page.reload();
	assert.deepEqual(await copy(), { text: "2/3*7+1", handled: true });
	await page.locator('[data-open="settings"]').tap();
	assert.equal(await plain.getAttribute("aria-pressed"), "true");
	await latex.tap();
	await page.keyboard.press("Escape");
	assert.deepEqual(await copy(), {
		text: "\\frac{2}{3}\\cdot7+1",
		handled: true,
	});
}

async function checkEditing(page, field) {
	const formula = page.locator(".active .formula:visible");
	const result = page.locator(".active .value");
	const type = async (keys) => {
		await field.fill("");
		await page.keyboard.type(keys);
	};
	for (const [keys, expected] of [
		["1+2/3", "1,6666666667"],
		["2*3/4", "1,5"],
		["1/2+1", "0,3333333333"],
		["2^-1+1", "1,5"],
		["2^1/2", "1,4142135624"],
		["sqrt9", "3"],
		["|-3", "3"],
		["(2+3)*2", "10"],
		[",5+1", "1,5"],
		[".5+1", "1,5"],
		["sin30", "0,5"],
		["1.000+1", "1\u202f001"],
		["1.5+1", "2,5"],
	]) {
		await type(keys);
		assert.equal(await result.textContent(), expected, keys);
	}
	await type("2^3");
	await formula.locator("msup > :last-child .editor-caret").waitFor();
	await page.keyboard.press("ArrowRight");
	assert.equal(await formula.locator("msup .editor-caret").count(), 0);
	await page.keyboard.type("4");
	assert.equal(await result.textContent(), "32");
	for (const entry of ["key", "dead", "text"]) {
		await field.fill("");
		await field.evaluate((el) => {
			const data = new DataTransfer();
			data.setData("text/plain", "e+\\sin\\left(\\pi\\right)");
			el.dispatchEvent(
				new ClipboardEvent("paste", { bubbles: true, clipboardData: data }),
			);
		});
		assert.equal(await field.inputValue(), "e+sin(π)");
		assert.equal(await formula.locator("mtext").last().textContent(), "π");
		if (entry === "dead") {
			await field.evaluate((el) =>
				el.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "Dead",
						code: "Backquote",
						bubbles: true,
						cancelable: true,
					}),
				),
			);
		} else if (entry === "text") await page.keyboard.insertText("^");
		else await page.keyboard.press("^");
		assert.equal(await field.inputValue(), "e+sin(π)^()");
		await formula.locator("msup > :last-child .editor-caret").waitFor();
		await page.keyboard.type("2");
		assert.equal(await field.inputValue(), "e+sin(π)^(2)");
	}
	await field.fill("2+");
	await field.evaluate((el) => {
		const data = new DataTransfer();
		data.setData("text/plain", "\\pi");
		el.dispatchEvent(
			new ClipboardEvent("paste", { bubbles: true, clipboardData: data }),
		);
	});
	assert.equal(await field.inputValue(), "2+π");
	await type("1/2");
	await page.keyboard.press("Tab");
	assert.equal(
		await field.evaluate((el) => el === document.activeElement),
		true,
	);
	await page.keyboard.type("+1");
	assert.equal(await result.textContent(), "1,5");
	await page.keyboard.press("Tab");
	assert.equal(
		await field.evaluate((el) => el === document.activeElement),
		false,
	);
	await type("1/23");
	await page.keyboard.press("Home");
	await page.keyboard.type("4");
	await page.keyboard.press("End");
	await page.keyboard.type("5");
	assert.equal(toPlain(await field.inputValue()), "1/4235");
	await page.keyboard.press("Shift+Tab");
	assert.equal(await field.evaluate((el) => el.selectionStart), 0);
	await type("2+3");
	await page.keyboard.press("Home");
	await page.keyboard.type("(");
	assert.equal(await field.inputValue(), "(2+3)");
	assert.equal(await field.evaluate((el) => el.selectionStart), 1);
	await type("2+3");
	await page.keyboard.press("Shift+Home");
	await page.keyboard.type("(");
	assert.equal(await field.inputValue(), "(2+3)");
	for (const entry of ["key", "text", "keypad"]) {
		await type("2+3");
		if (entry === "key") await page.keyboard.press(")");
		else if (entry === "text") await page.keyboard.insertText(")");
		else await page.locator('[data-code=")"]').tap();
		assert.equal(await field.inputValue(), "(2+3)");
		assert.equal(await field.evaluate((el) => el.selectionStart), 5);
		await page.keyboard.type("*4");
		assert.equal(await result.textContent(), "20");
	}
	await type("2pi");
	await page.keyboard.press("Backspace");
	assert.equal(await field.inputValue(), "2");
	await type("12/");
	await page.keyboard.press("Backspace");
	assert.equal(await field.inputValue(), "12");
	await type("1234");
	await page.keyboard.press("Shift+ArrowLeft");
	await page.keyboard.press("Shift+ArrowLeft");
	await page.keyboard.type("9");
	assert.equal(await field.inputValue(), "129");
	await type("12");
	await page.keyboard.press("Control+z");
	await page.keyboard.press("Control+y");
	assert.equal(await field.inputValue(), "12");
	await type("sin(3");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.type("+1");
	assert.equal(await field.inputValue(), "sin(3)+1");
	await type("sqrt9");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Backspace");
	await formula.locator("msqrt .editor-caret").waitFor();
	await type("1");
	await field.evaluate((el) =>
		el.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: ".",
				code: "NumpadDecimal",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	await page.keyboard.type("234+1");
	assert.equal(await result.textContent(), "2,234");
	for (const [keys, expected] of [
		[["1", "+", "2", "frac", "3"], "1,6666666667"],
		[["2", "×", "3", "÷", "4"], "1,5"],
		[["1", "÷", "2", "+", "1"], "0,3333333333"],
		[["2", "^", "3", "right", "4"], "32"],
		[["2", "^", "−", "1", "+", "1"], "1,5"],
		[["2", "^", "1", "frac", "2"], "1,4142135624"],
		[["sqrt", "9"], "3"],
		[["abs", "−", "3"], "3"],
		[["2", "π", "back"], "2"],
		[["(", "2", "+", "3", ")", "×", "2"], "10"],
		[["1", "2", "frac", "back"], "12"],
		[[",", "5", "+", "1"], "1,5"],
		[["sin", "3", "right", "+", "1"], "1,0523359562"],
	]) {
		await field.fill("");
		for (const key of keys) await page.locator(`[data-code="${key}"]`).tap();
		assert.equal(await result.textContent(), expected, keys.join(" "));
	}
	await type("2");
	for (const [key, expected] of [
		["+", "4"],
		["*", "4"],
		["/", "1"],
		["^", "4"],
	]) {
		await field.press("Enter");
		const next = page.locator(".active input");
		await page.keyboard.type(`${key}2`);
		assert.equal(await result.textContent(), expected);
		assert.match(await next.inputValue(), /ans/);
		await page.locator(".active .remove").tap();
		await field.focus();
	}
	await field.fill("");
	await field.evaluate((el) => {
		const data = new DataTransfer();
		data.setData("text/plain", "3,5*2\r\n1/4");
		el.dispatchEvent(
			new ClipboardEvent("paste", { bubbles: true, clipboardData: data }),
		);
	});
	assert.deepEqual(await page.locator(".row .value").allTextContents(), [
		"7",
		"0,25",
	]);
	await page.locator("#undo").tap();
	assert.equal(await page.locator(".row").count(), 1);
	await page.locator("#redo").tap();
	assert.equal(await page.locator(".row").count(), 2);
	await page.locator(".active .remove").tap();
	await field.focus();
}

async function checkStoredInputs() {
	const page = await browser.newPage({ reducedMotion: "reduce" });
	try {
		await page.goto(url);
		await page.evaluate(() => {
			localStorage.setItem(
				"kalkuel.lines",
				JSON.stringify(["1.234+1", "2^3", "#1+#2", ""]),
			);
			localStorage.removeItem("kalkuel.number-format");
		});
		await page.reload();
		assert.deepEqual(await page.locator(".row .value").allTextContents(), [
			"2,234",
			"8",
			"10,234",
			"",
		]);
		const legacy = page.getByRole("textbox", { name: "Zeile 1" });
		assert.equal(await legacy.inputValue(), "1,234+1");
		await legacy.fill("1.234+1");
		await page.reload();
		assert.equal(
			await page.locator(".row .value").first().textContent(),
			"1\u202f235",
		);
		await page.evaluate(() => localStorage.setItem("kalkuel.linear", "true"));
		await page.reload();
		assert.equal(await page.locator(".formula:visible").count(), 0);
		await legacy.fill("2*3/4");
		assert.equal(
			await page.locator(".row .value").first().textContent(),
			"1,5",
		);
		await legacy.fill("2+3");
		await legacy.press(")");
		assert.equal(await legacy.inputValue(), "(2+3)");
		assert.equal(await legacy.evaluate((el) => el.selectionStart), 5);
		await legacy.fill("");
		await legacy.evaluate((el) => {
			const data = new DataTransfer();
			data.setData("text/plain", "1.5+1\n1.000+1");
			el.dispatchEvent(
				new ClipboardEvent("paste", { bubbles: true, clipboardData: data }),
			);
		});
		assert.equal(await legacy.inputValue(), "1,5+1");
		assert.deepEqual(
			(await page.locator(".row .value").allTextContents()).slice(0, 2),
			["2,5", "1\u202f001"],
		);
		assert.equal(
			await page.getByRole("textbox", { name: "Zeile 4" }).inputValue(),
			"#1+#3",
		);
		assert.equal(
			await page.getByText("Lokal gespeichert", { exact: true }).count(),
			0,
		);
		await page.evaluate(() => {
			Storage.prototype.setItem = () => {
				throw new Error("Storage unavailable");
			};
		});
		await legacy.fill("2+2");
		await page
			.getByText("Speichern nicht verfügbar", { exact: true })
			.waitFor();
		assert.equal(await page.locator(".row .value").first().textContent(), "4");
	} finally {
		await page.close();
	}
}

async function checkRowWidths(page) {
	const rows = page.locator("#rows");
	const input = rows.locator(".active input");
	await input.evaluate((field) => {
		const data = new DataTransfer();
		data.setData("text/plain", Array(16).fill("2/3+1").join("\n"));
		field.dispatchEvent(
			new ClipboardEvent("paste", { bubbles: true, clipboardData: data }),
		);
	});
	for (const scrollToEnd of [false, true]) {
		const widths = await rows.evaluate(async (sheet, end) => {
			sheet.scrollTop = end ? sheet.scrollHeight : 0;
			await new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			);
			const bounds = sheet.getBoundingClientRect();
			const keypad = document.querySelector(".deck").getBoundingClientRect();
			const visible = Array.from(sheet.children, (row) =>
				row.getBoundingClientRect(),
			).filter((row) => row.bottom > bounds.top && row.top < bounds.bottom);
			return {
				above: visible
					.filter((row) => row.bottom <= keypad.top - 1)
					.map((row) => bounds.right - row.right),
				beside: visible
					.filter((row) => row.bottom > keypad.top + 1)
					.map((row) => keypad.left - row.right),
			};
		}, scrollToEnd);
		for (const gaps of [widths.above, widths.beside]) {
			assert.ok(gaps.length > 0);
			assert.ok(gaps.every((gap) => gap >= 0 && gap < 40));
		}
	}
	await page.locator("#undo").tap();
}

async function checkExpanded(page) {
	await page.setViewportSize({ width: 1280, height: 900 });
	const handle = page.getByRole("separator", { name: "Tastaturhöhe ändern" });
	const height = () =>
		page.locator("#keys").evaluate((keys) => keys.offsetHeight);
	const expand = page.locator("#expand");
	const toggle = () =>
		expand.evaluate((button) => {
			button.click();
			return document
				.querySelector("main")
				.getAnimations()
				.some((a) => a.id === "layout-resize");
		});
	assert.equal(await handle.isVisible(), false);
	assert.equal(await toggle(), false, "Reduzierte Bewegung ist aktiv");
	await handle.waitFor();
	const before = await height();
	const rect = await handle.boundingBox();
	const x = rect.x + rect.width / 2;
	const y = rect.y + rect.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y - 64, { steps: 4 });
	await page.mouse.up();
	const after = await height();
	assert.ok(after > before);
	await page.reload();
	await handle.waitFor();
	assert.equal(await height(), after);
	await handle.press("ArrowDown");
	assert.ok((await height()) < after);
	await handle.press("Home");
	assert.equal(
		await height(),
		Number(await handle.getAttribute("aria-valuemin")),
	);
	await handle.press("End");
	assert.equal(
		await height(),
		Number(await handle.getAttribute("aria-valuemax")),
	);
	assert.ok(
		await page.locator("#rows").evaluate((el) => el.clientHeight >= 94),
	);
	const side = page.getByRole("button", { name: "Kompakte Tastatur rechts" });
	const rows = page.locator("#rows");
	const deck = page.locator(".deck");
	const previousHeight = await height();
	const stacked = await rows.boundingBox();
	const input = page.locator(".active input");
	const expression = await input.inputValue();
	const checkLeftEdge = async () => {
		const button = await side.boundingBox();
		const keyboard = await deck.boundingBox();
		assert.ok(button.x >= keyboard.x && button.x < keyboard.x + 16);
		assert.ok(
			Math.abs(
				button.y + button.height / 2 - keyboard.y - keyboard.height / 2,
			) < 2,
		);
	};
	await checkLeftEdge();
	assert.equal(await side.getAttribute("aria-pressed"), "false");
	await input.fill(Array(30).fill("12").join("+"));
	await input.press("End");
	await side.click();
	assert.equal(
		await deck.evaluate((el) =>
			el.getAnimations().some((a) => a.id === "keypad-resize"),
		),
		false,
		"Reduzierte Bewegung deaktiviert die Tastaturanimation",
	);
	await page.waitForFunction(() => {
		const formula = document.querySelector(".active .formula");
		const caret = formula.querySelector(".editor-caret");
		return (
			caret &&
			formula.scrollLeft > 0 &&
			caret.getBoundingClientRect().right <=
				formula.getBoundingClientRect().right
		);
	});
	await page.locator("#undo").tap();
	assert.equal(await input.inputValue(), expression);
	assert.equal(await side.getAttribute("aria-pressed"), "true");
	assert.equal(await handle.isVisible(), false);
	const worksheet = await rows.boundingBox();
	const keyboard = await deck.boundingBox();
	await checkLeftEdge();
	assert.ok(Math.abs(keyboard.width / worksheet.width - 1 / 3) < 0.02);
	assert.ok(keyboard.y > worksheet.y + 100);
	assert.ok(worksheet.x + worksheet.width - keyboard.x - keyboard.width < 20);
	assert.ok(worksheet.y + worksheet.height - keyboard.y - keyboard.height < 20);
	assert.ok(worksheet.height > stacked.height + 100);
	assert.equal(worksheet.width, stacked.width);
	await checkRowWidths(page);
	for (const layer of ["functions", "letters", "basic"]) {
		await page.locator(`[data-layer="${layer}"]`).tap();
		assert.equal(
			await deck.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
			true,
		);
		assert.ok(await page.locator("#keys button").first().isVisible());
	}
	await page.locator('[data-code="7"]').tap();
	assert.equal(await input.inputValue(), `${expression}7`);
	await page.locator("#undo").tap();
	assert.equal(await input.inputValue(), expression);
	await page.reload();
	assert.equal(await side.getAttribute("aria-pressed"), "true");
	assert.equal(await handle.isVisible(), false);
	assert.equal(await input.inputValue(), expression);
	await page.setViewportSize({ width: 900, height: 900 });
	assert.equal(await side.isVisible(), false);
	await handle.waitFor();
	assert.ok((await deck.boundingBox()).y > (await rows.boundingBox()).y);
	await page.setViewportSize({ width: 1280, height: 900 });
	await side.waitFor();
	assert.equal(await side.getAttribute("aria-pressed"), "true");
	assert.equal(await handle.isVisible(), false);
	await toggle();
	assert.equal(await side.isVisible(), false);
	assert.ok((await deck.boundingBox()).y > (await rows.boundingBox()).y);
	await toggle();
	assert.equal(await side.getAttribute("aria-pressed"), "true");
	await side.tap();
	assert.equal(await handle.isVisible(), true);
	assert.equal(await height(), previousHeight);
	assert.equal(await side.getAttribute("aria-pressed"), "false");
	await page.emulateMedia({ reducedMotion: "no-preference" });
	// Sample both directions deterministically, including the saved height.
	for (const compact of [true, false]) {
		const middle = await side.evaluate(async (button) => {
			button.click();
			const animations = document
				.getAnimations()
				.filter((a) => a.id === "keypad-resize");
			for (const animation of animations) {
				animation.pause();
				animation.currentTime = 200;
			}
			await new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			);
			const deck = document.querySelector(".deck").getBoundingClientRect();
			const row = document.querySelector(".row.active").getBoundingClientRect();
			for (const animation of animations) animation.finish();
			return {
				width: deck.width,
				clear: row.bottom <= deck.top || row.right <= deck.left,
			};
		});
		assert.ok(middle.width > keyboard.width && middle.width < stacked.width);
		assert.ok(middle.clear);
		await page.locator("html:not(.keypad-shifting)").waitFor();
		assert.equal(
			(await deck.boundingBox()).width,
			compact ? keyboard.width : stacked.width,
		);
	}
	assert.equal(await height(), previousHeight);
	await side.evaluate((button) => {
		button.click();
		button.click();
	});
	await page.locator("html:not(.keypad-shifting)").waitFor();
	assert.equal(await side.getAttribute("aria-pressed"), "false");
	assert.equal(await height(), previousHeight);
	assert.equal(await toggle(), true);
	assert.equal(await handle.isVisible(), false);
	assert.equal(await toggle(), true);
}

try {
	browser = await chromium.launch(
		process.env.CHROME_PATH
			? { executablePath: process.env.CHROME_PATH }
			: { channel: process.platform === "linux" ? "chrome" : "msedge" },
	);
	console.log("Chromium", browser.version());
	await checkPhone("Android Mobile", ["Für Android", "Für iOs"]);
	await checkPhone("iPhone", ["Für iOs", "Für Android"]);
	await checkStoredInputs();
	const page = await browser.newPage({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		colorScheme: "dark",
		reducedMotion: "reduce",
	});
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	// Ohne App-Modul muss schon der Dokumentkopf das richtige Design setzen.
	const root = page.locator("html");
	const checkStartup = async (theme) => {
		await page.route("**/*.js", (route) =>
			route.fulfill({ contentType: "text/javascript", body: "" }),
		);
		await page.goto(url);
		assert.equal(await root.getAttribute("data-theme"), theme);
		assert.equal(await root.evaluate((el) => el.style.colorScheme), theme);
		await page.unroute("**/*.js");
		await page.reload();
		await page.getByRole("textbox").first().waitFor();
		assert.equal(await root.getAttribute("data-theme"), theme);
	};
	await checkStartup("dark");
	assert.equal(await root.getAttribute("lang"), "de");
	await page.locator("#clear").tap();
	await page.locator("#erase").tap();
	const first = page.getByRole("textbox", { name: "Zeile 1" });
	const second = page.getByRole("textbox", { name: "Zeile 2" });
	// Exercise the paste event without changing the machine's clipboard.
	await first.evaluate((field) => {
		const data = new DataTransfer();
		data.setData("text/plain", "\\frac{2}{3}\\cdot7+\\frac{1}{3}\\cdot4.5");
		field.dispatchEvent(
			new ClipboardEvent("paste", { bubbles: true, clipboardData: data }),
		);
	});
	assert.equal(toPlain(await first.inputValue()), "2/3*7+1/3*4,5");
	assert.equal(await page.locator(".formula:visible mfrac").count(), 2);
	assert.equal(await page.locator(".value").textContent(), "6,1666666667");
	await first.press("Shift+F10");
	await page.getByRole("menuitem", { name: "Als LaTeX kopieren" }).waitFor();
	await page.getByRole("menuitem", { name: "Als Text kopieren" }).waitFor();
	await page.keyboard.press("Escape");
	for (const n of [170, 171, 172]) {
		await first.fill(`${n}!`);
		assert.match(
			(await page.locator(".value").textContent()).replaceAll("\u202f", ""),
			/^\d{307,312}$/,
		);
	}
	await first.fill("1495!");
	await page.getByText(/Fakultät außerhalb des Rechenbereichs/).waitFor();
	await first.fill("(-1)!");
	assert.equal(await page.locator(".value").textContent(), "undefiniert");
	await checkFractions(page, first);
	await checkNoticeLayout(page);
	await checkClipboard(page, first);
	await checkEditing(page, first);
	await first.fill("123456789*987654321");
	assert.equal(
		await page.locator(".value").textContent(),
		"121\u202f932\u202f631\u202f112\u202f635\u202f269",
	);
	await first.fill("1234567+0,5");
	const spaceChoice = page.locator('[data-thousands-separator="space"]');
	const dotChoice = page.locator('[data-thousands-separator="dot"]');
	const numberFormula = page.locator(".row .formula");
	assert.equal(await numberFormula.locator('mspace[width=".2em"]').count(), 2);
	await page.locator('[data-open="settings"]').tap();
	assert.equal(await spaceChoice.getAttribute("aria-pressed"), "true");
	await dotChoice.tap();
	assert.equal(await dotChoice.getAttribute("aria-pressed"), "true");
	await page.keyboard.press("Escape");
	assert.equal(await page.locator(".value").textContent(), "1.234.567,5");
	assert.equal(
		(await numberFormula.locator("mn").allTextContents()).join(""),
		"1.234.5670,5",
	);
	assert.equal(await first.inputValue(), "1234567+0,5");
	await page.reload();
	assert.equal(await page.locator(".value").textContent(), "1.234.567,5");
	await page.locator('[data-open="settings"]').tap();
	assert.equal(await dotChoice.getAttribute("aria-pressed"), "true");
	await spaceChoice.tap();
	await page.keyboard.press("Escape");
	assert.equal(await page.locator(".value").textContent(), "1\u202f234\u202f567,5");
	await first.fill("200+10%+5%");
	assert.equal(await page.locator(".value").textContent(), "231");
	await first.fill("1000+0,5");
	await first.press("Enter");
	await page.getByRole("button", { name: /^Ergebnis 1\s000,5 / }).tap();
	assert.equal(await second.inputValue(), "#1");
	await page.locator('[data-code="×"]').tap();
	await page.locator('[data-code="2"]').tap();
	const result = page.locator(".row").nth(1).locator(".value");
	assert.equal(await result.textContent(), "2\u202f001");

	await first.fill("1,5+1");
	assert.equal(await result.textContent(), "5");
	await page.getByRole("button", { name: "Zeile 1 löschen" }).tap();
	await page.getByText(/verknüpfte Zeile wurde gelöscht/).waitFor();
	await page.locator("#undo").tap();
	assert.equal(await result.textContent(), "5");

	await page.locator("#theme").tap();
	await checkStartup("light");
	assert.equal(await result.textContent(), "5");
	await page.locator('[data-open="settings"]').tap();
	await page.locator('[data-theme-choice="auto"]').tap();
	assert.equal(await root.getAttribute("data-theme"), "dark");
	await page.emulateMedia({ colorScheme: "light" });
	await page.locator('html[data-theme="light"]').waitFor();
	await page.keyboard.press("Escape");
	await checkExpanded(page);
	assert.equal(
		await page.getByText("Lokal gespeichert", { exact: true }).count(),
		0,
	);
	assert.deepEqual(errors, []);
	console.log("Smoke-Test bestanden.");
} finally {
	await browser?.close();
	server.close();
}
