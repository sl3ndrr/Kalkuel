import assert from "node:assert/strict";
import { test } from "node:test";
import { type Angle, evaluate } from "../src/engine.ts";

const run = (line: string, angle: Angle = "deg") =>
	evaluate([line], angle, false)[0];
const values = (...lines: string[]) =>
	evaluate(lines, "deg", false).map((row) => row.value);
const near = (line: string, expected: number, angle: Angle = "deg") => {
	const result = run(line, angle);
	const number = Number(result.value?.replaceAll("−", "-").replace(",", "."));
	assert.ok(Math.abs(number - expected) < 1e-8, `${line}: ${result.value}`);
};

test("arithmetic precedence, associativity and operator aliases", () => {
	assert.deepEqual(values("1+3*4", "(2+3)*4", "(2+3", "10-3-2", "20/5/2"), [
		"13",
		"20",
		"5",
		"5",
		"2",
	]);
	assert.deepEqual(values("-2^2", "(-2)^2", "2^-2", "2^3^2", "2**3", "2^3!"), [
		"−4",
		"4",
		"0,25",
		"512",
		"8",
		"64",
	]);
	assert.equal(run("0^0").value, "1");
	assert.deepEqual(values("3(2+1)", "6×4÷2−3·2", "3²+2³", "√9+3", "100*7%"), [
		"9",
		"6",
		"17",
		"6",
		"7",
	]);
});

test("German decimal input and ungrouped numeric values", () => {
	assert.deepEqual(
		values("0,1+0.2", "1,5+2.5", ",5+.25", "1.234", "1000+234,56"),
		["0,3", "4", "0,75", "1234", "1234,56"],
	);
	assert.equal(run("1.234,56").value, "1234,56");
	assert.equal(run("1.234.567,8").value, "1234567,8");
	assert.equal(run("1\u202f234\u202f567,8").value, "1234567,8");
	assert.equal(run("1\u00a0234,56").value, "1234,56");
	assert.equal(run("0.123").value, "0,123");
	assert.equal(run("1.2345").value, "1,2345");
	for (const expression of ["1,5,6", "1.23,56", "1 234"]) {
		const result = run(expression);
		assert.ok(result.error, expression);
		assert.equal(result.value, undefined, expression);
	}
});

test("rounding and scientific notation across display boundaries", () => {
	assert.deepEqual(values("round(12,345;2)", "round(1234,56;-2)"), [
		"12,35",
		"1200",
	]);
	assert.equal(run("round(-1.5)").value, "−1");
	assert.deepEqual(values("2,5e−3+0,0075", "1e-10", "1e-11"), [
		"0,01",
		"0,0000000001",
		"1e−11",
	]);
	assert.deepEqual(values("999999999999999", "1e15", "-1,25E+16"), [
		"999999999999999",
		"1000000000000000",
		"−12500000000000000",
	]);
	const scientific = run("-2,5e-12").value;
	assert.equal(scientific, "−2,5e−12");
	assert.equal(run(scientific).value, scientific);
});

test("fractions and literal recognition", () => {
	assert.deepEqual(run("1/3").fraction, ["1", "3"]);
	assert.deepEqual(run("-2/3").fraction, ["−2", "3"]);
	assert.deepEqual(run("2/4").fraction, ["1", "2"]);
	assert.equal(run("12/3").fraction, undefined);
	assert.equal(run("1/0").fraction, undefined);
	assert.equal(run("42").literal, true);
	assert.equal(run("-42").literal, true);
	assert.equal(run("1+41").literal, false);
});

test("angle modes and elementary functions", () => {
	near("sin(30)", 0.5);
	near("cos(60)", 0.5);
	near("tan(45)", 1);
	near("sin(30)", -0.9880316241, "rad");
	near("sin(pi/2)", 1, "rad");
	near("sin(30°)", 0.5, "rad");
	near("sqrt(9)", 3);
	near("root(3;8)", 2);
	near("root(3;-8)", -2);
	near("abs(-4)", 4);
	near("asin(1)", 90);
	near("acos(1)", 0);
	near("atan(1)", 45);
	near("exp(0)", 1);
	near("round(2,4)", 2);
	near("ln(1)", 0);
	near("log(100)", 2);
	near("log(8;2)", 3);
});

test("statistics, list arguments and combinatorics", () => {
	near("0!", 1);
	near("5!", 120);
	near("50%", 0.5);
	near("mean(1;2;3)", 2);
	near("mean([1,5; 2,5])", 2);
	near("stdev(1;2;3)", 1);
	near("stdevp(1;2;3)", Math.sqrt(2 / 3));
	near("nPr(5;2)", 20);
	near("nCr(5;2)", 10);
	near("2*5 nCr 2", 20);
});

test("relative percentages compound according to the existing convention", () => {
	assert.deepEqual(values("100+10%+10%", "50%+50%"), ["121", "0,75"]);
});

test("mathematical limits and complex arithmetic", () => {
	for (const expression of [
		"1/0",
		"sqrt(-4)",
		"tan(90)",
		"(-1)!",
		"(1/2)!",
		"(-8)^(1/3)",
		"nCr(3;4)",
		"root(0;8)",
		"log(8;1)",
		"stdev(1)",
		"round(1;0,5)",
	]) {
		const result = run(expression);
		assert.equal(result.error, undefined, expression);
		assert.equal(result.value, "undefiniert", expression);
	}
	const rows = evaluate(
		["sqrt(-4)", "i*i", "i^2", "1/(1+i)", "sin(pi/2)"],
		"deg",
		true,
	);
	assert.deepEqual(
		rows.map((row) => row.value),
		["2i", "−1", "−1", "0,5 − 0,5i", "1"],
	);
	assert.ok(run("i").error);
	assert.equal(evaluate(["i!"], "rad", true)[0].value, "undefiniert");
});

test("assignments, lists and references are evaluated in sheet order", () => {
	assert.deepEqual(
		values("a'=2", "2a'", "a=5", "a*2", "ans+1", "#3+1", "a=a+2", "a"),
		["2", "4", "5", "10", "11", "6", "7", "7"],
	);
	assert.deepEqual(values("data=[1,5; 2,5]", "mean(data)"), [
		"[1,5; 2,5]",
		"2",
	]);
	assert.ok(run("a").error);
	assert.ok(run("pi=3").error);
});

test("empty and erroneous rows leave ans and prior assignments intact", () => {
	const rows = evaluate(
		["a=5", " ", "2+", "a=unknown", "ans+1", "#2", "#3", "#9", "a+ans"],
		"deg",
		false,
	);
	assert.equal(rows[1].error, undefined);
	assert.equal(rows[4].value, "6");
	assert.equal(rows.at(-1)?.value, "11");
	for (const index of [2, 3, 5, 6, 7]) {
		assert.ok(rows[index].error, `row ${index + 1}`);
		assert.equal(rows[index].value, undefined);
	}
	assert.ok(run("ans").error);
});

test("incomplete and malformed expressions are distinguished", () => {
	for (const expression of ["2+", "sin()", "root(3)", "#"]) {
		const result = run(expression);
		assert.ok(result.error, expression);
		assert.equal(result.incomplete, true, expression);
		assert.equal(result.value, undefined, expression);
	}
	for (const expression of ["*2", "sqrt(;)", "2*/3", "sqrt(1;2)"]) {
		const result = run(expression);
		assert.ok(result.error, expression);
		assert.ok(!result.incomplete, expression);
		assert.equal(result.value, undefined, expression);
	}
});
