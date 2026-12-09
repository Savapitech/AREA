import { screen } from '@testing-library/react';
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
