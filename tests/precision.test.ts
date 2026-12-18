import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate, type Angle } from "../src/engine.ts";

const run = (expression: string, angle: Angle = "deg", complex = false) =>
	evaluate([expression], angle, complex)[0];
const values = (...lines: string[]) =>
	evaluate(lines, "deg", false).map((row) => row.value);

test("decimal literals and rational operations stay exact through row references", () => {
	assert.deepEqual(
		values(
			"0,1+0,2-0,3",
			"0,1*3",
			"#2-0,3",
			"123456789*987654321",
			"(1+0,0000000000000001)-1",
			"1/3+2/3",
			"1/3*3",
			"a=5",
			"a*mean(1,5;2;3)",
			"ans*6",
		),
		[
			"0",
			"0,3",
			"0",
			"121932631112635269",
			"1e−16",
			"1",
			"1",
			"5",
			"10,8333333333",
			"65",
		],
	);
	assert.equal(run("1,234567890123456789").value, "1,234567890123456789");
	assert.equal(run("1/30000000000000000").value, "3,3333333333e−17");
	assert.deepEqual(run("1/30000000000000000").fraction, [
		"1",
		"30000000000000000",
	]);
	assert.deepEqual(run("123456789/987654321").fraction, [
		"13717421",
		"109739369",
	]);
	assert.equal(run("9^20").value, "12157665459056928801");
	assert.equal(run("2^-40*2^40").value, "1");
	assert.equal(run("round(-2,5)").value, "−2");
	assert.equal(run("round(sqrt(2);-1)").value, "0");
});

test("known roots, logs, special angles and operator precedence remain exact", () => {
	assert.deepEqual(
		values(
			"sin(30)+cos(60)+tan(45)",
			"log(8;2)+root(3;8)",
			"2^3^2",
			"-2^2",
			"root(3;-8)",
			"sqrt(1/9)*3",
			"(81/16)^(3/4)",
			"log(1/8;2)",
			"log(64/27;4/3)",
			"sin(390)",
			"cos(240)",
			"tan(-45)",
		),
		["2", "5", "512", "−4", "−2", "1", "3,375", "−3", "3", "0,5", "−0,5", "−1"],
	);
	assert.deepEqual(run("sin(30)").fraction, ["1", "2"]);
	assert.deepEqual(run("sqrt(1/9)").fraction, ["1", "3"]);
	assert.deepEqual(run("log(8;4)").fraction, ["3", "2"]);
	assert.deepEqual(run("log(4;8)").fraction, ["2", "3"]);
});

test("transcendental functions retain precision beyond 40 decimal places", () => {
	assert.equal(run("sqrt(2)^2").value, "2");
	assert.equal(run("sin(1)", "rad").value, "0,8414709848");
	assert.equal(
		run("(sqrt(2)-1.4142135623730950488016887242096980785696)*1e40").value,
		"0,7187537695",
	);
	assert.equal(
		run("(sin(1)-0.8414709848078965066525023216302989996225)*1e40", "rad")
			.value,
		"0,6306079837",
	);
	assert.equal(run("sqrt(2)").fraction, undefined);
	assert.equal(run("pi").fraction, undefined);
	assert.equal(run("sin(1)", "rad").fraction, undefined);
	assert.equal(run("sin(180+1e-100)").value, "−1,745329252e−102");
	assert.equal(run("ln(1+1e-100)").value, "1e−100");
	assert.equal(run("asin(1+1e-100)").value, "undefiniert");
});

test("real and imaginary components use exact arithmetic and precise principal values", () => {
	const rows = evaluate(
		[
			"i*i",
			"(-8)^(1/3)",
			"(0,1+0,2i)-(0,1+0,2i)",
			"1/(1+i)",
			"(1+1e-16i)-1",
			"sqrt(3+4i)",
			"(1+i)^4",
		],
		"rad",
		true,
	);
	assert.deepEqual(
		rows.map((row) => row.value),
		["−1", "1 + 1,7320508076i", "0", "0,5 − 0,5i", "1e−16i", "2 + i", "−4"],
	);
	assert.equal(
		run("atan(-2i)", "rad", true).value,
		"1,5707963268 − 0,5493061443i",
	);
	assert.equal(run("0^(1+i)", "rad", true).value, "0");
});

test("factorials remain exact beyond 170 and work through row references", () => {
	const factorial170 = BigInt(
		"7257415615307998967396728211129263114716991681296451376543577798900561843401" +
			"7061578523507492426174595114909912378385207766660225654427530253289007732075" +
			"1090240043028005829560396661259965825710439855829425756896631343961226257109" +
			"4946806711205568880457193340212661452800000000000000000000000000000000000000" +
			"000",
	);
	assert.deepEqual(values("170!", "171!", "172!", "#2/#1", "#3/#2"), [
		factorial170.toString(),
		(factorial170 * 171n).toString(),
		(factorial170 * 171n * 172n).toString(),
		"171",
		"172",
	]);
});

test("factorial overflow reports the calculation range and preserves prior results", () => {
	const rows = evaluate(
		["1494!", "1495!", "1000000000000!", "ans/#1", "#2", "1493!", "#1/#6"],
		"deg",
		false,
	);
	assert.equal(rows[0].value?.length, 4096);
	assert.equal(rows[0].error, undefined);
	for (const row of rows.slice(1, 3)) {
		assert.equal(row.value, undefined);
		assert.equal(
			row.error,
			"Fakultät außerhalb des Rechenbereichs (maximal 4096 Ziffern).",
		);
		assert.equal(row.incomplete, undefined);
	}
	assert.equal(rows[3].value, "1");
	assert.ok(rows[4].error);
	assert.equal(rows[6].value, "1494");
});

test("resource limits and mathematical errors do not poison following rows", () => {
	const rows = evaluate(
		[
			"5",
			"9^9^9",
			"(1/3)^1000000",
			"1e999999999",
			"1/0",
			"1.234,56",
			"ans+1",
			"#2",
			"2",
		],
		"deg",
		false,
	);
	for (const row of rows.slice(1, 5)) assert.equal(row.value, "undefiniert");
	assert.equal(rows[5].error, "Ungültige Zahl.");
	assert.equal(rows[6].value, "6");
	assert.ok(rows[7].error);
	assert.equal(rows[8].value, "2");
	assert.equal(run("0^-1").value, "undefiniert");
	assert.equal(run("log(8;1)").value, "undefiniert");
});

test("random fraction arithmetic agrees with an independent BigInt reference", () => {
	// A fixed seed makes any failure reproducible.
	let state = 0x7a41c9d2;
	const random = () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return BigInt(state % 2001) - 1000n;
	};
	const denominator = () => random() || 1n;
	for (let i = 0; i < 250; i++) {
		const a = random();
		const b = denominator();
		const c = denominator();
		const d = denominator();
		const cases = [
			["+", a * d + c * b, b * d],
			["-", a * d - c * b, b * d],
			["*", a * c, b * d],
			["/", a * d, b * c],
		] as const;
		for (const [operator, expectedN, expectedD] of cases) {
			const expression = `(${a}/${b})${operator}(${c}/${d})`;
			const row = run(expression);
			assert.ok(row.value && !row.error, expression);
			const parts = row.fraction ?? [row.value, "1"];
			const actualN = BigInt(parts[0].replace("−", "-"));
			const actualD = BigInt(parts[1]);
			assert.equal(actualN * expectedD, expectedN * actualD, expression);
			assert.ok(actualD > 0n, expression);
			// Independently check the canonical form by trial division.
			for (let factor = 2n; factor * factor <= actualD; factor++) {
				if (actualD % factor === 0n) {
					assert.notEqual(actualN % factor, 0n, expression);
					const other = actualD / factor;
					assert.notEqual(actualN % other, 0n, expression);
				}
			}
			if (actualD > 1n) assert.notEqual(actualN % actualD, 0n, expression);
		}
	}
});
