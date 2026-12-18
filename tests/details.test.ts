import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/engine.ts";
import { insert } from "../src/keypad.ts";

test("MathML für Brüche, Potenzen, Wurzeln und Dezimalkommas", () => {
	const rows = evaluate(["1.5/2", "2^3", "sqrt(4)", "root(3;8)"], "deg", false);
	assert.match(rows[0].math ?? "", /<mfrac>/);
	assert.match(rows[0].math ?? "", /<mn>1,5<\/mn>/);
	assert.match(rows[1].math ?? "", /<msup>/);
	assert.match(rows[2].math ?? "", /<msqrt>/);
	assert.match(rows[3].math ?? "", /<mroot>/);
});

test("Ungültige und überlange Eingaben bleiben isoliert", () => {
	const rows = evaluate(
		[
			"2",
			"<img src=x>",
			`${"(".repeat(300)}1`,
			"1".repeat(4097),
			Array(513).fill("1").join("+"),
			"ans*6",
		],
		"deg",
		false,
	);
	assert.match(rows[1].math ?? "", /&lt;img src=x&gt;/);
	assert.doesNotMatch(rows[1].math ?? "", /<img/);
	for (const row of rows.slice(1, -1)) {
		assert.ok(row.error);
		assert.equal(row.value, undefined);
	}
	assert.equal(rows.at(-1)?.value, "12");
});

test("Vorlagen setzen den Cursor in die Klammer und umfassen eine Auswahl", () => {
	assert.deepEqual(insert("sin", "", 0, 0), { text: "sin()", caret: 4 });
	assert.deepEqual(insert("sqrt", "2+3", 0, 3), {
		text: "sqrt(2+3)",
		caret: 9,
	});
	assert.deepEqual(insert(")", "sin(30)", 6, 6), { text: "sin(30)", caret: 7 });
	assert.deepEqual(insert("^2", "2+3", 0, 3), { text: "(2+3)^2", caret: 7 });
});

test("Bruchvorlagen unterscheiden vorhandene Zahl, Auswahl und leere Eingabe", () => {
	assert.deepEqual(insert("frac", "", 0, 0), { text: "()/()", caret: 1 });
	assert.deepEqual(insert("frac", "12", 2, 2), { text: "12/()", caret: 4 });
	assert.deepEqual(insert("frac", "3+4", 0, 3), { text: "(3+4)/()", caret: 7 });
});

test("Rücktaste und Eingabe berücksichtigen den markierten Text", () => {
	assert.deepEqual(insert("back", "()", 1, 1), { text: "", caret: 0 });
	assert.deepEqual(insert("back", "123", 1, 3), { text: "1", caret: 1 });
	assert.deepEqual(insert("6", "123", 0, 2), { text: "63", caret: 1 });
});
