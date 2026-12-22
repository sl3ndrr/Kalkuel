export interface SheetLine {
	id: number;
	text: string;
	fraction: boolean;
	cursor?: number;
}

interface Snapshot {
	lines: SheetLine[];
	active: number;
}

const HISTORY_LIMIT = 100;

export class Sheet {
	public lines: SheetLine[];
	public active = 0;
	private nextId = 1;
	private readonly past: Snapshot[] = [];
	private readonly future: Snapshot[] = [];

	constructor(initial: string[] = [""]) {
		this.lines = (initial.length > 0 ? initial : [""]).map((text) =>
			this.createLine(text),
		);
	}

	get canUndo(): boolean {
		return this.past.length > 0;
	}

	get canRedo(): boolean {
		return this.future.length > 0;
	}

	focus(index: number): void {
		if (this.hasLine(index)) {
			this.active = index;
		}
	}

	edit(text: string): void {
		const line = this.lines[this.active];
		if (line.text === text) {
			return;
		}

		this.recordChange();
		line.text = text;
	}

	rememberCursor(position: number): void {
		this.lines[this.active].cursor = position;
	}

	enter(text = ""): void {
		const index = this.active + 1;
		const position = BigInt(index + 1);
		this.recordChange();

		this.updateReferences((reference) =>
			reference >= position ? reference + 1n : reference,
		);
		this.lines.splice(index, 0, this.createLine(text));
		this.active = index;
	}

	pasteLines(parts: string[], start: number, end: number): void {
		if (parts.length < 2) return;
		const line = this.lines[this.active];
		const index = this.active + 1;
		const offset = BigInt(parts.length - 1);
		const update = (reference: bigint) =>
			reference >= BigInt(index + 1) ? reference + offset : reference;
		const before = remapReferences(line.text.slice(0, start), update).text;
		const after = remapReferences(line.text.slice(end), update).text;
		this.recordChange();
		this.updateReferences(update);
		line.text = before + parts[0];
		line.cursor = line.text.length;
		const inserted = parts.slice(1).map((text) => this.createLine(text));
		const last = inserted[inserted.length - 1];
		last.cursor = last.text.length;
		last.text += after;
		this.lines.splice(index, 0, ...inserted);
		this.active = index + inserted.length - 1;
	}

	remove(index: number): void {
		if (!this.hasLine(index)) {
			return;
		}
		if (this.lines.length === 1) {
			this.clear();
			return;
		}

		this.recordChange();
		this.lines.splice(index, 1);
		const position = BigInt(index + 1);
		this.updateReferences((reference) => {
			if (reference === position) {
				return 0n;
			}
			return reference > position ? reference - 1n : reference;
		});

		if (this.active > index) {
			this.active--;
		} else if (this.active === index) {
			this.active = Math.min(index, this.lines.length - 1);
		}
	}

	clear(): void {
		const first = this.lines[0];
		if (this.lines.length === 1 && first.text === "" && !first.fraction) {
			return;
		}
		this.recordChange();
		this.lines = [this.createLine()];
		this.active = 0;
	}

	toggle(index: number): void {
		if (!this.hasLine(index)) {
			return;
		}
		this.recordChange();
		const line = this.lines[index];
		line.fraction = !line.fraction;
	}

	undo(): void {
		const previous = this.past.pop();
		if (previous) {
			this.future.push(this.snapshot());
			this.restore(previous);
		}
	}

	redo(): void {
		const next = this.future.pop();
		if (next) {
			this.past.push(this.snapshot());
			this.restore(next);
		}
	}

	private hasLine(index: number): boolean {
		return Number.isInteger(index) && index >= 0 && index < this.lines.length;
	}

	private createLine(text = ""): SheetLine {
		return { id: this.nextId++, text, fraction: false };
	}

	private snapshot(): Snapshot {
		return {
			lines: this.lines.map((line) => ({ ...line })),
			active: this.active,
		};
	}

	private restore(snapshot: Snapshot): void {
		this.lines = snapshot.lines;
		this.active = snapshot.active;
	}

	private recordChange(): void {
		this.past.push(this.snapshot());
		if (this.past.length > HISTORY_LIMIT) {
			this.past.shift();
		}
		this.future.length = 0;
	}

	private updateReferences(update: (reference: bigint) => bigint): void {
		for (const line of this.lines) {
			const mapped = remapReferences(line.text, update, line.cursor);
			line.text = mapped.text;
			if (mapped.cursor !== undefined) line.cursor = mapped.cursor;
		}
	}
}

function remapReferences(
	text: string,
	update: (reference: bigint) => bigint,
	cursor?: number,
) {
	let shift = 0;
	const mapped = text.replace(
		/#(\d+)/g,
		(match, digits: string, offset: number) => {
			const reference = BigInt(digits);
			const replacement = update(reference);
			const text = replacement === reference ? match : `#${replacement}`;
			if (cursor !== undefined && offset < cursor) {
				shift +=
					Math.min(cursor - offset, text.length) -
					Math.min(cursor - offset, match.length);
			}
			return text;
		},
	);
	return {
		text: mapped,
		cursor: cursor === undefined ? undefined : cursor + shift,
	};
}
