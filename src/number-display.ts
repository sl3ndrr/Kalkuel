export type ThousandsStyle = "space" | "dot";

export function thousandsSeparator(style: ThousandsStyle): string {
	return style === "dot" ? "." : "\u202f";
}

// Only the integer part of a number is grouped. The decimal comma and the
// exponent of scientific notation keep their original meaning.
export function digitGroupPositions(number: string): Set<number> {
	const length = number.match(/^[1-9]\d*/)?.[0].length ?? 0;
	const positions = new Set<number>();
	for (let index = length - 3; index > 0; index -= 3) positions.add(index);
	return positions;
}

export function formatGroupedNumbers(
	text: string,
	style: ThousandsStyle,
): string {
	const separator = thousandsSeparator(style);
	return text.replace(/\d+(?:,\d*)?(?:[eE][+−–-]?\d+)?/g, (number) => {
		const positions = digitGroupPositions(number);
		return Array.from(number, (character, index) =>
			positions.has(index) ? separator + character : character,
		).join("");
	});
}
