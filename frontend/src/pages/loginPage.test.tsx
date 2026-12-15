import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { ProtectedRoute } from '../router/protectedRoutes';
import { renderPage } from '../test/renderPage';
import { LoginPage } from './loginPage';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

async function submit() {
  await userEvent.type(screen.getByLabelText('Email address'), 'user@area.dev');
  await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

test('logs in, keeps the token and opens the home page', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({ access_token: 'jwt' }))
    .mockResolvedValueOnce(Response.json({ id: '1', email: 'user@area.dev' }));
  renderPage('/login', { '/login': <LoginPage />, '/': <p>Home</p> });
  await submit();

  expect(await screen.findByText('Home')).toBeVisible();
  expect(localStorage.getItem('access_token')).toBe('jwt');
});

test('shows an error when the credentials are refused', async () => {
  fetchMock.mockResolvedValue(new Response('{}', { status: 401 }));
  renderPage('/login', { '/login': <LoginPage />, '/': <p>Home</p> });
  await submit();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Invalid credentials or email not verified.',
  );
  expect(localStorage.getItem('access_token')).toBeNull();
});

test('a protected page sends an anonymous visitor to the login', async () => {
  renderPage('/', { '/login': <LoginPage />, '/': <ProtectedRoute /> });

  expect(await screen.findByRole('heading')).toHaveTextContent('Sign in');
});

/** Observes navigation without asking jsdom to leave the test document. */
function observeGoogleNavigation() {
  const assign = vi.fn();
  const browserWindow = window;
  const location = {
    origin: 'http://localhost:3001',
    href: 'http://localhost:3001/login',
    assign,
  };
  vi.stubGlobal(
    'window',
    new Proxy(browserWindow, {
      get(target, property) {
        if (property === 'location') return location;
        return Reflect.get(target, property, target);
      },
    }),
  );
  return assign;
}

test('starts Google authentication without requiring the local email and password', async () => {
  const assign = observeGoogleNavigation();
  const googleURL =
    'https://accounts.google.com/o/oauth2/v2/auth?state=test-state';
  fetchMock.mockResolvedValueOnce(
    Response.json({ url: googleURL, redirect: false }),
  );
  renderPage('/login', { '/login': <LoginPage /> });

  await userEvent.click(
    screen.getByRole('button', { name: 'Continue with Google' }),
  );

  await waitFor(() => expect(assign).toHaveBeenCalledWith(googleURL));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    'http://api.test/auth/oidc/sign-in/social',
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'google',
        callbackURL: 'http://localhost:3001/google/callback',
        errorCallbackURL: 'http://localhost:3001/google/callback',
        disableRedirect: true,
      }),
    },
  );
});

test('disables both sign-in actions while the Google request is pending', async () => {
  observeGoogleNavigation();
  let finishRequest!: (response: Response) => void;
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finishRequest = resolve;
    }),
  );
  renderPage('/login', { '/login': <LoginPage /> });

  await userEvent.click(
    screen.getByRole('button', { name: 'Continue with Google' }),
  );

  expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Loading...' })).toBeDisabled();
  expect(fetchMock).toHaveBeenCalledTimes(1);

  finishRequest(Response.json({}, { status: 503 }));
  await screen.findByRole('alert');
  expect(
    screen.getByRole('button', { name: 'Continue with Google' }),
  ).toBeEnabled();
});

test.each([400, 503])(
  'shows an error and allows retrying when Google sign-in returns %i',
  async (status) => {
    const assign = observeGoogleNavigation();
    fetchMock.mockResolvedValueOnce(Response.json({}, { status }));
    renderPage('/login', { '/login': <LoginPage /> });

    await userEvent.click(
      screen.getByRole('button', { name: 'Continue with Google' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
    expect(assign).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Continue with Google' }),
    ).toBeEnabled();
  },
);

test.each([
  'https://attacker.example/',
  'https://accounts.google.com.attacker.example/',
  'http://accounts.google.com/',
  'javascript:alert(1)',
  'not-a-url',
])('refuses an unsafe authorization URL: %s', async (url) => {
  const assign = observeGoogleNavigation();
  fetchMock.mockResolvedValueOnce(Response.json({ url }));
  renderPage('/login', { '/login': <LoginPage /> });

  await userEvent.click(
    screen.getByRole('button', { name: 'Continue with Google' }),
  );

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Something went wrong. Please try again.',
  );
  expect(assign).not.toHaveBeenCalled();
  expect(localStorage.getItem('access_token')).toBeNull();
});

test('shows a recoverable error when the Google request cannot reach the server', async () => {
  const assign = observeGoogleNavigation();
  fetchMock.mockRejectedValueOnce(new TypeError('Network unavailable'));
  renderPage('/login', { '/login': <LoginPage /> });

  await userEvent.click(
    screen.getByRole('button', { name: 'Continue with Google' }),
  );

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Something went wrong. Please try again.',
  );
  expect(assign).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Continue with Google' }),
  ).toBeEnabled();
});
