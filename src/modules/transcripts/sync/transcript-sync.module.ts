/**
 * TranscriptSyncModule — DI surface for the sync-subsystem demo.
 *
 * Mirrors `CrmSyncModule` structure for the transcript domain. Not yet
 * imported by AppModule (per the demo brief — orchestrator wires it after
 * review).
 *
 * Provider list:
 *   - TranscriptSink (concrete) + TRANSCRIPT_SINK token
 *   - FathomMockTranscriptAdapter + FATHOM_MOCK_TRANSCRIPT_ADAPTER token
 *   - FathomMockPollTranscriptChangeSource +
 *     FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE token
 *   - TranscriptSubscriptionSeeder
 *   - TranscriptSyncOrchestrator
 *   - ICursorStore (string token rebound to PostgresCursorStore)
 *   - ExecuteSyncUseCase (factory — generic class with no constructor)
 *
 * Imports replicate the CRM sync module's needs minus the CRM-only
 * pieces (no AccountsModule, no OpportunityContactsModule, etc).
 */

import { OpportunitiesModule } from "@modules/opportunities/opportunities.module";
import { FieldDefinitionsModule } from "@modules/field_definitions/field_definitions.module";
import { FieldValuesModule } from "@modules/field_values/field_values.module";
import { SyncRunItemRepository } from "@modules/sync_run_items/sync_run_item.repository";
import { SyncRunItemsModule } from "@modules/sync_run_items/sync_run_items.module";
import { SyncRunsModule } from "@modules/sync_runs/sync_runs.module";
import { SyncSubscriptionsModule } from "@modules/sync_subscriptions/sync_subscriptions.module";
import { TranscriptsModule } from "@modules/transcripts/transcripts.module";
import { Module } from "@nestjs/common";
import { DatabaseModule } from "@shared/database/database.module";
import { EventsModule } from "@shared/subsystems/events";
import {
	ExecuteSyncUseCase,
	PostgresCursorStore,
	SyncRunRecorderService,
} from "@subsystems/sync";
import { FathomMockTranscriptAdapter } from "@integrations/adapters/transcript/fathom-mock/fathom-mock.adapter";
import {
	FATHOM_MOCK_TRANSCRIPT_ADAPTER,
	FathomMockPollTranscriptChangeSource,
} from "./change-sources/fathom-mock-poll-transcript.change-source";
import {
	FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE,
	TRANSCRIPT_SINK,
	TranscriptSyncOrchestrator,
} from "./orchestration/transcript-sync.orchestrator";
import { TranscriptSubscriptionSeeder } from "./orchestration/transcript-subscription-seeder";
import { TranscriptSink } from "./sinks/transcript.sink";

@Module({
	imports: [
		DatabaseModule,
		EventsModule,
		TranscriptsModule,
		OpportunitiesModule,
		FieldValuesModule,
		FieldDefinitionsModule,
		SyncRunsModule,
		SyncRunItemsModule,
		SyncSubscriptionsModule,
	],
	providers: [
		// Phase-1-equivalent infrastructure (lives on the CRM sync module today
		// but standalone here so this demo module stays self-contained).
		PostgresCursorStore,
		SyncRunRecorderService,
		SyncRunItemRepository,

		// Sink — bound under symbol token consumed by the orchestrator.
		TranscriptSink,
		{ provide: TRANSCRIPT_SINK, useExisting: TranscriptSink },

		// Adapter (mock) + symbol token. The change source @Injects the token
		// so a real Fathom adapter can swap in without touching change-source code.
		FathomMockTranscriptAdapter,
		{
			provide: FATHOM_MOCK_TRANSCRIPT_ADAPTER,
			useExisting: FathomMockTranscriptAdapter,
		},

		// Change source + symbol token.
		FathomMockPollTranscriptChangeSource,
		{
			provide: FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE,
			useExisting: FathomMockPollTranscriptChangeSource,
		},

		// ICursorStore (string token) — bound to the existing PostgresCursorStore.
		{ provide: "ICursorStore", useExisting: PostgresCursorStore },

		// ExecuteSyncUseCase — class is generic over T and has no constructor.
		// Instantiate once via useFactory; the orchestrator passes typed
		// strategies/sinks per call so the single instance serves the entity.
		{ provide: ExecuteSyncUseCase, useFactory: () => new ExecuteSyncUseCase() },

		TranscriptSubscriptionSeeder,
		TranscriptSyncOrchestrator,
	],
	exports: [
		// Orchestrator is public so consumers (smoke scripts, future MCP
		// tools, the human's wiring code) can resolve it.
		TranscriptSyncOrchestrator,
	],
})
export class TranscriptSyncModule {}
