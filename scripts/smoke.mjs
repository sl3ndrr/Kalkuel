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
		"12+6",
	);
	await page.keyboard.type("2+1");
	assert.equal(await result.textContent(), "6");
	await page.keyboard.press("ArrowUp");
	await fraction.locator(":scope > :first-child .editor-caret").waitFor();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("(");
	assert.equal(await formula.locator("mo").first().textContent(), "(");
	assert.equal(await formula.locator("mo").last().textContent(), ")");
	await page.keyboard.type("+4");
	assert.equal(await result.textContent(), "10");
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
	await page.emulateMedia({ reducedMotion: "no-preference" });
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
	assert.equal(toPlain(await first.inputValue()), "2/3*7+1/3*4.5");
	assert.equal(await page.locator(".formula:visible mfrac").count(), 2);
	assert.equal(await page.locator(".value").textContent(), "6,1666666667");
	await first.press("Shift+F10");
	await page.getByRole("menuitem", { name: "Als LaTeX kopieren" }).waitFor();
	await page.keyboard.press("Escape");
	for (const n of [170, 171, 172]) {
		await first.fill(`${n}!`);
		assert.match(await page.locator(".value").textContent(), /^\d{307,312}$/);
	}
	await first.fill("1495!");
	await page.getByText(/Fakultät außerhalb des Rechenbereichs/).waitFor();
	await first.fill("(-1)!");
	assert.equal(await page.locator(".value").textContent(), "undefiniert");
	await checkFractions(page, first);
	await first.fill("123456789*987654321");
	assert.equal(
		await page.locator(".value").textContent(),
		"121932631112635269",
	);
	await first.fill("200+10%+5%");
	assert.equal(await page.locator(".value").textContent(), "231");
	await first.fill("1000+0,5");
	await first.press("Enter");
	await page.getByRole("button", { name: /^Ergebnis 1000,5 / }).tap();
	assert.equal(await second.inputValue(), "#1");
	await page.locator('[data-code="×"]').tap();
	await page.locator('[data-code="2"]').tap();
	const result = page.locator(".row").nth(1).locator(".value");
	assert.equal(await result.textContent(), "2001");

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
	assert.deepEqual(errors, []);
	console.log("Smoke-Test bestanden.");
} finally {
	await browser?.close();
	server.close();
}
