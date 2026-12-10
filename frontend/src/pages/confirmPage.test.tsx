import { screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { api } from '../api/client';
import { renderPage } from '../test/renderPage';
import { ConfirmPage } from './confirmPage';

test.each([
  [200, 'Email confirmed'],
  [400, 'Invalid link'],
  [500, 'Error'],
])('shows the result of a %i answer', async (status, title) => {
  vi.spyOn(api, 'GET').mockResolvedValue({
    response: new Response(null, { status }),
  } as never);
  renderPage('/confirm?token=abc', { '/confirm': <ConfirmPage /> });

  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  await waitFor(() => expect(document.title).toContain(title));
});
