import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGraph, type LinkIndex } from "../src/graph-data.ts";
import { template } from "../src/layout.ts";

const index: LinkIndex = {
	resolved: {
		"a.md": { "b.md": 1, "c.md": 2, "img.png": 1, "a.md": 1 },
		"b.md": { "a.md": 1, "c.md": 1 },
		"d.md": { "a.md": 1 },
		"c.md": {},
		"board.canvas": { "a.md": 1 },
	},
	unresolved: { "a.md": { Missing: 1 }, "b.md": { Missing: 1 } },
	tags: (path) => ({ "a.md": ["#tag", "#Tag"], "c.md": ["#TAG"] })[path] ?? [],
};
const all = { unresolved: true, attachments: true, tags: true, secondLevel: false, limit: 60 };
const names = (opts = all) => buildGraph("a.md", index, opts).nodes.map((n) => `${n.kind}:${n.name}`);

test("neighbours are grouped mutual, outgoing, incoming, then extras; self-links are ignored", () => {
	assert.deepEqual(names(), [
		"centre:a",
		"note:b",
		"note:c",
		"note:d",
		"tag:#tag",
		"attachment:board.canvas",
		"attachment:img.png",
		"unresolved:Missing",
	]);
});

test("extras are off unless asked for", () => {
	assert.deepEqual(names({ ...all, unresolved: false, attachments: false, tags: false }), ["centre:a", "note:b", "note:c", "note:d"]);
});

test("edges join the centre to every neighbour and neighbours to each other", () => {
	const graph = buildGraph("a.md", index, all);
	const named = graph.edges.map(([x, y]) => `${graph.nodes[x]!.name}-${graph.nodes[y]!.name}`).sort();
	assert.deepEqual(named, [
		"a-#tag",
		"a-Missing",
		"a-b",
		"a-board.canvas",
		"a-c",
		"a-d",
		"a-img.png",
		"b-Missing",
		"b-c",
		"c-#tag",
	]);
});

test("the cap keeps the first neighbours in slot order and counts the rest", () => {
	const graph = buildGraph("a.md", index, { ...all, limit: 2 });
	assert.deepEqual(graph.nodes.map((n) => n.name), ["a", "b", "c"]);
	assert.equal(graph.hidden, 5);
});

test("names sort naturally and ignore case", () => {
	const resolved = { "x.md": { "Note 10.md": 1, "note 2.md": 1, "Шмотки.md": 1, "Note 1.md": 1 } };
	const graph = buildGraph("x.md", { resolved, unresolved: {}, tags: () => [] }, all);
	assert.deepEqual(graph.nodes.map((n) => n.name), ["x", "Note 1", "note 2", "Note 10", "Шмотки"]);
});

test("linked neighbours move to nearby slots instead of across the centre", () => {
	// Four slots on the diagonals; in name order b and d would sit opposite each other.
	const linked: LinkIndex = { resolved: { "a.md": { "b.md": 1, "c.md": 1, "d.md": 1, "e.md": 1 }, "b.md": { "d.md": 1 } }, unresolved: {}, tags: () => [] };
	const opts = { ...all, slots: template };
	const graph = buildGraph("a.md", linked, opts);
	const at = (name: string) => graph.nodes.findIndex((node) => node.name === name) - 1;
	assert.equal(Math.abs(at("b") - at("d")) % 2, 1, graph.nodes.map((node) => node.name).join());
	const edges = graph.edges.map(([x, y]) => `${graph.nodes[x]!.name}-${graph.nodes[y]!.name}`).sort();
	assert.deepEqual(edges, ["a-b", "a-c", "a-d", "a-e", "b-d"]);
	assert.deepEqual(buildGraph("a.md", linked, opts), graph);
});

test("without links between neighbours the slot order stays by name", () => {
	const plain: LinkIndex = { resolved: { "a.md": { "d.md": 1, "b.md": 1, "c.md": 1 } }, unresolved: {}, tags: () => [] };
	const graph = buildGraph("a.md", plain, { ...all, slots: template });
	assert.deepEqual(graph.nodes.map((n) => n.name), ["a", "b", "c", "d"]);
});

// a links to b and c; x, y and z are only linked to and from those two.
const twoLevels: LinkIndex = {
	resolved: { "a.md": { "b.md": 1, "c.md": 1 }, "b.md": { "x.md": 1, "y.md": 1 }, "c.md": { "x.md": 1 }, "z.md": { "c.md": 1 }, "x.md": { "y.md": 1 } },
	unresolved: {},
	tags: () => [],
};
const deep = { ...all, secondLevel: true };
const named = (graph: ReturnType<typeof buildGraph>) => graph.edges.map(([x, y]) => `${graph.nodes[x]!.name}-${graph.nodes[y]!.name}`).sort();

test("second-level nodes follow the neighbours, most linked first, and join only what they link to", () => {
	const graph = buildGraph("a.md", twoLevels, deep);
	assert.deepEqual(graph.nodes.map((n) => n.name), ["a", "b", "c", "x", "y", "z"]);
	assert.equal(graph.outer, 3);
	assert.deepEqual(named(graph), ["a-b", "a-c", "b-x", "b-y", "c-x", "c-z", "x-y"]);
	assert.equal(buildGraph("a.md", twoLevels, all).outer, 0);
});

test("the cap keeps neighbours first and counts left-out second-level nodes", () => {
	const graph = buildGraph("a.md", twoLevels, { ...deep, limit: 3 });
	assert.deepEqual(graph.nodes.map((n) => n.name), ["a", "b", "c", "x"]);
	assert.equal(graph.hidden, 2);
	assert.equal(buildGraph("a.md", twoLevels, { ...deep, limit: 2 }).outer, 0);
});

test("arranging never swaps a neighbour with a second-level node", () => {
	const graph = buildGraph("a.md", twoLevels, { ...deep, slots: template });
	assert.deepEqual(graph.nodes.slice(1, 3).map((n) => n.name).sort(), ["b", "c"]);
	assert.deepEqual(graph.nodes.slice(3).map((n) => n.name).sort(), ["x", "y", "z"]);
	assert.deepEqual(named(graph), named(buildGraph("a.md", twoLevels, deep)));
});

test("linked neighbours avoid opposite slots when they can, even at a slightly longer total", () => {
	// Six slots in one ring; opposite slots are three apart. Arranging by length alone left one link through the centre here.
	const resolved = { "a.md": { "b.md": 1, "c.md": 1, "d.md": 1, "e.md": 1, "f.md": 1, "g.md": 1 }, "c.md": { "f.md": 1 }, "d.md": { "f.md": 1, "g.md": 1 }, "e.md": { "f.md": 1, "g.md": 1 } };
	const graph = buildGraph("a.md", { resolved, unresolved: {}, tags: () => [] }, { ...all, slots: template });
	const through = graph.edges.filter(([x, y]) => x > 0 && Math.abs(x - y) === 3).map(([x, y]) => `${graph.nodes[x]!.name}-${graph.nodes[y]!.name}`);
	assert.deepEqual(through, []);
});

test("a link that can only pass the centre is left out", () => {
	// Two neighbours sit at the top and bottom, so a link between them always runs through the centre.
	const resolved = { "a.md": { "b.md": 1, "c.md": 1 }, "b.md": { "c.md": 1 } };
	const index = { resolved, unresolved: {}, tags: () => [] };
	assert.deepEqual(named(buildGraph("a.md", index, { ...all, slots: template })), ["a-b", "a-c"]);
	assert.deepEqual(named(buildGraph("a.md", index, all)), ["a-b", "a-c", "b-c"]);
});

test("the graph doesn't depend on the order the link index lists notes in", () => {
	// Obsidian fills its index in whatever order it reads the files.
	const resolved: LinkIndex["resolved"] = {
		"a.md": { "b.md": 1, "c.md": 1, "d.md": 1, "e.md": 1, "f.md": 1 },
		"b.md": { "d.md": 1, "x.md": 1, "a.md": 1 },
		"c.md": { "f.md": 1, "y.md": 1 },
		"e.md": { "b.md": 1, "x.md": 1 },
		"z.md": { "f.md": 1, "a.md": 1 },
	};
	const reversed = Object.fromEntries(
		Object.entries(resolved).reverse().map(([source, targets]) => [source, Object.fromEntries(Object.entries(targets).reverse())]),
	);
	const build = (links: LinkIndex["resolved"]) => buildGraph("a.md", { resolved: links, unresolved: {}, tags: () => [] }, { ...deep, slots: template });
	assert.deepEqual(build(reversed).nodes, build(resolved).nodes);
	assert.deepEqual(named(build(reversed)), named(build(resolved)));
});
