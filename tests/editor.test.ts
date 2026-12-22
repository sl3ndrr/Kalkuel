import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/engine.ts";
import {
	caretPositions,
	editExpression,
	expressionLayout,
	fractions,
	moveCaret,
	moveBlockCaret,
	normalizeExpression,
} from "../src/editor-model.ts";
import { Sheet } from "../src/sheet.ts";

function value(text: string) {
	return evaluate([text], "deg", false)[0].value;
}

test("slash takes the preceding term and the caret moves into and out of its denominator", () => {
	const entered = editExpression("/", "3+4", 3);
	assert.equal(entered.text, "3+((4)/())");
	assert.equal(entered.caret, 8);
	const populated = editExpression("2", entered.text, entered.caret);
	assert.equal(populated.text, "3+((4)/(2))");
	assert.equal(value(populated.text), "5");
	const edited = editExpression("+", populated.text, populated.caret);
	const denominator = editExpression("3", edited.text, edited.caret);
	assert.equal(value(denominator.text), "3,8");
	const outside = moveCaret(
		denominator.text,
		denominator.caret,
		denominator.caret,
		"right",
	);
	assert.equal(outside, denominator.text.length);
	const next = editExpression("+", denominator.text, outside);
	assert.equal(value(editExpression("5", next.text, next.caret).text), "8,8");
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
	const fraction = normalizeExpression("1/2").text;
	for (const [key, caret] of [
		["(", 0],
		["(", fraction.length],
		[")", fraction.length],
	] as const) {
		const wrapped = editExpression(key, fraction, caret);
		assert.equal(wrapped.text, `(${fraction})`);
		assert.equal(
			value(editExpression("^2", wrapped.text, wrapped.text.length).text),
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
		const normalized = normalizeExpression(original).text;
		assert.equal(normalizeExpression(normalized).text, normalized, original);
		assert.equal(value(normalized), value(original), original);
		assert.ok(
			fractions(expressionLayout(normalized)).every((part) => part.canonical),
			original,
		);
	}
	assert.equal(normalizeExpression("1/2 3").text, "1/2 3");
	const long = Array(450).fill("1/2").join("+");
	assert.equal(normalizeExpression(long).text, long);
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
		{ text: "12+", caret: 3 },
	);
});

function type(keys: Iterable<string>, state = { text: "", caret: 0 }) {
	for (const key of keys) state = editExpression(key, state.text, state.caret);
	return state;
}

test("fraction keys collect the last signed term including implicit products", () => {
	for (const key of ["/", "÷", "frac"]) {
		for (const [prefix, expected] of [
			["1+2", "1+((2)/())"],
			["2*3", "2*((3)/())"],
			["2×3", "2×((3)/())"],
			["2·3", "2·((3)/())"],
			["2−3", "2−((3)/())"],
			["2*-3", "2*((-3)/())"],
			["-2π", "((-2π)/())"],
			["sin(3)", "((sin(3))/())"],
			["x=2^3", "x=((2^(3))/())"],
			["root(2;3)", "((root(2;3))/())"],
			["2e-3", "((2e-3)/())"],
		]) {
			assert.equal(
				editExpression(key, prefix, prefix.length).text,
				expected,
				prefix,
			);
		}
	}
	assert.equal(value(type("1+2/3").text), "1,6666666667");
	assert.equal(value(type("2*3/4").text), "1,5");
	assert.equal(value(type("1/2+1").text), "0,3333333333");
});

test("power blocks distinguish the end of the exponent from the outside", () => {
	const power = type("2^3");
	assert.deepEqual(power, { text: "2^(3)", caret: 4 });
	assert.deepEqual(caretPositions(power.text), [0, 1, 3, 4, 5]);
	const right = moveCaret(power.text, power.caret, power.caret, "right");
	assert.equal(right, power.text.length);
	assert.equal(value(type("4", { ...power, caret: right ?? 0 }).text), "32");
	assert.equal(value(type("2^3+1").text), "9");
	assert.equal(value(type("2^-1+1").text), "1,5");
	assert.equal(value(type("2^1/2").text), "1,4142135624");
	assert.deepEqual(type("2^3x"), { text: "2^(3x)", caret: 5 });
	assert.equal(type("2^3=").text, "2^(3)=");
	assert.equal(type(["2", "^", "3", "−", "1"]).text, "2^(3)−1");
	assert.equal(type(["2", "^2"]).text, "2^(2)");
	const outside = { ...power, caret: power.text.length };
	assert.equal(value(type(["^2"], outside).text), "64");
	assert.equal(value(type("!", outside).text), "40320");
});

test("power after a function attaches to that function and puts the caret in the exponent", () => {
	for (const [prefix, suffix] of [
		["e+sin(π)", ""],
		["2+sin(π)", "+4"],
		["2*(3+4)", ""],
		["2+sqrt(9)", ""],
		["2+((1)/(2))", ""],
	]) {
		const power = editExpression("^", prefix + suffix, prefix.length);
		assert.deepEqual(power, {
			text: `${prefix}^()${suffix}`,
			caret: prefix.length + 2,
		});
		assert.ok(caretPositions(power.text).includes(power.caret));
		const filled = type("2", power);
		assert.equal(filled.text, `${prefix}^(2)${suffix}`);
		assert.equal(filled.caret, prefix.length + 3);
	}
	const native = normalizeExpression("e+sin(π)^");
	assert.equal(native.text, "e+sin(π)^()");
	assert.equal(native.start, native.text.length - 1);
	assert.equal(native.end, native.start);
});

test("legacy powers preserve parsing, including postfix operators and associativity", () => {
	for (const original of [
		"2^3^2",
		"2^-3",
		"2^3!",
		"2**3",
		"2^(3)^2",
		"2^3x",
		"2^(1/2)",
		"(2^3)!",
		"2^3%",
		"2^3/4",
	]) {
		const normalized = normalizeExpression(original).text;
		assert.equal(normalizeExpression(normalized).text, normalized, original);
		assert.equal(value(normalized), value(original), original);
		assert.match(normalized, /\^\(/, original);
	}
});

test("autocommands expand complete typed names, with pi as a single character", () => {
	assert.deepEqual(type("sqrt9"), { text: "sqrt(9)", caret: 6 });
	assert.equal(value(type("sqrt9").text), "3");
	assert.deepEqual(type("pi"), { text: "π", caret: 1 });
	assert.deepEqual(type(["back"], type("2pi")), { text: "2", caret: 1 });
	assert.equal(type("2pi/4").text, "((2π)/(4))");
	assert.deepEqual(type("|-3"), { text: "abs(-3)", caret: 6 });
	assert.equal(value(type("|-3").text), "3");
	assert.deepEqual(type("|-3|"), { text: "abs(-3)", caret: 7 });
	assert.equal(type("rapid+asqrt").text, "rapid+asqrt");
});

test("sin followed by a number opens its argument and radical backspace enters the body", () => {
	assert.deepEqual(type("sin30"), { text: "sin(30)", caret: 6 });
	assert.equal(value(type("sin30").text), "0,5");
	for (const source of ["sqrt(9)", "root(2;9)"]) {
		assert.deepEqual(editExpression("back", source, source.length), {
			text: source,
			caret: source.length - 1,
		});
	}
	assert.deepEqual(editExpression("back", "(2+3)", 5), {
		text: "(2+3",
		caret: 4,
	});
});

test("typed periods distinguish grouped thousands from decimal fractions", () => {
	for (const [source, expected] of [
		["1.000+1", "1001"],
		["1.000.000+1", "1000001"],
		["1.5+1", "2,5"],
		[".5+1", "1,5"],
		[",5+1", "1,5"],
		["1.234,56+1", "1235,56"],
	]) {
		assert.equal(value(type(source).text), expected, source);
	}
});

test("opening parenthesis wraps the remainder of the current block or selection", () => {
	assert.deepEqual(editExpression("(", "2+3", 0), { text: "(2+3)", caret: 1 });
	assert.deepEqual(editExpression("(", "2+3", 0, 3), {
		text: "(2+3)",
		caret: 5,
	});
	assert.deepEqual(editExpression("(", "sqrt(2+3)", 5), {
		text: "sqrt((2+3))",
		caret: 6,
	});
	assert.equal(value(type("(2+3)*2").text), "10");
});

test("a closing parenthesis without an opening one wraps the expression to its left", () => {
	for (const [prefix, suffix, expected] of [
		["2+3", "", "(2+3)"],
		["2+3", "*4", "(2+3)*4"],
		["e+sin(π)", "", "(e+sin(π))"],
		["2+((1)/(2))", "", "(2+((1)/(2)))"],
		["2+3^(2)", "", "(2+3^(2))"],
		["x=2+3", "", "x=(2+3)"],
		["[1;2+3", "]", "[1;(2+3)]"],
		["", "", "()"],
		["2+3", ")", "(2+3)"],
	]) {
		assert.deepEqual(editExpression(")", prefix + suffix, prefix.length), {
			text: expected,
			caret: prefix.length + 2,
		});
	}
	assert.deepEqual(type("2+3)*4"), { text: "(2+3)*4", caret: 7 });
	assert.equal(value(type("2+3)*4").text), "20");
});

test("a matching opening parenthesis is closed or passed as usual", () => {
	assert.deepEqual(editExpression(")", "(2+3", 4), {
		text: "(2+3)",
		caret: 5,
	});
	assert.deepEqual(editExpression(")", "(2+3)", 4), {
		text: "(2+3)",
		caret: 5,
	});
	assert.deepEqual(editExpression(")", "sin(π)", 5), {
		text: "sin(π)",
		caret: 6,
	});
	assert.deepEqual(type("2^3)"), { text: "2^(3)", caret: 5 });
});

test("Tab, Shift+Tab, Home and End navigate the innermost block", () => {
	const fraction = type("1/2");
	assert.equal(
		moveBlockCaret(fraction.text, fraction.caret, "next"),
		fraction.text.length,
	);
	assert.equal(moveBlockCaret(fraction.text, fraction.caret, "previous"), 0);
	assert.equal(
		moveBlockCaret(fraction.text, fraction.caret, "home"),
		fraction.caret - 1,
	);
	assert.equal(
		moveBlockCaret(fraction.text, fraction.caret - 1, "end"),
		fraction.caret,
	);
	assert.equal(
		moveBlockCaret(fraction.text, fraction.text.length, "next"),
		undefined,
	);
	assert.equal(moveBlockCaret(fraction.text, fraction.text.length, "home"), 0);
	const power = type("2^1/2");
	const exponentEnd = moveBlockCaret(power.text, power.caret, "next");
	assert.equal(exponentEnd, power.text.length - 1);
	assert.equal(
		moveBlockCaret(power.text, exponentEnd ?? 0, "next"),
		power.text.length,
	);
	assert.equal(moveBlockCaret("sin(3)", 5, "previous"), 0);
	assert.equal(moveBlockCaret("sin(3)", 5, "next"), 6);
	assert.equal(moveBlockCaret("root(2;9)", 7, "home"), 7);
	assert.equal(moveBlockCaret("root(2;9)", 5, "end"), 6);
	assert.equal(moveCaret("sqrt(9)", 5, 5, "left"), 0);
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
