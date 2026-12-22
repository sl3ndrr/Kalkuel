import assert from "node:assert/strict";
import test from "node:test";
import { evaluate } from "../src/engine.ts";
import { Sheet } from "../src/sheet.ts";

test("initialises a sheet and navigates its rows without recording history", () => {
	const sheet = new Sheet(["2", "3", "ans"]);
	assert.equal(sheet.active, 0);
	assert.deepEqual(
		sheet.lines.map((line) => line.text),
		["2", "3", "ans"],
	);
	assert.equal(new Set(sheet.lines.map((line) => line.id)).size, 3);

	sheet.focus(2);
	sheet.focus(3);
	sheet.focus(-1);
	sheet.focus(1.5);
	assert.equal(sheet.active, 2);
	assert.equal(sheet.canUndo, false);
	assert.equal(sheet.canRedo, false);

	assert.equal(new Sheet([]).lines.length, 1);
	assert.equal(new Sheet().lines[0].text, "");
});

test("each input edit can be undone and redone; a new edit discards redo", () => {
	const sheet = new Sheet();
	sheet.edit("1");
	sheet.edit("12");
	sheet.edit("123");

	sheet.undo();
	assert.equal(sheet.lines[0].text, "12");
	sheet.undo();
	assert.equal(sheet.lines[0].text, "1");
	sheet.redo();
	assert.equal(sheet.lines[0].text, "12");

	sheet.edit("12");
	assert.equal(sheet.canRedo, true);
	sheet.edit("125");
	assert.equal(sheet.canRedo, false);
	sheet.redo();
	assert.equal(sheet.lines[0].text, "125");
});

test("duplicating a line takes just one undo step", () => {
	const sheet = new Sheet(["2/3", "#1*7"]);
	sheet.enter(sheet.lines[0].text);
	assert.deepEqual(
		sheet.lines.map((line) => line.text),
		["2/3", "2/3", "#1*7"],
	);
	sheet.undo();
	assert.deepEqual(
		sheet.lines.map((line) => line.text),
		["2/3", "#1*7"],
	);
	assert.equal(sheet.canUndo, false);
});

test("insertion follows focus, retains existing row IDs and shifts references", () => {
	const sheet = new Sheet(["5", "7", "#1 + #2", "#2 + #3 + ans + #0"]);
	const original = sheet.lines.map((line) => ({ ...line }));
	sheet.focus(1);
	sheet.enter();

	assert.equal(sheet.active, 2);
	const inserted = sheet.lines[2].id;
	assert.equal(sheet.lines[2].text, "");
	assert.deepEqual(
		sheet.lines.filter((line) => line.id !== inserted).map((line) => line.id),
		original.map((line) => line.id),
	);
	assert.deepEqual(
		sheet.lines.map((line) => line.text),
		["5", "7", "", "#1 + #2", "#2 + #4 + ans + #0"],
	);
	sheet.undo();
	assert.equal(sheet.active, 1);
	assert.deepEqual(sheet.lines, original);
	sheet.redo();
	assert.equal(sheet.lines[2].id, inserted);
	assert.equal(sheet.active, 2);
	assert.equal(sheet.lines[4].text, "#2 + #4 + ans + #0");
});

test("removal keeps the focused row and makes references to deleted rows invalid", () => {
	const sheet = new Sheet(["2", "4", "#1 + #2", "#2 + #3 + #0"]);
	const original = sheet.lines.map((line) => ({ ...line }));
	const focusedId = sheet.lines[3].id;
	sheet.focus(3);
	sheet.remove(1);

	assert.equal(sheet.active, 2);
	assert.equal(sheet.lines[sheet.active].id, focusedId);
	assert.deepEqual(
		sheet.lines.map((line) => line.text),
		["2", "#1 + #0", "#0 + #2 + #0"],
	);
	sheet.undo();
	assert.deepEqual(sheet.lines, original);
	assert.equal(sheet.active, 3);
	sheet.redo();
	assert.equal(sheet.lines[sheet.active].id, focusedId);
	assert.equal(sheet.lines[2].text, "#0 + #2 + #0");
});

test("multi-digit references remain attached to their target rows", () => {
	const sheet = new Sheet([
		...Array.from({ length: 10 }, (_, index) => String(index)),
		"#10 + #1 + #01 + #0002 + #0",
	]);
	sheet.remove(0);
	assert.equal(sheet.lines[9].text, "#9 + #0 + #0 + #1 + #0");
	sheet.focus(0);
	sheet.enter();
	assert.equal(sheet.lines[10].text, "#10 + #0 + #0 + #1 + #0");
});

test("edits and structural changes recalculate references without display rounding", () => {
	const sheet = new Sheet(["1/3", "ans*3", "#1*6", "2*8"]);
	const run = () =>
		evaluate(
			sheet.lines.map((line) => line.text),
			"deg",
			false,
		);
	const values = () => run().map((row) => row.value);
	assert.deepEqual(values(), ["0,3333333333", "1", "2", "16"]);
	sheet.edit("2/3");
	assert.deepEqual(values(), ["0,6666666667", "2", "4", "16"]);
	sheet.enter();
	assert.deepEqual(values(), ["0,6666666667", undefined, "2", "4", "16"]);
	sheet.remove(0);
	const rows = run();
	assert.deepEqual(
		rows.map((row) => row.value),
		[undefined, undefined, undefined, "16"],
	);
	assert.ok(rows[1].error && rows[2].error);
	sheet.undo();
	assert.deepEqual(values(), ["0,6666666667", undefined, "2", "4", "16"]);
});

test("deleting the active row focuses a neighbour and always leaves a row", () => {
	const sheet = new Sheet(["1", "2", "3"]);
	sheet.focus(1);
	sheet.remove(1);
	assert.equal(sheet.active, 1);
	assert.equal(sheet.lines[sheet.active].text, "3");
	sheet.remove(1);
	assert.equal(sheet.active, 0);
	assert.equal(sheet.lines[sheet.active].text, "1");
	sheet.remove(0);
	assert.equal(sheet.lines.length, 1);
	assert.equal(sheet.active, 0);
	assert.equal(sheet.lines[0].text, "");
	sheet.undo();
	assert.equal(sheet.lines[0].text, "1");
});

test("fraction toggles and clearing take part in history", () => {
	const sheet = new Sheet(["1/3", "#1"]);
	sheet.focus(1);
	sheet.toggle(0);
	assert.equal(sheet.active, 1);
	assert.equal(sheet.lines[0].fraction, true);
	const previous = sheet.lines.map((line) => ({ ...line }));

	sheet.clear();
	assert.equal(sheet.active, 0);
	assert.equal(sheet.lines.length, 1);
	assert.equal(sheet.lines[0].text, "");
	assert.equal(sheet.lines[0].fraction, false);
	sheet.undo();
	assert.deepEqual(sheet.lines, previous);
	assert.equal(sheet.active, 1);
	sheet.undo();
	assert.equal(sheet.lines[0].fraction, false);
	sheet.redo();
	assert.equal(sheet.lines[0].fraction, true);
	sheet.redo();
	assert.equal(sheet.lines[0].text, "");
});

test("no-op changes preserve redo and invalid row indices do not alter history", () => {
	const sheet = new Sheet();
	sheet.edit("3");
	sheet.undo();
	sheet.clear();
	sheet.remove(0);
	sheet.remove(1);
	sheet.toggle(-1);
	sheet.focus(1);
	assert.equal(sheet.canUndo, false);
	assert.equal(sheet.canRedo, true);
	sheet.redo();
	assert.equal(sheet.lines[0].text, "3");
});

test("history is bounded and new row IDs remain unique after undo", () => {
	const sheet = new Sheet();
	for (let index = 0; index < 150; index++) {
		sheet.edit(String(index));
	}
	let undone = 0;
	while (sheet.canUndo) {
		sheet.undo();
		undone++;
	}
	assert.equal(undone, 100);
	sheet.enter();
	const firstId = sheet.lines[1].id;
	sheet.undo();
	sheet.enter();
	assert.notEqual(sheet.lines[1].id, firstId);
	assert.equal(sheet.canRedo, false);
});

test("multiline paste inserts separate rows, shifts existing references and is one undo step", () => {
	const sheet = new Sheet(["", "#1", "#2"]);
	sheet.pasteLines(["3,5*2", "1/4"], 0, 0);
	assert.deepEqual(
		sheet.lines.map((line) => line.text),
		["3,5*2", "1/4", "#1", "#3"],
	);
	assert.deepEqual(
		evaluate(
			sheet.lines.map((line) => line.text),
			"deg",
			false,
		)
			.slice(0, 2)
			.map((row) => row.value),
		["7", "0,25"],
	);
	assert.equal(sheet.active, 1);
	assert.equal(sheet.lines[1].cursor, 3);
	sheet.undo();
	assert.deepEqual(
		sheet.lines.map((line) => line.text),
		["", "#1", "#2"],
	);
	sheet.redo();
	assert.equal(sheet.lines[1].text, "1/4");
});
