import assert from "node:assert/strict";
import { test } from "node:test";
import { computeLayout, cropped, labelBox, overlaps, ringCounts, template, wrapLabel, type Measure } from "../src/layout.ts";

const measure: Measure = (text, size) => Array.from(text).length * 0.6 * size;
const PANES: [number, number][] = [
	[220, 160],
	[300, 250],
	[420, 320],
	[600, 450],
	[300, 700],
];
const ZOOMS = [0.5, 1, 1.5, 2];
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test("every node and label box stays inside the pane, with overlaps only at the size floor", (t) => {
	const crowded: string[] = [];
	for (let n = 0; n <= 60; n++) {
		for (const [w, h] of PANES) {
			for (const zoom of ZOOMS) {
				const layout = computeLayout(n, w, h, zoom);
				const key = `N=${n} ${w}×${h} zoom ${zoom}`;
				assert.equal(layout.nodes.length, n + 1, key);
				assert.ok(!cropped(layout, w, h), `cropped: ${key}`);
				if (layout.crowded) {
					assert.ok(close(layout.scale, zoom * 0.5), `crowded above the floor: ${key}`);
					crowded.push(key);
				} else {
					assert.ok(!overlaps(layout), `overlaps: ${key}`);
				}
			}
		}
	}
	// Floor cases are documented in the README; keep this in sync when the ring rule changes.
	t.diagnostic(`crowded: ${crowded.length} of ${61 * PANES.length * ZOOMS.length}`);
});

test("the same input always gives the same output", () => {
	for (const n of [0, 1, 7, 13, 42, 60]) {
		assert.deepEqual(computeLayout(n, 300, 250, 1), computeLayout(n, 300, 250, 1));
	}
});

test("positions depend on N and the pane only, whatever the names", () => {
	const a = ["Шмотки", "Куртки", "A", "Kosuke Tsumura", "x"];
	const b = ["Final Home Survival Jacket — manufacturing year estimations", "b", "Очень длинное название заметки про всё", "c", "d"];
	const layout = computeLayout(a.length, 300, 250, 1);
	const again = computeLayout(b.length, 300, 250, 1);
	assert.deepEqual(layout.nodes, again.nodes);
	// Labels only fill their boxes; they never move anything.
	for (const names of [a, b]) {
		names.forEach((name, i) => {
			const lines = wrapLabel(name, layout.labelWidth, layout.fontSize, measure);
			assert.ok(lines.length <= 2);
			for (const line of lines) assert.ok(measure(line, layout.fontSize) <= layout.labelWidth + 1e-6, line);
			assert.ok(labelBox(layout, i + 1));
		});
	}
});

test("ring templates", () => {
	const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
	const pts = (n: number) => template(n).map((p) => [round(p.x), round(p.y)]);
	assert.deepEqual(pts(1), [[0, -1]]);
	assert.deepEqual(pts(2), [[0, -1], [0, 1]]);
	assert.deepEqual(pts(4), [[0.707, -0.707], [0.707, 0.707], [-0.707, 0.707], [-0.707, -0.707]]);
	// Odd counts start at the top and go clockwise.
	assert.deepEqual(pts(3)[0], [0, -1]);
	assert.ok(pts(3)[1]![0]! > 0);
	// Inner ring first.
	const t = template(12).map((p) => Math.hypot(p.x, p.y));
	assert.deepEqual(t.map(round), [0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1, 1, 1, 1, 1]);
	assert.equal(template(60).length, 60);
	assert.equal(template(100).length, 60);
});

test("second-level nodes get rings of their own outside the neighbours, within the same cap", () => {
	assert.deepEqual(ringCounts(5, 10), [5, 10]);
	assert.deepEqual(ringCounts(5, 30), [5, 13, 17]);
	assert.deepEqual(ringCounts(50, 30), [10, 17, 23, 10]);
	const radius = template(4, 6).map((p) => Math.round(Math.hypot(p.x, p.y) * 1000) / 1000);
	assert.deepEqual(radius, [0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1, 1, 1]);
	for (const n of [1, 5, 8, 9, 20, 30, 31, 45]) {
		for (let outer = 1; n + outer <= 60; outer += 3) {
			for (const [w, h] of PANES) {
				const layout = computeLayout(n, w, h, 1, outer);
				const key = `N=${n}+${outer} ${w}×${h}`;
				assert.equal(layout.nodes.length, n + outer + 1, key);
				assert.ok(!cropped(layout, w, h), `cropped: ${key}`);
				assert.ok(layout.crowded ? close(layout.scale, 0.5) : !overlaps(layout), key);
			}
		}
	}
});

test("tiny panes drop labels but still fit", () => {
	for (const n of [0, 3, 20, 60]) {
		const layout = computeLayout(n, 180, 120, 1);
		assert.notEqual(layout.labels, "all");
		assert.ok(!cropped(layout, 180, 120));
	}
});

test("labels wrap at spaces, break long words and end with an ellipsis", () => {
	// 10 characters per line at 0.6 em and size 10.
	const wrap = (s: string) => wrapLabel(s, 60, 10, measure);
	assert.deepEqual(wrap("Шмотки"), ["Шмотки"]);
	assert.deepEqual(wrap("  Short   name "), ["Short name"]);
	assert.deepEqual(wrap("Kosuke Tsumura"), ["Kosuke", "Tsumura"]);
	assert.deepEqual(wrap("Final Home Survival Jacket"), ["Final Home", "Survival…"]);
	assert.deepEqual(wrap("Manufacturing years"), ["Manufactu-", "ring years"]);
	assert.deepEqual(wrap("Производство курток"), ["Производс-", "тво курток"]);
	assert.deepEqual(wrap("Производство курток зимой"), ["Производс-", "тво курто…"]);
});

test("long words break at separators and never leave a letter or two alone", () => {
	const wrap = (s: string) => wrapLabel(s, 60, 10, measure);
	assert.deepEqual(wrap("Survivalism"), ["Survival-", "ism"]);
	assert.deepEqual(wrap("Keyboard_layouts"), ["Keyboard_", "layouts"]);
	assert.deepEqual(wrap("Low-profile Dactyl"), ["Low-", "profile…"]);
	assert.deepEqual(wrap("東京都立中央図書館の本"), ["東京都立中央図書", "館の本"]);
});
