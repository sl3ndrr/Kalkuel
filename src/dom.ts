export function get<T extends HTMLElement = HTMLElement>(
	selector: string,
	root: ParentNode = document,
): T {
	const el = root.querySelector<T>(selector);
	if (!el) throw new Error(`Element fehlt: ${selector}`);
	return el;
}
