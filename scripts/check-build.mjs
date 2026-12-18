import { readFile, readdir, access } from "node:fs/promises";
import { strict as assert } from "node:assert";
import { posix } from "node:path";

const pages = new URL("https://sl3ndrr.github.io/Kalkuel/");
const files = await readdir("dist", { recursive: true });
assert.ok(files.includes("index.html"), "dist/index.html fehlt");
for (const file of files) {
	assert.ok(
		/^(assets([/\\][^/\\]+\.(js|woff2|css|svg|png))?|index\.html|icon\.svg|licenses\.txt)$/.test(
			file,
		),
		`Unerwartete Build-Datei ${file}`,
	);
	if (!/\.(css|html)$/.test(file)) continue;
	const source = await readFile(`dist/${file}`, "utf8");
	const paths = file.endsWith("html")
		? /(?:src|href)="([^"]+)"/g
		: /url\(["']?([^)"']+)/g;
	for (const [, url] of source.matchAll(paths)) {
		if (url.startsWith("data:")) continue;
		const base = new URL(file.replaceAll("\\", "/"), pages);
		const target = new URL(url, base);
		assert.ok(
			!url.startsWith("/") && target.href.startsWith(pages.href),
			`Externer oder absoluter Pfad ${url}`,
		);
		await access(
			posix.join("dist", target.pathname.slice(pages.pathname.length)),
		);
	}
}
console.log("Build-Inhalt und Assetpfade unter /Kalkuel/ geprüft.");
