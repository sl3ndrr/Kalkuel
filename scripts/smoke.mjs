import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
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
		if (!/^\/rechner\/[\w./-]*$/.test(req.url) || req.url.includes(".."))
			throw Error();
		const file = req.url.slice(9) || "index.html";
		const bytes = await readFile(`dist/${file}`);
		res.writeHead(200, { "Content-Type": mime[extname(file)] });
		res.end(bytes);
	} catch {
		res.writeHead(404);
		res.end();
	}
}).listen(0, "127.0.0.1");
await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}/rechner/`;
let browser;
try {
	await mkdir("work", { recursive: true });
	browser = await chromium.launch(
		process.env.CHROME_PATH
			? { executablePath: process.env.CHROME_PATH }
			: { channel: "msedge" },
	);
	console.log("Chromium", browser.version());
	const errors = [];
	for (const [width, height, colorScheme] of [
		[1440, 900, "light"],
		[355, 767, "dark"],
		[390, 844, "light"],
		[1280, 720, "dark"],
		[740, 360, "light"],
	]) {
		const page = await browser.newPage({
			viewport: { width, height },
			colorScheme,
			hasTouch: width < 500,
			reducedMotion: width < 500 ? "reduce" : "no-preference",
		});
		page.setDefaultTimeout(4000);
		page.on("pageerror", (err) => {
			errors.push(err.message);
			console.error(err.message);
		});
		page.on("console", (m) => {
			if (m.type() === "error") errors.push(m.text());
		});
		await page.goto(url);
		await page.waitForSelector(".active input");
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(500);
		const snap = () =>
			page.screenshot({ path: `work/test-${width}.png`, fullPage: true });
		await snap();
		assert.equal(await page.locator(".active .answer").isVisible(), false);
		assert.ok(
			await page.evaluate(
				() =>
					document.querySelector(".active").getBoundingClientRect().bottom <=
					document.querySelector("#rows").getBoundingClientRect().bottom - 3,
			),
		);
		assert.equal(
			await page.locator("html").getAttribute("data-theme"),
			colorScheme,
		);
		console.log(
			width,
			await page.evaluate(() => [
				document.body.scrollWidth,
				document.body.scrollHeight,
			]),
		);
		assert.ok(
			await page.evaluate(() => document.body.scrollWidth <= innerWidth),
		);
		const click = (selector) =>
			width < 500
				? page.locator(selector).tap()
				: page.locator(selector).click();
		const input = page.locator(".active input");
		const value = () => page.locator(".active .value").textContent();
		await input.fill("1/3");
		assert.equal(await value(), "0,3333333333");
		assert.ok(
			await page
				.locator(".active .value")
				.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
		);
		assert.ok(await page.locator(".active .formula mfrac").isVisible());
		await click(".active .toggle");
		assert.equal(
			(await page.locator(".active .value mfrac").count()) >= 1,
			true,
		);
		await input.press("Enter");
		await click('[data-code="ans"]');
		await click('[data-code="×"]');
		await click('[data-code="3"]');
		assert.equal(await value(), "1");
		await click('[data-layer="functions"]');
		await click('[data-code="enter"]');
		await click('[data-code="sin"]');
		await click('[data-layer="basic"]');
		await click('[data-code="3"]');
		await click('[data-code="0"]');
		assert.equal(await value(), "0,5");
		await click('[data-angle="rad"]');
		assert.equal(await value(), "−0,9880316241");
		await click("#theme");
		await page.reload();
		assert.notEqual(
			await page.locator("html").getAttribute("data-theme"),
			colorScheme,
		);
		await click('[data-open="settings"]');
		await click("#complex");
		await page.keyboard.press("Escape");
		await input.fill("sqrt(-4)");
		assert.equal(await value(), "2i");
		await click("#clear");
		await click("#erase");
		assert.equal(await page.locator(".row").count(), 1);
		await click("#undo");
		assert.equal(await page.locator(".row").count(), 6);
		await input.fill("2+");
		await input.press("Enter");
		assert.ok(await page.locator(".row:nth-child(6) .error").textContent());

		await click("#clear");
		await click("#erase");
		await input.fill("a=5");
		await input.press("Enter");
		await click(".row:first-child .value");
		assert.equal(await input.inputValue(), "#1");
		await input.press("End");
		await page.keyboard.type("*2");
		assert.equal(await value(), "10");
		await click(".row:first-child .formula");
		await input.fill("a=9");
		assert.equal(
			await page.locator(".row:last-child .value").textContent(),
			"18",
		);
		await click(".row:first-child .remove");
		assert.match(await page.locator(".error").textContent(), /gelöscht/);
		await click("#undo");
		assert.equal(
			await page.locator(".row:last-child .value").textContent(),
			"18",
		);
		await click('[data-layer="letters"]');
		await click('[data-code="shift"]');
		await click('[data-code="Q"]');
		assert.match(await input.inputValue(), /Q/);
		await click('[data-open="settings"]');
		await click('[data-theme-choice="auto"]');
		assert.equal(
			await page.locator("html").getAttribute("data-theme"),
			colorScheme,
		);
		if (width < 500)
			assert.equal(
				await page.evaluate(() => document.getAnimations().length),
				0,
			);
		await page.close();
	}
	assert.deepEqual(errors, []);
	console.log("Smoke-Test bestanden.");
} finally {
	await browser?.close();
	server.close();
}
