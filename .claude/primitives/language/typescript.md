# TypeScript Conventions

## General
- Strict mode enabled, no `any`
- Formatter/Linter: Biome (indent: 2 spaces, quotes: double)
- No `biome-ignore` directives
- Validation: Zod everywhere (DTOs, event bodies, tool inputs)

## Naming
- YAML entity definitions: `snake_case`
- TypeScript code: `camelCase` (variables, functions), `PascalCase` (types, classes)
- Files: `kebab-case` or `<domain>.suffix.ts` pattern
- Database tables: `snake_case` (plural)
- Database columns: `snake_case`

## Imports
- Absolute imports via path aliases (`@/`, `@modules/`, etc.)
- Barrel exports in `use-cases/index.ts`
- No circular imports

## Types
- Define types alongside their Drizzle table definitions
- Export from entity file: `export type Person = typeof persons.$inferSelect`
- DTOs are Zod schemas, not interfaces: `export const createPersonDto = z.object({...})`
- Infer DTO types: `export type CreatePersonDto = z.infer<typeof createPersonDto>`

## Testing
- Framework: Vitest
- Integration-first: real DB via TestContainers
- Mock only external ports (CRM, LLM, storage)
- Test naming: `describe('UseCaseName', () => { it('does the thing', ...) })`

## Package Manager
- pnpm (not npm, not yarn, not bun for package management)
- bun may be used as a runtime for scripts
