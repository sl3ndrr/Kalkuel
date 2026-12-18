import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../src/engine.ts";

const run = (line: string, angle: "deg" | "rad" = "deg", complex = false) =>
	evaluate([line], angle, complex)[0];
const number = (value?: string) =>
	Number(value?.replace(/−/g, "-").replace(",", "."));
const near = (
	line: string,
	expected: number,
	angle: "deg" | "rad" = "deg",
	complex = false,
) => {
	const result = run(line, angle, complex);
	assert.ok(result.value !== undefined, `${line}: ${JSON.stringify(result)}`);
	assert.ok(
		Math.abs(number(result.value) - expected) < 1e-8,
		`${line}: ${result.value} != ${expected}`,
	);
};

test("arithmetic, formatting, fractions and division by zero", () => {
	near("1+3*4", 13);
	const third = run("1/3");
	assert.equal(third.value, "0,3333333333");
	assert.deepEqual(third.fraction, ["1", "3"]);
	assert.equal(run("1/0").value, "undefiniert");
	near("(2+3)*4", 20);
	near("(2+3", 5);
	near("1,5 + 2.5", 4);
	assert.equal(run("42").literal, true);
});

test("angle modes and elementary functions", () => {
	near("sin(30)", 0.5);
	near("sin(30)", -0.9880316241, "rad");
	near("sin(pi/2)", 1, "rad");
	near("sqrt(9)", 3);
	near("root(3;8)", 2);
	near("abs(-4)", 4);
	near("asin(1)", 90);
	near("acos(1)", 0);
	near("atan(1)", 45);
	near("exp(0)", 1);
	near("round(2,4)", 2);
	near("ln(1)", 0);
	near("log(100)", 2);
});

test("operators, statistics and combinatorics", () => {
	near("2^3", 8);
	near("2**3", 8);
	near("5!", 120);
	near("50%", 0.5);
	near("mean(1;2;3)", 2);
	near("stdev(1;2;3)", 1);
	near("stdevp(1;2;3)", Math.sqrt(2 / 3));
	near("nPr(5;2)", 20);
	near("nCr(5;2)", 10);
	near("i^2", -1, "deg", true);
});

test("assignments, previous answer and references", () => {
	const results = evaluate(["a=5", "a*2", "ans+1", "#1+1"], "deg", false);
	assert.equal(number(results[0].value), 5);
	assert.equal(number(results[1].value), 10);
	assert.equal(number(results[2].value), 11);
	assert.equal(number(results[3].value), 6);
});

test("incomplete and malformed expressions are reported", () => {
	assert.equal(run("2+").incomplete, true);
	for (const expression of ["*2", "sqrt(;)", "2*/3"]) {
		const result = run(expression);
		assert.ok(
			result.error || result.incomplete,
			`${expression}: ${JSON.stringify(result)}`,
		);
	}
});
