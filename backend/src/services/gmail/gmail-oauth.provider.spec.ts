import { ConfigService } from '@nestjs/config';
import {
  buildGmailOAuthProvider,
  GOOGLE_CALENDAR_SCOPE,
} from './gmail-oauth.provider';

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.modify';

function makeConfig(
  values: Record<string, string | undefined>,
): ConfigService {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('Shared Google OAuth provider', () => {
  const credentials = {
    GMAIL_CLIENT_ID: 'gmail-client-id',
    GMAIL_CLIENT_SECRET: 'gmail-client-secret',
    API_URL: 'http://localhost:3000',
  };

  it('requests Gmail and Calendar scopes when Google is configured', () => {
    const provider = buildGmailOAuthProvider(makeConfig({
      ...credentials,
      GOOGLE_CLIENT_ID: 'google-client-id',
    }));

    expect(provider?.scopes).toEqual([
      GMAIL_SCOPE,
      GOOGLE_CALENDAR_SCOPE,
    ]);

    expect(provider?.requireGrantedScopes).toBe(true);
    expect(provider?.redirectUri).toBe(
      'http://localhost:3000/oauth/gmail/callback',
    );
  });

  it('does not request Calendar permissions without GOOGLE_CLIENT_ID', () => {
    const provider = buildGmailOAuthProvider(makeConfig(credentials));

    expect(provider?.scopes).toEqual([GMAIL_SCOPE]);
    expect(provider?.requireGrantedScopes).toBe(false);
  });

  it('returns null when delegated credentials are missing', () => {
    expect(buildGmailOAuthProvider(makeConfig({
      GOOGLE_CLIENT_ID: 'google-client-id',
    }))).toBeNull();
  });
});
