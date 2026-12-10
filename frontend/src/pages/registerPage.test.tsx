import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderPage } from '../test/renderPage';
import { CheckEmailPage } from './checkEmailPage';
import { RegisterPage } from './registerPage';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  renderPage('/register', {
    '/register': <RegisterPage />,
    '/register/check-email': <CheckEmailPage />,
  });
});

async function submit(email: string, password: string, confirm = password) {
  const fields = [
    ['Email address', email],
    ['Password', password],
    ['Confirm password', confirm],
  ];

  for (const [label, value] of fields) {
    const field = screen.getByLabelText(label);

    await userEvent.clear(field);
    await userEvent.type(field, value);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
}

test('shows the errors and sends nothing when the form is invalid', async () => {
  await submit('not-an-email', 'short', 'other');

  expect(screen.getByText(/Enter a valid email address/)).toBeVisible();
  expect(screen.getByText(/at least 12 characters/)).toBeVisible();
  expect(screen.getByText('Passwords do not match.')).toBeVisible();
  expect(screen.getByLabelText('Email address')).toHaveFocus();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('creates the account and asks to check the mailbox', async () => {
  fetchMock.mockResolvedValue(new Response('{}', { status: 201 }));
  await submit('user@area.dev', 'a-long-password');

  expect(await screen.findByText(/sent to user@area.dev/)).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(
    'http://api.test/auth/register',
    expect.objectContaining({
      body: '{"email":"user@area.dev","password":"a-long-password"}',
    }),
  );
});

test.each(['user+area@gmail.com', 'user@etu.univ-lyon1.fr'])(
  'accepts the address %s',
  async (email) => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 201 }));
    await submit(email, 'a-long-password');

    expect(fetchMock).toHaveBeenCalledOnce();
  },
);

test('accepts the same email again after a refusal', async () => {
  fetchMock.mockResolvedValue(new Response('{}', { status: 409 }));

  await submit('user@area.dev', 'a-long-password');
  expect(await screen.findByText(/already in use/)).toBeVisible();
  await submit('user@area.dev', 'a-long-password');
  expect(await screen.findByText(/already in use/)).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
