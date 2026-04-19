import {
  BadRequestException,
  Controller,
  Get,
  InternalServerErrorException,
  Query,
  Redirect,
} from '@nestjs/common';
import {
  OAuthExchangeFailedError,
  OAuthStateInvalidError,
  SalesforceOAuthUseCase,
} from './salesforce-oauth.use-case';

/**
 * Salesforce OAuth endpoints.
 *
 * GET /crm/oauth/salesforce/start?userId=... → 302 to SFDC authorize URL
 * GET /crm/oauth/salesforce/callback?code=&state= → exchanges code, persists
 *     integration, 302 to CRM_OAUTH_SUCCESS_REDIRECT (UI)
 *
 * Auth note: `userId` on /start comes from the query string in this
 * greenfield build because no session auth is wired yet. Once auth middleware
 * lands, read the user id from req.user instead.
 */
@Controller('crm/oauth/salesforce')
export class SalesforceOAuthController {
  constructor(private readonly useCase: SalesforceOAuthUseCase) {}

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
    // User denied or SFDC rejected — bubble up as a 400 with the provider error.
    if (providerError) {
      throw new BadRequestException(
        `Salesforce rejected authorization: ${providerError} - ${providerErrorDescription ?? ''}`.trim(),
      );
    }
    if (!code || !state) {
      throw new BadRequestException('code and state are required');
    }
    try {
      const { successRedirect } = await this.useCase.handleCallback(code, state);
      return { url: successRedirect };
    } catch (e) {
      if (e instanceof OAuthStateInvalidError) {
        throw new BadRequestException(e.message);
      }
      if (e instanceof OAuthExchangeFailedError) {
        throw new InternalServerErrorException(
          `Salesforce token exchange failed: ${e.errorCode}`,
        );
      }
      throw e;
    }
  }
}
