const assert = require("node:assert/strict");
const test = require("node:test");
const { conflictMatches, filterConcepts, findConceptConflicts } = require("../.test-build/concept-search.js");

function concept(path, name, summary = "", aliases = []) {
	return { file: { path }, name, summary, aliases };
}

const concepts = [
	concept("Concepts/LangChain.md", "LangChain", "Framework for LLM applications", ["LC", "Lang Chain"]),
	concept("Concepts/LangGraph.md", "LangGraph", "Agent orchestration framework", ["Graph Flow"]),
	concept("Concepts/Other.md", "Other", "A third concept"),
];

test("search matches names, aliases, and summaries without case sensitivity", () => {
	assert.deepEqual(filterConcepts(concepts, "lAnGcHaIn").map((entry) => entry.name), ["LangChain"]);
	assert.deepEqual(filterConcepts(concepts, "graph flow").map((entry) => entry.name), ["LangGraph"]);
	assert.deepEqual(filterConcepts(concepts, "AGENT ORCHESTRATION").map((entry) => entry.name), ["LangGraph"]);
});

test("search returns all concepts for an empty query and sorts by name then path", () => {
	const duplicateNames = [concept("Concepts/Z.md", "Same"), concept("Concepts/A.md", "Same"), ...concepts];
	assert.deepEqual(filterConcepts(duplicateNames, "same").map((entry) => entry.file.path), ["Concepts/A.md", "Concepts/Z.md"]);
});

test("conflicts include a name colliding with another concept alias", () => {
	const entries = [concept("Concepts/One.md", "LangChain"), concept("Concepts/Two.md", "Framework", "", ["langchain"]), ...concepts.slice(1)];
	const conflicts = findConceptConflicts(entries);
	assert.equal(conflicts.length, 1);
	assert.equal(conflicts[0].concepts.length, 2);
	assert.equal(conflictMatches(conflicts[0], "LANG"), true);
	assert.equal(conflictMatches(conflicts[0], "unrelated"), false);
});

test("duplicate terms within one concept do not create a conflict", () => {
	assert.deepEqual(findConceptConflicts([concept("Concepts/One.md", "LC", "", ["lc", "LC"])]), []);
});

test("case-insensitive duplicate aliases create one conflict group", () => {
	const entries = [concept("Concepts/One.md", "One", "", ["Alias"]), concept("Concepts/Two.md", "Two", "", ["ALIAS"]), concept("Concepts/Three.md", "Three", "", ["alias"])];
	const conflicts = findConceptConflicts(entries);
	assert.equal(conflicts.length, 1);
	assert.equal(conflicts[0].concepts.length, 3);
});

test("empty data and queries with no results return empty lists", () => {
	assert.deepEqual(filterConcepts([], ""), []);
	assert.deepEqual(findConceptConflicts([]), []);
	assert.deepEqual(filterConcepts(concepts, "missing-term"), []);
});

test("Chinese search and mixed-language aliases are supported", () => {
	const entries = [concept("Concepts/检索.md", "检索", "Retrieval 学习笔记", ["中文检索"])];
	assert.equal(filterConcepts(entries, "中文").length, 1);
	assert.equal(filterConcepts(entries, "retrieval").length, 1);
});

test("a corrected alias or removed entry resolves its conflict", () => {
	const first = concept("Concepts/One.md", "One", "", ["shared"]);
	const second = concept("Concepts/Two.md", "Two", "", ["shared"]);
	assert.equal(findConceptConflicts([first, second]).length, 1);
	assert.deepEqual(findConceptConflicts([first]), []);
	assert.deepEqual(findConceptConflicts([first, { ...second, aliases: ["unique"] }]), []);
});
