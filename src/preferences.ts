import { createElement, Moon, Sun, X } from "lucide";

const palettes = [
	{ id: "indigo", name: "Indigo" },
	{ id: "ocean", name: "Ozean" },
	{ id: "sage", name: "Salbei" },
	{ id: "rose", name: "Rosé" },
	{ id: "amber", name: "Bernstein" },
] as const;

type Palette = (typeof palettes)[number]["id"];
type Theme = "auto" | "light" | "dark";

interface PreferencesOptions {
	load: (key: string) => string | null;
	save: (key: string, value: string) => void;
	focus: () => void;
	selectButton: (button: HTMLButtonElement, pressed: boolean) => void;
}

export function setupPreferences({
	load,
	save,
	focus,
	selectButton,
}: PreferencesOptions) {
	const root = document.documentElement;
	const dark = matchMedia("(prefers-color-scheme: dark)");
	const reduced = matchMedia("(prefers-reduced-motion: reduce)");
	const themeButton = document.querySelector<HTMLButtonElement>("#theme");
	const palettePicker = document.querySelector<HTMLElement>("#palettes");
	if (!themeButton || !palettePicker)
		throw new Error("Die Designeinstellungen fehlen.");
	const themeChoices = document.querySelectorAll<HTMLButtonElement>(
		"[data-theme-choice]",
	);
	const storedTheme = load("theme");
	const storedPalette = load("palette");
	let design: Theme =
		storedTheme === "light" || storedTheme === "dark" ? storedTheme : "auto";
	let palette: Palette =
		palettes.find(({ id }) => id === storedPalette)?.id ?? "indigo";
	let transition: ViewTransition | undefined;

	for (const { id, name } of palettes) {
		const button = document.createElement("button");
		button.type = "button";
		button.dataset.paletteChoice = id;
		const sample = document.createElement("span");
		sample.className = "palette-preview";
		sample.ariaHidden = "true";
		button.append(sample, name);
		button.onclick = (event) => {
			palette = id;
			save("palette", palette);
			updateAppearance(button, event);
		};
		palettePicker.append(button);
	}
	const paletteChoices = palettePicker.querySelectorAll<HTMLButtonElement>(
		"[data-palette-choice]",
	);

	function resolvedTheme() {
		return design === "auto" ? (dark.matches ? "dark" : "light") : design;
	}

	function syncAppearance() {
		const theme = resolvedTheme();
		root.dataset.theme = root.style.colorScheme = theme;
		root.dataset.palette = palette;
		themeButton?.replaceChildren(
			createElement(theme === "dark" ? Sun : Moon, { "aria-hidden": "true" }),
		);
		if (themeButton)
			themeButton.title = themeButton.ariaLabel =
				theme === "dark" ? "Helles Design" : "Dunkles Design";
		for (const button of themeChoices)
			selectButton(button, button.dataset.themeChoice === design);
		for (const button of paletteChoices)
			button.ariaPressed = String(button.dataset.paletteChoice === palette);
		// Capture the final selection indicator in the new theme's snapshot.
		if (root.classList.contains("theme-reveal")) {
			for (const button of themeChoices) {
				for (const animation of button
					.querySelector(".indicator")
					?.getAnimations() ?? [])
					animation.cancel();
			}
		}
	}

	function finishReveal() {
		if (!transition) return;
		transition.skipTransition();
		transition = undefined;
		syncAppearance();
		root.classList.remove("theme-reveal");
	}

	function updateAppearance(anchor?: HTMLElement, event?: MouseEvent) {
		finishReveal();
		if (
			reduced.matches ||
			typeof document.startViewTransition !== "function" ||
			(root.dataset.theme === resolvedTheme() &&
				root.dataset.palette === palette)
		) {
			syncAppearance();
			return;
		}
		const rect = anchor?.getBoundingClientRect();
		const x = event?.detail
			? event.clientX
			: rect
				? rect.left + rect.width / 2
				: innerWidth / 2;
		const y = event?.detail
			? event.clientY
			: rect
				? rect.top + rect.height / 2
				: innerHeight / 2;
		const radius = Math.hypot(
			Math.max(x, innerWidth - x),
			Math.max(y, innerHeight - y),
		);
		root.style.setProperty("--reveal-x", `${x}px`);
		root.style.setProperty("--reveal-y", `${y}px`);
		root.style.setProperty("--reveal-radius", `${Math.ceil(radius)}px`);
		root.classList.add("theme-reveal");
		try {
			const running = document.startViewTransition(syncAppearance);
			transition = running;
			const finish = () => {
				if (transition !== running) return;
				transition = undefined;
				root.classList.remove("theme-reveal");
			};
			void running.ready.catch(() => {});
			void running.updateCallbackDone.catch(() => {});
			void running.finished.then(finish, finish);
		} catch {
			root.classList.remove("theme-reveal");
			syncAppearance();
		}
	}

	function chooseTheme(
		next: Theme,
		button: HTMLButtonElement,
		event: MouseEvent,
	) {
		design = next;
		save("theme", design);
		updateAppearance(button, event);
	}
	// Clicking the toolbar toggles relative to the latest resolved preference.
	themeButton.onclick = (event) =>
		chooseTheme(
			resolvedTheme() === "dark" ? "light" : "dark",
			themeButton,
			event,
		);
	for (const button of themeChoices) {
		button.onclick = (event) => {
			const next = button.dataset.themeChoice;
			chooseTheme(
				next === "light" || next === "dark" ? next : "auto",
				button,
				event,
			);
		};
	}
	dark.addEventListener("change", () => {
		if (design === "auto") updateAppearance();
	});
	reduced.addEventListener("change", () => {
		if (reduced.matches) finishReveal();
	});
	syncAppearance();

	const discreteDialog =
		CSS.supports("transition-behavior", "allow-discrete") &&
		CSS.supports("overlay", "auto");
	const closing = new WeakSet<HTMLDialogElement>();

	function openDialog(dialog: HTMLDialogElement) {
		if (dialog.open) return;
		finishReveal();
		dialog.showModal();
	}

	function closeDialog(dialog: HTMLDialogElement, afterClose?: () => void) {
		if (!dialog.open || closing.has(dialog)) return;
		finishReveal();
		const close = () => {
			dialog.close();
			dialog.classList.remove("dialog-closing");
			closing.delete(dialog);
			afterClose?.();
		};
		if (discreteDialog || reduced.matches) {
			close();
			return;
		}
		closing.add(dialog);
		dialog.classList.add("dialog-closing");
		window.setTimeout(close, 180);
	}

	for (const button of document.querySelectorAll<HTMLButtonElement>(
		"[data-open]",
	)) {
		button.onclick = () => {
			const dialog = document.getElementById(button.dataset.open ?? "");
			if (dialog instanceof HTMLDialogElement) openDialog(dialog);
		};
	}
	for (const dialog of document.querySelectorAll("dialog")) {
		const closer = document.createElement("button");
		closer.type = "button";
		closer.className = "close";
		closer.ariaLabel = "Schließen";
		closer.append(createElement(X, { "aria-hidden": "true" }));
		closer.onclick = () => closeDialog(dialog);
		dialog.append(closer);
		dialog.addEventListener("cancel", (event) => {
			event.preventDefault();
			closeDialog(dialog);
		});
		const outside = (event: MouseEvent) => {
			const box = dialog.getBoundingClientRect();
			return (
				event.target === dialog &&
				(event.clientX < box.left ||
					event.clientX > box.right ||
					event.clientY < box.top ||
					event.clientY > box.bottom)
			);
		};
		let pointerStartedOutside = false;
		dialog.addEventListener("pointerdown", (event) => {
			pointerStartedOutside = outside(event);
		});
		dialog.addEventListener("click", (event) => {
			if (pointerStartedOutside && outside(event)) closeDialog(dialog);
			pointerStartedOutside = false;
		});
		dialog.addEventListener("close", () => {
			if (!document.querySelector("dialog[open]")) focus();
		});
	}
	return { openDialog, closeDialog };
}
