/**
 * SCAFFOLDING STUB — DELETE AFTER `pts codegen entity new transcript`.
 *
 * Hand-authored to keep tsc + DI compose-checks clean. Codegen replaces
 * this with the full module declaration (controller registration, EAV
 * paired-read wiring, etc.).
 */

import { Module } from "@nestjs/common";
import { DatabaseModule } from "@shared/database/database.module";
import { TranscriptRepository } from "./transcript.repository";
import { TranscriptService } from "./transcript.service";

@Module({
	imports: [DatabaseModule],
	providers: [TranscriptRepository, TranscriptService],
	exports: [TranscriptRepository, TranscriptService],
})
export class TranscriptsModule {}
