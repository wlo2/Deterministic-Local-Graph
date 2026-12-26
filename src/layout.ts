// Pure geometry with no Obsidian import. Positions depend only on the node counts, pane size and zoom, never on names.

export const MAX_NEIGHBOURS = 60;
export const PADDING = 10;
const TINY_WIDTH = 200;
const TINY_HEIGHT = 150;

// Sizes at scale 1, in CSS px.
const NODE_RADIUS = 4.5;
const CENTRE_RADIUS = 6.5;
const FONT_SIZE = 11;
const LINE_HEIGHT = 1.2;
const LABEL_GAP = 3;
const LINE_WIDTH = 1;
const MARGIN = 2;
/** By ring count. */
const MAX_LABEL_WIDTH = [140, 140, 110, 90, 80, 72];
const MIN_LABEL_WIDTH = 48;
const WIDTH_STEP = 4;
const SHRINK = 0.9;
const MIN_SCALE = 0.5;
const EPSILON = 1e-6;

export type Measure = (text: string, fontSize: number) => number;

export interface Point {
	x: number;
	y: number;
}

export interface Circle extends Point {
	r: number;
}

export interface Rect {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** `all` labels every node; tiny panes label only the centre, or nothing. */
export type LabelMode = "all" | "centre" | "none";

export interface Layout {
	/** The centre first, then the ring slots in assignment order. */
	nodes: Circle[];
	scale: number;
	fontSize: number;
	lineHeight: number;
	lineWidth: number;
	/** Every label box is this wide and two lines tall, centred below its node. */
	labelWidth: number;
	labelGap: number;
	labels: LabelMode;
	/** Even the smallest size leaves overlaps, so truncation has to absorb them. */
	crowded: boolean;
}

function rings(n: number): number[] {
	if (n <= 0) return [];
	if (n <= 8) return [n];
	if (n <= 30) {
		const inner = Math.ceil(n / 3);
		return [inner, n - inner];
	}
	const inner = Math.round((n * 0.45) / 2.2);
	const middle = Math.round((n * 0.75) / 2.2);
	return [inner, middle, n - inner - middle];
}

/** Second-level nodes beyond this many get two rings. Tuned over the test panes: fewest crowded layouts. */
const OUTER_RING_MAX = 28;

/** Neighbours fill the inner rings; `outer` second-level nodes always get rings of their own outside them. */
export function ringCounts(n: number, outer = 0): number[] {
	const inner = Math.min(n, MAX_NEIGHBOURS);
	const rest = Math.min(outer, MAX_NEIGHBOURS - inner);
	if (rest <= 0) return rings(inner);
	const split = Math.round(rest * 0.42);
	return [...rings(inner), ...(rest <= OUTER_RING_MAX ? [rest] : [split, rest - split])];
}

// Tuned on the contact sheet: wider inner rings leave room for the centre's label.
const RING_RADII = [[], [1], [0.5, 1], [0.45, 0.75, 1], [0.36, 0.58, 0.79, 1], [0.3, 0.48, 0.65, 0.83, 1]];

/** Normalised slots in [-1, 1]², clockwise from the top, inner rings first, at most 60 in all. */
export function template(n: number, outer = 0): Point[] {
	const counts = ringCounts(n, outer);
	const radii = RING_RADII[counts.length] ?? [];
	const points: Point[] = [];
	counts.forEach((count, ring) => {
		const radius = radii[ring] ?? 1;
		const step = (2 * Math.PI) / count;
		// The first ring starts at the top, unless a multiple of 4 would put slots level with the centre, beside
		// its label. Outer rings start half their own step round, to stagger against the ring inside.
		const start = ring > 0 || count % 4 === 0 ? step / 2 : 0;
		for (let i = 0; i < count; i++) {
			const angle = start + i * step;
			points.push({ x: radius * Math.sin(angle), y: -radius * Math.cos(angle) });
		}
	});
	return points;
}

export function labelBox(layout: Layout, index: number): Rect | null {
	if (layout.labels === "none" || (layout.labels === "centre" && index > 0)) return null;
	const node = layout.nodes[index];
	if (!node) return null;
	const top = node.y + node.r + layout.labelGap;
	return {
		left: node.x - layout.labelWidth / 2,
		right: node.x + layout.labelWidth / 2,
		top,
		bottom: top + 2 * layout.lineHeight,
	};
}

function place(points: Point[], width: number, height: number, scale: number, labelWidth: number, labels: LabelMode): Layout {
	const r = NODE_RADIUS * scale;
	const rc = CENTRE_RADIUS * scale;
	const fontSize = FONT_SIZE * scale;
	const lineHeight = fontSize * LINE_HEIGHT;
	const labelGap = LABEL_GAP * scale;
	// Every slot reserves the largest footprint, so a slot never needs more room than the fit assumed.
	const half = Math.max(rc, labels === "all" ? labelWidth / 2 : 0);
	const above = rc;
	const below = labels === "none" ? rc : rc + labelGap + 2 * lineHeight;

	let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
	for (const p of points) {
		x0 = Math.min(x0, p.x);
		x1 = Math.max(x1, p.x);
		y0 = Math.min(y0, p.y);
		y1 = Math.max(y1, p.y);
	}
	const spanX = Math.max(0, width - 2 * PADDING - 2 * half);
	const spanY = Math.max(0, height - 2 * PADDING - above - below);
	const sx = x1 - x0 > EPSILON ? spanX / (x1 - x0) : 0;
	const sy = y1 - y0 > EPSILON ? spanY / (y1 - y0) : 0;
	// Labels hang below their nodes, so centre the drawing's bounding box rather than the centre node.
	const cx = (width - sx * (x0 + x1)) / 2;
	const cy = (height - sy * (y0 + y1) + above - below) / 2;

	return {
		nodes: [{ x: cx, y: cy, r: rc }, ...points.map((p) => ({ x: cx + sx * p.x, y: cy + sy * p.y, r }))],
		scale,
		fontSize,
		lineHeight,
		lineWidth: LINE_WIDTH * scale,
		labelWidth: labels === "none" ? 0 : labelWidth,
		labelGap,
		labels,
		crowded: false,
	};
}

function rectsOverlap(a: Rect, b: Rect, margin: number): boolean {
	return a.left < b.right + margin && b.left < a.right + margin && a.top < b.bottom + margin && b.top < a.bottom + margin;
}

function rectTouchesCircle(rect: Rect, c: Circle, margin: number): boolean {
	const dx = Math.max(rect.left - c.x, 0, c.x - rect.right);
	const dy = Math.max(rect.top - c.y, 0, c.y - rect.bottom);
	return dx * dx + dy * dy < (c.r + margin) ** 2;
}

/** Any node/node, label/label or label/node collision. */
export function overlaps(layout: Layout, margin = MARGIN): boolean {
	const { nodes } = layout;
	const boxes = nodes.map((_, i) => labelBox(layout, i));
	for (let i = 0; i < nodes.length; i++) {
		const a = nodes[i]!;
		const box = boxes[i];
		for (let j = 0; j < nodes.length; j++) {
			if (j === i) continue;
			const b = nodes[j]!;
			if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + margin) return true;
			if (box && rectTouchesCircle(box, b, margin)) return true;
			const other = boxes[j];
			if (box && other && j > i && rectsOverlap(box, other, margin)) return true;
		}
	}
	return false;
}

/** Whether any circle or label box pokes out of the pane minus padding. */
export function cropped(layout: Layout, width: number, height: number, padding = PADDING): boolean {
	const inside = (r: Rect) =>
		r.left >= padding - EPSILON &&
		r.top >= padding - EPSILON &&
		r.right <= width - padding + EPSILON &&
		r.bottom <= height - padding + EPSILON;
	return layout.nodes.some((n, i) => {
		const box = labelBox(layout, i);
		return !inside({ left: n.x - n.r, right: n.x + n.r, top: n.y - n.r, bottom: n.y + n.r }) || (box !== null && !inside(box));
	});
}

function scales(zoom: number): number[] {
	const floor = zoom * MIN_SCALE;
	const list: number[] = [];
	for (let s = zoom; s > floor + EPSILON; s *= SHRINK) list.push(s);
	list.push(floor);
	return list;
}

function widths(max: number, min: number): number[] {
	const list: number[] = [];
	for (let w = max; w > min + EPSILON; w -= WIDTH_STEP) list.push(w);
	list.push(min);
	return list;
}

/**
 * Largest elements that fit without overlaps: narrow the labels first, then shrink everything,
 * down to half the zoom. At that floor the result is accepted and marked crowded.
 */
export function computeLayout(n: number, width: number, height: number, zoom: number, outer = 0): Layout {
	const points = template(n, outer);
	const maxWidth = MAX_LABEL_WIDTH[ringCounts(n, outer).length] ?? MIN_LABEL_WIDTH;
	const modes: LabelMode[] = width < TINY_WIDTH || height < TINY_HEIGHT ? ["centre", "none"] : ["all"];
	let last: Layout | null = null;
	for (const mode of modes) {
		for (const scale of scales(zoom)) {
			const candidates = mode === "none" ? [MIN_LABEL_WIDTH * scale] : widths(maxWidth * scale, MIN_LABEL_WIDTH * scale);
			for (const labelWidth of candidates) {
				last = place(points, width, height, scale, labelWidth, mode);
				if (!cropped(last, width, height) && !overlaps(last)) return last;
			}
		}
	}
	return { ...last!, crowded: true };
}

/** Longest `i` in [0, n] for which `ok(i)` holds, assuming it holds for 0 and is monotonic. */
function longestPrefix(n: number, ok: (i: number) => boolean): number {
	let lo = 0;
	let hi = n;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (ok(mid)) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

/** Fewest characters of a word shown on their own, after a break or before the ellipsis. */
const MIN_PART = 3;
const BREAK_AFTER = /[-_/.]/;
const LETTER = /[\p{Ll}\p{Lu}]/u;

/** Split a word too long for one line: after a hyphen, underscore, slash or dot if one fits, else with a hyphen. */
function breakWord(word: string, fits: (s: string) => boolean): [string, string] {
	const chars = Array.from(word);
	const part = (from: number, to?: number) => chars.slice(from, to).join("");
	const fit = longestPrefix(chars.length, (i) => fits(part(0, i)));
	for (let i = fit; i >= MIN_PART; i--) {
		if (BREAK_AFTER.test(chars[i - 1]!) && chars.length - i >= MIN_PART) return [part(0, i), part(i)];
	}
	// Scripts without case, such as Chinese, break between characters without a hyphen.
	const head = (i: number) => part(0, i) + (LETTER.test(chars[i - 1] ?? "") && LETTER.test(chars[i] ?? "") ? "-" : "");
	let cut = Math.max(1, Math.min(fit, chars.length - MIN_PART));
	while (cut > 1 && !fits(head(cut))) cut--;
	return [head(cut), part(cut)];
}

/** Up to two lines: wrap at spaces, break a word that's too long, end line 2 with an ellipsis. */
export function wrapLabel(text: string, width: number, fontSize: number, measure: Measure): string[] {
	const fits = (s: string) => measure(s, fontSize) <= width + EPSILON;
	const clean = text.trim().replace(/\s+/g, " ");
	if (fits(clean)) return [clean];

	const words = clean.split(" ");
	let count = 1;
	while (count < words.length && fits(words.slice(0, count + 1).join(" "))) count++;
	let first = words.slice(0, count).join(" ");
	let rest = words.slice(count).join(" ");
	if (!fits(first)) {
		const [head, tail] = breakWord(words[0] ?? "", fits);
		first = head;
		rest = [tail, ...words.slice(1)].join(" ");
	}
	if (fits(rest)) return [first, rest];

	const chars = Array.from(rest);
	let cut = longestPrefix(chars.length, (i) => fits(chars.slice(0, i).join("").trimEnd() + "…"));
	// A word cut to a letter or two says nothing, so end at the word before it.
	const start = chars.slice(0, cut).lastIndexOf(" ") + 1;
	if (start > 0 && chars[cut] !== " " && cut - start < MIN_PART) cut = start;
	return [first, chars.slice(0, cut).join("").trimEnd() + "…"];
}
