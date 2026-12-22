import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/engine.ts";
import { fromLatex, toLatex, toPlain } from "../src/latex.ts";

const value = (text: string) => evaluate([text], "deg", false)[0].value;

test("the weighted sum can be exchanged as either LaTeX or calculator text", () => {
	const latex = String.raw`\frac{2}{3}\cdot7+\frac{1}{3}\cdot4.5`;
	const plain = "2/3*7+1/3*4.5";
	assert.equal(fromLatex(latex), plain);
	assert.equal(toLatex(plain), latex);
	assert.equal(toPlain(plain), plain);
	assert.equal(toPlain(latex), plain);
	assert.equal(value(fromLatex(latex)), value(plain));
});

test("LaTeX fractions and powers retain the grouping of operands", () => {
	const examples = [
		[String.raw`\frac{1+2}{3-4}`, "(1+2)/(3-4)"],
		[String.raw`\frac{2}{\frac{3}{4}}`, "2/(3/4)"],
		[String.raw`2\cdot\frac{3}{4}`, "2*(3/4)"],
		[String.raw`\frac{2}{3}^{4}`, "(2/3)^4"],
		[String.raw`\left(2^3\right)^{4}`, "(2^3)^4"],
		["2^{3^4}", "2^3^4"],
		[String.raw`\left(-2\right)^{3}`, "(-2)^3"],
		[String.raw`\left(2^3\right)!`, "(2^3)!"],
	];
	for (const [latex, plain] of examples) {
		assert.equal(fromLatex(latex), plain, latex);
		assert.equal(fromLatex(toLatex(plain) ?? ""), plain, plain);
	}
});

test("LaTeX delimiters, common commands and functions", () => {
	const examples = [
		[String.raw`$\dfrac{2}{3}\times4\div2$`, "2/3*4/2"],
		[String.raw`\(\frac12\)`, "1/2"],
		[String.raw`\[\sqrt{9}+\sqrt[3]{8}+\pi\]`, "sqrt(9)+root(3;8)+π"],
		[String.raw`$$\sin\left(30^{\circ}\right)+\cos(60)$$`, "sin(30°)+cos(60)"],
		[String.raw`\left|\frac{-2}{3}\right|`, "abs(-2/3)"],
		[String.raw`\arcsin(1)+\ln 10`, "asin(1)+ln(10)"],
		[String.raw`\log_{2}(8)`, "log(8;2)"],
		[String.raw`100\cdot7\%`, "100*7%"],
		[String.raw`1{,}5\cdot 2.5e-2`, "1,5*2.5e-2"],
		[String.raw`x\sqrt{9}`, "x*sqrt(9)"],
		[String.raw`\operatorname{mean}\left[1;2;3\right]`, "mean([1;2;3])"],
		[String.raw`\mathrm{foo\_bar}=2`, "foo_bar=2"],
		[String.raw`\#3+1`, "#3+1"],
	];
	for (const [latex, plain] of examples) {
		assert.equal(fromLatex(latex), plain, latex);
		assert.equal(fromLatex(toLatex(plain) ?? ""), plain, plain);
	}
});

test("imported LaTeX pi uses the Greek constant while plain export stays portable", () => {
	assert.equal(fromLatex(String.raw`\pi`), "π");
	assert.equal(fromLatex(String.raw`e+\sin\left(\pi\right)`), "e+sin(π)");
	assert.equal(fromLatex(String.raw`2\pi + \pi^{2}`), "2*π+π^2");
	assert.equal(toPlain(String.raw`\pi`), "pi");
	assert.equal(toLatex("π"), String.raw`\pi`);
});

test("grouped numbers use the same syntax in plain and LaTeX input", () => {
	assert.equal(fromLatex(String.raw`\frac{1.000}{4}`), "1000/4");
	assert.equal(fromLatex(String.raw`\sin 1.234.567`), "sin(1234567)");
	assert.equal(toPlain("1.234,56"), "1234,56");
});

test("calculator text uses the same parser for both export formats", () => {
	assert.equal(toPlain("6×4÷2−3·2"), "6*4/2-3*2");
	assert.equal(toPlain("√9+3²+2³"), "sqrt(9)+3^2+2^3");
	assert.equal(toPlain("2π+3(4+1)"), "2*pi+3*(4+1)");
	for (const expression of [
		"(2+3)*4",
		"2*(3/4)",
		"10-(3-2)",
		"2**3",
		"2^-3",
		"2^3!",
		"(2^3)!",
		"30°^2",
		"30°°",
		"mean([1,5; 2,5])",
		"5 nCr 2",
		"2*5 nPr 2",
		"round(12,345;2)",
	]) {
		const actual = toLatex(expression);
		assert.notEqual(actual, null, expression);
		assert.equal(value(fromLatex(actual ?? "")), value(expression), expression);
	}
	assert.equal(fromLatex(toLatex("_foo=3") ?? ""), "_foo=3");
});

test("percentages retain calculator semantics in formula, LaTeX and plain text", () => {
	const examples = [
		["200+10%", "220"],
		["200-10%", "180"],
		["200*10%", "20"],
		["200/10%", "2000"],
		["10%", "0,1"],
		["200+10%+5%", "231"],
		["200+(10%)", "220"],
		["200+-10%", "180"],
		["200+10%*2", "200,2"],
		["200+(10%+5%)", "200,105"],
	];
	for (const [expression, expected] of examples) {
		const result = evaluate([expression], "deg", false)[0];
		assert.equal(result.value, expected, expression);
		assert.match(result.math ?? "", /<mo>%<\/mo>/);
		assert.equal(value(toPlain(expression)), expected, expression);
		const latex = toLatex(expression);
		assert.ok(latex, expression);
		assert.match(latex, /\\%/, expression);
		assert.equal(value(fromLatex(latex)), expected, expression);
	}
});

test("normal calculator input and unsupported or malformed LaTeX are kept verbatim", () => {
	for (const expression of [" 2 × 3 ", "2+", "1,5", "#2", "", "(2+3"]) {
		assert.equal(fromLatex(expression), expression);
	}
	for (const latex of [
		String.raw`\frac{1}{2}+\unknown{x}`,
		String.raw`\frac{1}{2`,
		String.raw`\frac{1}{}`,
		String.raw`\sqrt{9`,
		String.raw`\left(1+2\right]`,
		String.raw`\sin 2\pi`,
		String.raw`$\sqrt{4}`,
		String.raw`\sqrt{<script>}`,
		String.raw`\frac{1}{2}`.repeat(3000),
		`${String.raw`\sqrt{`.repeat(120)}1${"}".repeat(120)}`,
	]) {
		assert.equal(fromLatex(latex), latex);
		assert.equal(toPlain(latex), latex);
		assert.equal(toLatex(latex), null);
	}
	assert.equal(toLatex("2+"), null);
	assert.equal(toLatex(""), null);
});
