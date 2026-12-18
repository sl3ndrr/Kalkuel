import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/engine.ts";
import { insert } from "../src/keypad.ts";
import { Sheet } from "../src/sheet.ts";

const values = (...lines: string[]) =>
	evaluate(lines, "deg", false).map((row) => row.value);

test("Dezimalzeichen, Rundung und Exponentialschreibweise", () => {
	assert.deepEqual(
		values("0,1+0.2", "1e-11", "1e16", "round(12,345;2)", "100*7%", "1,5,6"),
		["0,3", "1e−11", "1e+16", "12,35", "7", undefined],
	);
	assert.deepEqual(values("mean([1,5; 2,5])", "log(8;2)", "root(3;-8)"), [
		"2",
		"3",
		"−2",
	]);
});
test("Grenzen bei reellen und komplexen Zahlen", () => {
	assert.deepEqual(
		values("sqrt(-4)", "tan(90)", "(-1)!", "171!", "nCr(3;4)", "root(0;8)"),
		Array(6).fill("undefiniert"),
	);
	const rows = evaluate(
		["sqrt(-4)", "i*i", "1/(1+i)", "sin(pi/2)"],
		"deg",
		true,
	);
	assert.deepEqual(
		rows.map((r) => r.value),
		["2i", "−1", "0,5 − 0,5i", "1"],
	);
});
test("Priorität, Winkel, implizite Multiplikation und Variablen", () => {
	assert.deepEqual(
		values("-2^2", "2^3^2", "3(2+1)", "a'=2", "2a'", "a=5", "a=a+2", "a"),
		["−4", "512", "9", "2", "4", "5", "7", "7"],
	);
	assert.equal(evaluate(["sin(30°)"], "rad", false)[0].value, "0,5");
});
test("Die Darstellung rundet, verknüpfte Zeilen nutzen den ursprünglichen Wert", () => {
	const s = new Sheet(["1/3", "ans*3", "#1*6"]);
	const run = () => values(...s.lines.map((l) => l.text));
	assert.deepEqual(run(), ["0,3333333333", "1", "2"]);
	s.edit("2/3");
	assert.deepEqual(run(), ["0,6666666667", "2", "4"]);
	s.remove(0);
	assert.deepEqual(run(), [undefined, undefined]);
	s.undo();
	assert.deepEqual(run(), ["0,6666666667", "2", "4"]);
});
test("Ungültige Eingaben bleiben isoliert, auch bei tiefer Schachtelung", () => {
	const rows = evaluate(
		[
			"2",
			"2+",
			"ans+3",
			"<img src=x>",
			`${"(".repeat(300)}1`,
			"1".repeat(4097),
			"2*6",
		],
		"deg",
		false,
	);
	assert.ok(rows[1].incomplete && rows[1].error);
	assert.equal(rows[2].value, "5");
	assert.ok(!rows[3].math?.includes("<img"));
	assert.ok(rows[4].error && rows[5].error);
	assert.equal(rows[6].value, "12");
});
test("Vorlagen setzen den Cursor in die Klammer und umfassen eine Auswahl", () => {
	assert.deepEqual(insert("sin", "", 0, 0), { text: "sin()", caret: 4 });
	assert.deepEqual(insert(")", "sin(30)", 6, 6), { text: "sin(30)", caret: 7 });
	assert.deepEqual(insert("sqrt", "2+3", 0, 3), {
		text: "sqrt(2+3)",
		caret: 9,
	});
	assert.deepEqual(insert("frac", "", 0, 0), { text: "()/()", caret: 1 });
	assert.deepEqual(insert("back", "()", 1, 1), { text: "", caret: 0 });
});
