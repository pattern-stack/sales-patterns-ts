import {
  BadRequestException,
  Controller,
  Get,
  InternalServerErrorException,
  Query,
  Redirect,
} from '@nestjs/common';
import {
  HubSpotOAuthExchangeFailedError,
  HubSpotOAuthStateInvalidError,
  HubSpotOAuthUseCase,
} from './hubspot-oauth.use-case';

/**
 * HubSpot OAuth endpoints.
 *
 * GET /crm/oauth/hubspot/start?userId=... → 302 to HubSpot authorize URL
 * GET /crm/oauth/hubspot/callback?code=&state= → exchanges code, persists
 *     integration, 302 to configured success redirect (UI).
 *
 * Mirrors SalesforceOAuthController. Auth note: `userId` on /start comes from
 * the query string in this greenfield build because no session auth is wired
 * yet. Once auth middleware lands, read the user id from req.user instead.
 */
@Controller('crm/oauth/hubspot')
export class HubSpotOAuthController {
  constructor(private readonly useCase: HubSpotOAuthUseCase) {}

  @Get('start')
  @Redirect()
  async start(@Query('userId') userId: string): Promise<{ url: string }> {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }
    const { authorizeUrl } = await this.useCase.initiate(userId);
    return { url: authorizeUrl };
  }

  @Get('callback')
  @Redirect()
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') providerError: string | undefined,
    @Query('error_description') providerErrorDescription: string | undefined,
  ): Promise<{ url: string }> {
    if (providerError) {
      throw new BadRequestException(
        `HubSpot rejected authorization: ${providerError} - ${providerErrorDescription ?? ''}`.trim(),
      );
    }
    if (!code || !state) {
      throw new BadRequestException('code and state are required');
    }
    try {
      const { successRedirect } = await this.useCase.handleCallback(code, state);
      return { url: successRedirect };
    } catch (e) {
      if (e instanceof HubSpotOAuthStateInvalidError) {
        throw new BadRequestException(e.message);
      }
      if (e instanceof HubSpotOAuthExchangeFailedError) {
        throw new InternalServerErrorException(
          `HubSpot token exchange failed: ${e.errorCode}`,
        );
      }
      throw e;
    }
  }
}
