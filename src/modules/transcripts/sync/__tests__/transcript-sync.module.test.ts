/**
 * Static-metadata test for TranscriptSyncModule's DI surface.
 *
 * Mirror of `crm-sync.module.test.ts` — reflects the @Module metadata
 * directly to assert the provider list contains the symbol-token bindings
 * + the orchestrator class without booting NestJS. Live DI resolution
 * is exercised by manual smoke or whatever integration step the
 * orchestrator (the human) wires after running codegen.
 */
import "reflect-metadata";
import { describe, expect, it } from "bun:test";

import { FATHOM_MOCK_TRANSCRIPT_ADAPTER } from "../change-sources/fathom-mock-poll-transcript.change-source";
import { FathomMockPollTranscriptChangeSource } from "../change-sources/fathom-mock-poll-transcript.change-source";
import {
	FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE,
	TRANSCRIPT_SINK,
	TranscriptSyncOrchestrator,
} from "../orchestration/transcript-sync.orchestrator";
import { TranscriptSubscriptionSeeder } from "../orchestration/transcript-subscription-seeder";
import { TranscriptSink } from "../sinks/transcript.sink";
import { TranscriptSyncModule } from "../transcript-sync.module";
import { FathomMockTranscriptAdapter } from "@integrations/adapters/transcript/fathom-mock/fathom-mock.adapter";

type ProviderEntry =
	| {
			provide: unknown;
			useExisting?: unknown;
			useFactory?: unknown;
			useValue?: unknown;
	  }
	| (new (...args: unknown[]) => unknown);

function getProviders(moduleClass: object): ProviderEntry[] {
	return (
		(Reflect.getMetadata("providers", moduleClass) as ProviderEntry[]) ?? []
	);
}

function isClassProvider(p: ProviderEntry, cls: object): boolean {
	return p === cls;
}

function hasTokenBinding(providers: ProviderEntry[], token: unknown): boolean {
	return providers.some(
		(p) =>
			typeof p === "object" &&
			p !== null &&
			(p as { provide?: unknown }).provide === token,
	);
}

describe("TranscriptSyncModule wiring", () => {
	const providers = getProviders(TranscriptSyncModule);

	it("declares TranscriptSink as a direct provider", () => {
		expect(providers.some((p) => isClassProvider(p, TranscriptSink))).toBe(true);
	});

	it("binds the TRANSCRIPT_SINK symbol token", () => {
		expect(hasTokenBinding(providers, TRANSCRIPT_SINK)).toBe(true);
	});

	it("declares FathomMockTranscriptAdapter as a provider + binds FATHOM_MOCK_TRANSCRIPT_ADAPTER token", () => {
		expect(
			providers.some((p) => isClassProvider(p, FathomMockTranscriptAdapter)),
		).toBe(true);
		expect(hasTokenBinding(providers, FATHOM_MOCK_TRANSCRIPT_ADAPTER)).toBe(
			true,
		);
	});

	it("declares FathomMockPollTranscriptChangeSource + binds the symbol token", () => {
		expect(
			providers.some((p) =>
				isClassProvider(p, FathomMockPollTranscriptChangeSource),
			),
		).toBe(true);
		expect(
			hasTokenBinding(providers, FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE),
		).toBe(true);
	});

	it("binds the 'ICursorStore' string token", () => {
		expect(hasTokenBinding(providers, "ICursorStore")).toBe(true);
	});

	it("declares TranscriptSubscriptionSeeder + TranscriptSyncOrchestrator", () => {
		expect(
			providers.some((p) => isClassProvider(p, TranscriptSubscriptionSeeder)),
		).toBe(true);
		expect(
			providers.some((p) => isClassProvider(p, TranscriptSyncOrchestrator)),
		).toBe(true);
	});

	it("exports TranscriptSyncOrchestrator", () => {
		const exports =
			(Reflect.getMetadata("exports", TranscriptSyncModule) as unknown[]) ?? [];
		expect(exports).toContain(TranscriptSyncOrchestrator);
	});
});
