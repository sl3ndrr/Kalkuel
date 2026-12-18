import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { strict as assert } from "node:assert";
import { extname } from "node:path";
import { once } from "node:events";
const mime = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
	".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
	try {
		if (!/^\/Kalkuel\/[\w./-]*$/.test(req.url) || req.url.includes(".."))
			throw Error();
		const file = req.url.slice("/Kalkuel/".length) || "index.html";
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
try {
	browser = await chromium.launch(
		process.env.CHROME_PATH
			? { executablePath: process.env.CHROME_PATH }
			: { channel: process.platform === "linux" ? "chrome" : "msedge" },
	);
	console.log("Chromium", browser.version());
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
	assert.deepEqual(errors, []);
	console.log("Smoke-Test bestanden.");
} finally {
	await browser?.close();
	server.close();
}
