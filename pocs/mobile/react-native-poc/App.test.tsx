import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import App from './App';

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

test('switches the screen from English to French', async () => {
  await render(<App />);
  await fireEvent.press(screen.getByText('Français'));
  expect(screen.getByText('Se connecter')).toBeTruthy();
});
