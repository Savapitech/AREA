import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { useAuth } from '../contexts/useAuth';
import { renderPage } from '../test/renderPage';
import { GoogleCallbackPage } from './googleCallbackPage';
import { LoginPage } from './loginPage';

const fetchMock = vi.fn<typeof fetch>();
const USER = { id: 'area-user', email: 'user@area.dev' };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

/** Displays the user restored by the real authentication provider. */
function AuthenticatedHome() {
  const { user } = useAuth();
  return <p>Home: {user?.email}</p>;
}

function renderCallback(path = '/google/callback', strict = false) {
  return renderPage(path, {
    '/google/callback': strict ? (
      <StrictMode>
        <GoogleCallbackPage />
      </StrictMode>
    ) : (
      <GoogleCallbackPage />
    ),
    '/login': <LoginPage />,
    '/': <AuthenticatedHome />,
  });
}

async function openLinkingForm() {
  renderCallback();
  await userEvent.click(
    await screen.findByRole('link', { name: 'Sign in to link Google' }),
  );
  expect(
    screen.queryByRole('button', { name: 'Continue with Google' }),
  ).not.toBeInTheDocument();
}

async function submitLocalCredentials() {
  await userEvent.type(screen.getByLabelText('Email address'), USER.email);
  await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
  await userEvent.click(screen.getByRole('button', { name: /Sign in/ }));
}

test('completes Google sign-in, validates the AREA token and opens the authenticated home', async () => {
  fetchMock
    .mockResolvedValueOnce(
      Response.json({ access_token: 'google-area-jwt' }, { status: 201 }),
    )
    .mockResolvedValueOnce(Response.json(USER));
  renderCallback();

  expect(await screen.findByText(`Home: ${USER.email}`)).toBeVisible();
  expect(fetchMock).toHaveBeenNthCalledWith(
    1,
    'http://api.test/auth/oidc/complete',
    {
      method: 'POST',
      credentials: 'include',
    },
  );
  expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://api.test/auth/me', {
    headers: { Authorization: 'Bearer google-area-jwt' },
  });
  expect(localStorage.getItem('access_token')).toBe('google-area-jwt');
});

test('does not store the token before the backend validates it', async () => {
  let finishValidation!: (response: Response) => void;
  fetchMock
    .mockResolvedValueOnce(Response.json({ access_token: 'candidate-jwt' }))
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finishValidation = resolve;
      }),
    );
  renderCallback();

  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(localStorage.getItem('access_token')).toBeNull();

  await act(async () => {
    finishValidation(Response.json(USER));
  });
  expect(await screen.findByText(`Home: ${USER.email}`)).toBeVisible();
  expect(localStorage.getItem('access_token')).toBe('candidate-jwt');
});

test('completes only once under React StrictMode', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({ access_token: 'jwt' }))
    .mockResolvedValueOnce(Response.json(USER));
  renderCallback('/google/callback', true);

  expect(await screen.findByText(`Home: ${USER.email}`)).toBeVisible();
  expect(
    fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/auth/oidc/complete'),
    ),
  ).toHaveLength(1);
});

test('waits for the existing AREA session to be restored before completing Google sign-in', async () => {
  localStorage.setItem('access_token', 'old-jwt');
  let finishRestore!: (response: Response) => void;
  fetchMock
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finishRestore = resolve;
      }),
    )
    .mockResolvedValueOnce(Response.json({ access_token: 'new-jwt' }))
    .mockResolvedValueOnce(Response.json(USER));
  renderCallback();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/auth/me');

  await act(async () => {
    finishRestore(Response.json({ id: 'old-user', email: 'old@area.dev' }));
  });

  expect(await screen.findByText(`Home: ${USER.email}`)).toBeVisible();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    'http://api.test/auth/me',
    'http://api.test/auth/oidc/complete',
    'http://api.test/auth/me',
  ]);
  expect(localStorage.getItem('access_token')).toBe('new-jwt');
});

test.each([401, 403, 500, 503])(
  'shows an error when completion returns %i',
  async (status) => {
    fetchMock.mockResolvedValueOnce(Response.json({}, { status }));
    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Back to login' })).toHaveAttribute(
      'href',
      '/login',
    );
  },
);

test('shows an error after a network failure', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Network unavailable'));
  renderCallback();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Something went wrong. Please try again.',
  );
  expect(localStorage.getItem('access_token')).toBeNull();
});

test.each([undefined, '', 123])(
  'refuses a missing or invalid access token: %s',
  async (accessToken) => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ access_token: accessToken }),
    );
    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  },
);

test('does not store a token rejected by /auth/me', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({ access_token: 'invalid-jwt' }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }));
  renderCallback();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Something went wrong. Please try again.',
  );
  expect(localStorage.getItem('access_token')).toBeNull();
  expect(screen.queryByText(`Home: ${USER.email}`)).not.toBeInTheDocument();
});

test('does not complete authentication or display raw provider errors after Google cancellation', async () => {
  renderCallback(
    '/google/callback?error=access_denied&error_description=untrusted-provider-message',
  );

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Something went wrong. Please try again.',
  );
  expect(
    screen.queryByText('untrusted-provider-message'),
  ).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(localStorage.getItem('access_token')).toBeNull();
});

test('never accepts a token supplied in the callback URL', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 401 }));
  renderCallback('/google/callback?access_token=forged-jwt');

  await screen.findByRole('alert');
  expect(localStorage.getItem('access_token')).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/auth/oidc/complete');
});

test('requires local credentials after 409 instead of automatically linking the accounts', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 409 }));
  await openLinkingForm();

  expect(screen.getByLabelText('Email address')).toBeVisible();
  expect(screen.getByLabelText('Password')).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('access_token')).toBeNull();
});

test('logs in locally and links Google using both the AREA bearer token and cookies', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ access_token: 'local-area-jwt' }))
    .mockResolvedValueOnce(Response.json(USER))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  await openLinkingForm();
  await submitLocalCredentials();

  expect(await screen.findByText(`Home: ${USER.email}`)).toBeVisible();
  expect(fetchMock).toHaveBeenNthCalledWith(
    4,
    'http://api.test/auth/oidc/link',
    {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: 'Bearer local-area-jwt' },
    },
  );
  expect(localStorage.getItem('access_token')).toBe('local-area-jwt');
});

test('stays on the linking form until the association is confirmed', async () => {
  let finishLink!: (response: Response) => void;
  fetchMock
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ access_token: 'local-area-jwt' }))
    .mockResolvedValueOnce(Response.json(USER))
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finishLink = resolve;
      }),
    );
  await openLinkingForm();
  await submitLocalCredentials();

  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
  expect(screen.queryByText(`Home: ${USER.email}`)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Password')).toBeVisible();

  await act(async () => {
    finishLink(new Response(null, { status: 204 }));
  });
  expect(await screen.findByText(`Home: ${USER.email}`)).toBeVisible();
});

test.each([401, 409, 503])(
  'shows a linking error after a %i response without reporting incorrect credentials',
  async (status) => {
    fetchMock
      .mockResolvedValueOnce(Response.json({}, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ access_token: 'local-area-jwt' }))
      .mockResolvedValueOnce(Response.json(USER))
      .mockResolvedValueOnce(Response.json({}, { status }));
    await openLinkingForm();
    await submitLocalCredentials();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Google account linking failed.',
    );
    expect(screen.queryByText(`Home: ${USER.email}`)).not.toBeInTheDocument();
    expect(localStorage.getItem('access_token')).toBe('local-area-jwt');
  },
);

test('does not attempt linking when local credentials are refused', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }));
  await openLinkingForm();
  await submitLocalCredentials();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Invalid credentials or email not verified.',
  );
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem('access_token')).toBeNull();
});

test('still asks for local credentials when an older AREA session already exists', async () => {
  localStorage.setItem('access_token', 'old-jwt');
  fetchMock
    .mockResolvedValueOnce(
      Response.json({ id: 'old-user', email: 'old@area.dev' }),
    )
    .mockResolvedValueOnce(Response.json({}, { status: 409 }));
  await openLinkingForm();

  expect(screen.getByLabelText('Password')).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(
    fetchMock.mock.calls.some(([url]) =>
      String(url).endsWith('/auth/oidc/link'),
    ),
  ).toBe(false);
});
