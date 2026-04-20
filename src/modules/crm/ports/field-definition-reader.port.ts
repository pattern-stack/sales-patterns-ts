export interface IFieldDefinitionReader {
	/**
	 * Return the set of `field_definitions.key` values registered for a given
	 * `(userId, entityType)`. Used by HubSpot adapter to populate the Search API
	 * `properties[]` projection lazily.
	 */
	listKeys(
		userId: string,
		entityType: "opportunity" | "account" | "contact",
	): Promise<string[]>;
}

export const FIELD_DEFINITION_READER = Symbol.for("FIELD_DEFINITION_READER");
