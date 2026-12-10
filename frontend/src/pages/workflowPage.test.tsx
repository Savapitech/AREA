import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import * as workflowApi from '../api/workflow';
import { renderPage } from '../test/renderPage';
import { WorkflowsPage } from './workflowPage';

beforeEach(() => {
  vi.spyOn(workflowApi, 'fetchWorkflows').mockResolvedValue([
    {
      id: '1',
      name: 'Incident',
      enabled: false,
      created_at: '2026-12-09',
      updated_at: '2026-12-09',
    },
  ]);
  renderPage('/workflows', { '/workflows': <WorkflowsPage /> });
});

test('enables a workflow', async () => {
  vi.spyOn(workflowApi, 'setWorkflowEnabled').mockResolvedValue(true);
  const toggle = await screen.findByRole('switch');

  expect(toggle).not.toBeChecked();
  await userEvent.click(toggle);
  expect(workflowApi.setWorkflowEnabled).toHaveBeenCalledWith('1', true);
  expect(toggle).toBeChecked();
});

test('keeps a workflow disabled when the server refuses it', async () => {
  vi.spyOn(workflowApi, 'setWorkflowEnabled').mockRejectedValue(
    new Error('invalid'),
  );
  const toggle = await screen.findByRole('switch');

  await userEvent.click(toggle);
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(toggle).not.toBeChecked();
});
