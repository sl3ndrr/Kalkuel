import { readFile, readdir, access } from "node:fs/promises";
import { strict as assert } from "node:assert";
import { posix } from "node:path";

const files = await readdir("dist", { recursive: true });
for (const file of files) {
	assert.ok(
		/^(assets([/\\][^/\\]+\.(js|woff2|css|svg))?|index\.html|icon\.svg|licenses\.txt)$/.test(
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
		const base = new URL(
			file.replaceAll("\\", "/"),
			"https://example.github.io/rechner/",
		);
		const target = new URL(url, base);
		assert.ok(
			target.href.startsWith("https://example.github.io/rechner/"),
			`Externer oder absoluter Pfad ${url}`,
		);
		await access(posix.join("dist", target.pathname.slice("/rechner/".length)));
	}
}
console.log("Build-Inhalt und Assetpfade unter /rechner/ geprüft.");
