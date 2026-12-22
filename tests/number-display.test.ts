import assert from "node:assert/strict";
import { test } from "node:test";
import { formatGroupedNumbers } from "../src/number-display.ts";
import { evaluate } from "../src/engine.ts";

test("thousands styles group integer digits without rounding or changing exponents", () => {
	for (const [source, space, dot] of [
		["123", "123", "123"],
		["1234", "1\u202f234", "1.234"],
		["−1234567,890123", "−1\u202f234\u202f567,890123", "−1.234.567,890123"],
		["1,234e−1234", "1,234e−1234", "1,234e−1234"],
		["1234 + 56789i", "1\u202f234 + 56\u202f789i", "1.234 + 56.789i"],
		["[1234; −567890]", "[1\u202f234; −567\u202f890]", "[1.234; −567.890]"],
	]) {
		assert.equal(formatGroupedNumbers(source, "space"), space);
		assert.equal(formatGroupedNumbers(source, "dot"), dot);
	}
	for (const style of ["space", "dot"] as const) {
		const source = "−123456789,12345";
		const displayed = formatGroupedNumbers(source, style);
		assert.equal(evaluate([displayed], "deg", false)[0].value, source);
	}
});
