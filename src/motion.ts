const reduced = matchMedia("(prefers-reduced-motion: reduce)");
reduced.addEventListener("change", () => {
	if (reduced.matches)
		for (const animation of document.getAnimations())
			if (animation.id === "layout-resize") animation.cancel();
});
// Sample the response of an underdamped spring, settling at displacement 1.
function spring(damping: number, frequency: number) {
	const points = Array.from({ length: 51 }, (_, index) => {
		if (index === 50) return "1";
		const t = index / 50;
		const response =
			Math.cos(frequency * t) + (damping / frequency) * Math.sin(frequency * t);
		return (1 - Math.exp(-damping * t) * response).toFixed(4);
	});
	const easing = `linear(${points.join(",")})`;
	return CSS.supports("animation-timing-function", easing)
		? easing
		: "cubic-bezier(.15,.86,.25,1.15)";
}
const settle = spring(6.7, 9);
export function resizeLayout(element: HTMLElement, update: () => void) {
	const before = element.getBoundingClientRect();
	element
		.getAnimations()
		.find((a) => a.id === "layout-resize")
		?.cancel();
	update();
	if (reduced.matches) return;
	const after = element.getBoundingClientRect();
	if (!before.width || !before.height || !after.width || !after.height) return;
	element.animate(
		[
			{
				transformOrigin: "top left",
				transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / after.width}, ${before.height / after.height})`,
			},
			{ transformOrigin: "top left", transform: "none" },
		],
		{ id: "layout-resize", duration: 420, easing: "cubic-bezier(.2,0,0,1)" },
	);
}
export function move(
	el: Element,
	from: string,
	duration = 360,
	delay = 0,
	fade = true,
) {
	if (reduced.matches) return;
	el.getAnimations()
		.filter((a) => a.id === "motion")
		.forEach((a) => {
			a.cancel();
		});
	el.animate(
		[
			{ transform: from, opacity: fade ? 0 : 1 },
			{ transform: "none", opacity: 1 },
		],
		{ id: "motion", duration, delay, fill: "backwards", easing: settle },
	);
}
export function ripple(key: HTMLElement, x: number, y: number) {
	if (reduced.matches) return;
	const rect = key.getBoundingClientRect();
	const dot = document.createElement("i");
	dot.className = "ripple";
	dot.style.left = `${x - rect.left}px`;
	dot.style.top = `${y - rect.top}px`;
	key.append(dot);
	dot.animate(
		[
			{ transform: "scale(0)", opacity: 0.23 },
			{ transform: "scale(1)", opacity: 0 },
		],
		{ duration: 480, easing: "ease-out" },
	).onfinish = () => dot.remove();
}
export function shake(el: Element) {
	if (!reduced.matches)
		el.animate(
			[-3, 3, -2, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
			180,
		);
}
