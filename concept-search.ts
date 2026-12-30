export interface SearchableConcept {
	file: { path: string };
	name: string;
	summary: string;
	aliases: string[];
}

export interface ConceptConflict<T extends SearchableConcept> {
	term: string;
	concepts: T[];
}

export function filterConcepts<T extends SearchableConcept>(concepts: readonly T[], query: string): T[] {
	const searchText = normalizeSearchText(query);
	const results = concepts.filter((concept) => {
		if (!searchText) return true;
		return [concept.name, concept.summary, ...concept.aliases]
			.some((value) => normalizeSearchText(value).includes(searchText));
	});

	return results.sort((left, right) => {
		const nameOrder = left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
		return nameOrder || left.file.path.localeCompare(right.file.path, undefined, { sensitivity: "base" });
	});
}

export function findConceptConflicts<T extends SearchableConcept>(concepts: readonly T[]): ConceptConflict<T>[] {
	const terms = new Map<string, ConceptConflict<T>>();

	for (const concept of concepts) {
		for (const term of [concept.name, ...concept.aliases]) {
			const normalizedTerm = term.toLocaleLowerCase();
			if (!normalizedTerm) continue;

			const conflict = terms.get(normalizedTerm);
			if (conflict) {
				if (!conflict.concepts.some((candidate) => candidate.file.path === concept.file.path)) {
					conflict.concepts.push(concept);
				}
				continue;
			}

			terms.set(normalizedTerm, { term, concepts: [concept] });
		}
	}

	return [...terms.values()]
		.filter((conflict) => conflict.concepts.length > 1)
		.sort((left, right) => left.term.localeCompare(right.term, undefined, { sensitivity: "base" }));
}

export function conflictMatches<T extends SearchableConcept>(conflict: ConceptConflict<T>, query: string): boolean {
	const searchText = normalizeSearchText(query);
	if (!searchText) return true;
	if (normalizeSearchText(conflict.term).includes(searchText)) return true;
	return conflict.concepts.some((concept) => filterConcepts([concept], searchText).length > 0);
}

function normalizeSearchText(value: string): string {
	return value.trim().toLocaleLowerCase();
}
