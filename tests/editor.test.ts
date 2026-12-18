import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/engine.ts";
import {
	caretPositions,
	editExpression,
	expressionLayout,
	fractions,
	moveCaret,
	normalizeFractions,
} from "../src/editor-model.ts";
import { Sheet } from "../src/sheet.ts";

function value(text: string) {
	return evaluate([text], "deg", false)[0].value;
}

test("slash takes the preceding expression and the caret moves into and out of its denominator", () => {
	const entered = editExpression("/", "3+4", 3);
	assert.equal(entered.text, "((3+4)/())");
	assert.equal(entered.caret, 8);
	const populated = editExpression("2", entered.text, entered.caret);
	assert.equal(populated.text, "((3+4)/(2))");
	assert.equal(value(populated.text), "3,5");
	const edited = editExpression("+", populated.text, populated.caret);
	const denominator = editExpression("3", edited.text, edited.caret);
	assert.equal(value(denominator.text), "1,4");
	const outside = moveCaret(
		denominator.text,
		denominator.caret,
		denominator.caret,
		"right",
	);
	assert.equal(outside, denominator.text.length);
	const next = editExpression("+", denominator.text, outside);
	assert.equal(value(editExpression("5", next.text, next.caret).text), "6,4");
});

test("fraction key, empty slots, selected numerator, and nested navigation share the same model", () => {
	const empty = editExpression("frac", "", 0);
	assert.equal(empty.text, "(()/())");
	assert.equal(empty.caret, 2);
	assert.deepEqual(caretPositions(empty.text), [0, 2, 5, 7]);
	const first = editExpression("4", empty.text, empty.caret);
	const next = moveCaret(first.text, first.caret, first.caret, "down");
	assert.equal(next, 6);
	const inner = editExpression("/", first.text, next);
	assert.equal(fractions(expressionLayout(inner.text)).length, 2);
	const selected = editExpression("frac", "7+3+8", 2, 5);
	assert.equal(selected.text, "7+((3+8)/())");
});

test("an existing fraction can be parenthesized from either side and then raised to a power", () => {
	const fraction = normalizeFractions("1/2").text;
	for (const [key, caret] of [
		["(", 0],
		["(", fraction.length],
		[")", fraction.length],
	] as const) {
		const wrapped = editExpression(key, fraction, caret);
		assert.equal(wrapped.text, `(${fraction})`);
		assert.equal(
			value(editExpression("^2", wrapped.text, wrapped.caret).text),
			"0,25",
		);
	}
	const power = editExpression("^2", fraction, fraction.length);
	assert.equal(value(power.text), "0,25");
});

test("fraction insertion respects an exponent group and its closing parenthesis", () => {
	for (const flyOut of [false, true]) {
		let state = { text: "", caret: 0 };
		for (const key of "(-8)^(1/3")
			state = editExpression(key, state.text, state.caret);
		if (flyOut)
			state.caret =
				moveCaret(state.text, state.caret, state.caret, "right") ?? state.caret;
		state = editExpression(")", state.text, state.caret);
		assert.equal(state.text, "(-8)^(((1)/(3)))");
		assert.equal(state.caret, state.text.length);
		assert.equal(value(state.text), value("(-8)^(1/3)"));
	}
});

test("legacy and pasted divisions retain precedence and normalize only once", () => {
	for (const original of [
		"1/2+3",
		"sin((2)/(3))",
		"sqrt((1)/(9))",
		"root(2;1/9)",
		"1/(2+3",
		"1/2/3",
		"(1/2)^2",
		"1/(2/3)",
		"2*3/4",
		"1/2(3+4)",
		"1/2*3",
	]) {
		const normalized = normalizeFractions(original).text;
		assert.equal(normalizeFractions(normalized).text, normalized, original);
		assert.equal(value(normalized), value(original), original);
		assert.ok(
			fractions(expressionLayout(normalized)).every((part) => part.canonical),
			original,
		);
	}
	assert.equal(normalizeFractions("1/2 3").text, "1/2 3");
	const long = Array(450).fill("1/2").join("+");
	assert.equal(normalizeFractions(long).text, long);
});

test("backspace unwraps an empty denominator and selection cannot delete half a fraction wrapper", () => {
	const fraction = editExpression("/", "12+3", 4);
	assert.deepEqual(editExpression("back", fraction.text, fraction.caret), {
		text: "12+3",
		caret: 4,
	});
	const completed = editExpression("2", fraction.text, fraction.caret);
	const part = fractions(expressionLayout(completed.text))[0];
	assert.deepEqual(
		editExpression(
			"delete",
			completed.text,
			part.numerator.to,
			part.denominator.from,
		),
		{ text: "", caret: 0 },
	);
});

test("undo and redo recover the cursor inside a fraction", () => {
	const sheet = new Sheet(["8"]);
	sheet.rememberCursor(1);
	const fraction = editExpression("/", "8", 1);
	sheet.edit(fraction.text);
	sheet.rememberCursor(fraction.caret);
	const filled = editExpression("2", fraction.text, fraction.caret);
	sheet.edit(filled.text);
	sheet.rememberCursor(filled.caret);
	sheet.undo();
	assert.equal(sheet.lines[0].text, fraction.text);
	assert.equal(sheet.lines[0].cursor, fraction.caret);
	sheet.redo();
	assert.equal(sheet.lines[0].text, filled.text);
	assert.equal(sheet.lines[0].cursor, filled.caret);
});
