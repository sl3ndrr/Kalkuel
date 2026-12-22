import { get } from "./dom.ts";
import { setupKeypadMotion } from "./motion.ts";

const keyRows = 4;
type Bounds = { min: number; max: number; gaps: number };

export function setupKeypadResize(
	load: (key: string) => string | null,
	save: (key: string, value: string) => void,
) {
	const root = document.documentElement;
	const calculator = get(".calculator");
	const rows = get("#rows");
	const deck = get(".deck");
	const keys = get("#keys");
	const handle = document.createElement("div");
	handle.id = "keypad-resizer";
	handle.tabIndex = 0;
	handle.setAttribute("role", "separator");
	handle.setAttribute("aria-label", "Tastaturhöhe ändern");
	handle.setAttribute("aria-orientation", "horizontal");
	handle.setAttribute("aria-controls", keys.id);
	handle.title = "Tastaturhöhe ändern (↑ / ↓)";
	deck.before(handle);

	// Only the first row touching the dock needs a marker. Its siblings follow
	// in CSS, so scrolling a long worksheet only takes a few layout reads.
	let firstBeside: HTMLElement | null = null;
	function fitRows() {
		if (root.classList.contains("keypad-shifting")) {
			rows.style.setProperty("--moving-width", `${deck.offsetWidth}px`);
		} else if (
			!root.classList.contains("side-keypad") ||
			!root.classList.contains("expanded") ||
			handle.offsetHeight
		)
			return;
		const top = rows.scrollTop + deck.offsetTop - rows.offsetTop;
		let low = 0;
		let high = rows.children.length;
		while (low < high) {
			const mid = Math.floor((low + high) / 2);
			const row = rows.children[mid] as HTMLElement;
			if (row.offsetTop + row.offsetHeight <= top) low = mid + 1;
			else high = mid;
		}
		const next = rows.children.item(low) as HTMLElement | null;
		if (firstBeside === next) return;
		firstBeside?.classList.remove("beside-keypad");
		firstBeside = next;
		firstBeside?.classList.add("beside-keypad");
	}
	rows.addEventListener("scroll", fitRows);
	const layoutObserver = new ResizeObserver(fitRows);
	layoutObserver.observe(rows);
	layoutObserver.observe(deck);

	const stored = load("keypad-size");
	const value = stored === null ? NaN : Number(stored);
	let preferred = value >= 0 && value <= 1 ? value : null;
	let drag: { pointer: number; y: number; height: number } | null = null;

	function bounds(): Bounds {
		const gaps =
			(keyRows - 1) * Number.parseFloat(getComputedStyle(keys).rowGap);
		const minimum = Number.parseFloat(
			getComputedStyle(calculator).getPropertyValue("--minimum-key-height"),
		);
		const reservedRows = Number.parseFloat(getComputedStyle(rows).minHeight);
		const chrome = deck.offsetHeight - keys.offsetHeight + handle.offsetHeight;
		const available = Math.max(
			0,
			calculator.clientHeight - chrome - reservedRows,
		);
		const min = Math.min(keyRows * minimum + gaps, available);
		const activeHeight =
			rows.querySelector<HTMLElement>(".row.active")?.offsetHeight ?? 0;
		// Leave room for the current expression and its scrolling margin.
		const extraRows = Math.max(0, activeHeight + 16 - reservedRows);
		const max = Math.max(min, available - extraRows);
		return { min, max, gaps };
	}

	function applyHeight(height: number, { min, max, gaps }: Bounds) {
		const pixels = Math.round(Math.max(min, Math.min(max, height)));
		deck.style.setProperty(
			"--resized-key-height",
			`${Math.max(0, (pixels - gaps) / keyRows)}px`,
		);
		handle.setAttribute("aria-valuemin", String(Math.round(min)));
		handle.setAttribute("aria-valuemax", String(Math.round(max)));
		handle.setAttribute("aria-valuenow", String(pixels));
		handle.setAttribute("aria-valuetext", `${pixels} Pixel`);
		handle.setAttribute("aria-disabled", String(max <= min));
		return pixels;
	}

	function sync() {
		if (root.classList.contains("keypad-shifting")) return;
		if (!root.classList.contains("expanded") || handle.offsetHeight === 0) {
			deck.style.removeProperty("--resized-key-height");
			return;
		}
		// Keep the default responsive key sizes until the user picks a split.
		if (preferred === null) deck.style.removeProperty("--resized-key-height");
		const range = bounds();
		applyHeight(
			preferred === null
				? keys.offsetHeight
				: range.min + preferred * (range.max - range.min),
			range,
		);
	}

	function resizeTo(height: number) {
		const range = bounds();
		const pixels = applyHeight(height, range);
		if (range.max > range.min)
			preferred = Math.max(
				0,
				Math.min(1, (pixels - range.min) / (range.max - range.min)),
			);
	}

	function remember() {
		if (preferred !== null) save("keypad-size", String(preferred));
	}

	const motion = setupKeypadMotion(deck, keys, rows, sync);
	handle.addEventListener("pointerdown", (event) => {
		if (drag || event.button !== 0 || !event.isPrimary) return;
		motion.cancel();
		event.preventDefault();
		handle.focus({ preventScroll: true });
		drag = {
			pointer: event.pointerId,
			y: event.clientY,
			height: keys.offsetHeight,
		};
		handle.setPointerCapture(event.pointerId);
		handle.classList.add("dragging");
	});
	handle.addEventListener("pointermove", (event) => {
		if (drag?.pointer !== event.pointerId) return;
		resizeTo(drag.height + drag.y - event.clientY);
	});
	function finish(event: PointerEvent) {
		if (drag?.pointer !== event.pointerId) return;
		drag = null;
		handle.classList.remove("dragging");
		remember();
	}
	handle.addEventListener("pointerup", finish);
	handle.addEventListener("pointercancel", finish);
	handle.addEventListener("lostpointercapture", finish);
	handle.addEventListener("keydown", (event) => {
		motion.cancel();
		const step = event.shiftKey ? 40 : 16;
		const range = bounds();
		const height = keys.offsetHeight;
		switch (event.key) {
			case "ArrowUp":
				resizeTo(height + step);
				break;
			case "ArrowDown":
				resizeTo(height - step);
				break;
			case "Home":
				resizeTo(range.min);
				break;
			case "End":
				resizeTo(range.max);
				break;
			default:
				return;
		}
		event.preventDefault();
		remember();
	});

	const observer = new ResizeObserver(sync);
	observer.observe(calculator);
	let activeRow: HTMLElement | null = null;
	function observeActiveRow() {
		fitRows();
		const row = rows.querySelector<HTMLElement>(".row.active");
		if (row === activeRow) return;
		if (activeRow) observer.unobserve(activeRow);
		activeRow = row;
		if (activeRow) observer.observe(activeRow);
		sync();
	}
	new MutationObserver(observeActiveRow).observe(rows, {
		attributes: true,
		attributeFilter: ["class"],
		childList: true,
		subtree: true,
	});
	observeActiveRow();
	window.addEventListener("resize", sync);
	sync();
	return { sync, motion };
}
