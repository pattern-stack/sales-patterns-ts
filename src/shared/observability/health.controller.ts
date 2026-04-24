/**
 * Health-check endpoint consumed by @pattern-stack/frontend-patterns.
 *
 * The pkg's health hook hardcodes GET /api/v1/health. The backend uses
 * /api/observability/* for all other observability routes, but this alias
 * is needed so the frontend "Server Offline" badge resolves correctly.
 *
 * Returns a minimal JSON body — the pkg only checks HTTP 200, not the body.
 */
import { Controller, Get } from '@nestjs/common';

@Controller('api/v1')
export class HealthController {
  @Get('health')
  health(): { status: string } {
    return { status: 'ok' };
  }
}
