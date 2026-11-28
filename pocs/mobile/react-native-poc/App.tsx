import { useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { Button, ScrollView, Text, TextInput } from 'react-native';

import { Api } from './api';
import i18n from './i18n';

export default function App() {
  return (
    <I18nextProvider i18n={i18n}>
      <HomePage />
    </I18nextProvider>
  );
}

function HomePage() {
  const { t } = useTranslation();
  const [server, setServer] = useState('http://10.0.2.2:13000');
  const [email, setEmail] = useState('mobile@area.dev');
  const [password, setPassword] = useState('mobile-password');
  const [user, setUser] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [events, setEvents] = useState<string[]>([]);

  async function run(action: (api: Api) => Promise<void>) {
    const api = new Api(server.trim());
    try {
      await action(api);
      await api.login(email, password);
      setUser(await api.me());
      setEvents(await api.events());
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 64, gap: 8 }}>
      <Text style={{ fontSize: 22 }}>{t('title')}</Text>
      <Button title={t('otherLanguage')} onPress={() => i18n.changeLanguage(i18n.language === 'fr' ? 'en' : 'fr')} />
      <TextInput value={server} onChangeText={setServer} placeholder={t('server')} autoCapitalize="none" style={{ borderWidth: 1, padding: 8 }} />
      <TextInput value={email} onChangeText={setEmail} placeholder={t('email')} autoCapitalize="none" style={{ borderWidth: 1, padding: 8 }} />
      <TextInput value={password} onChangeText={setPassword} placeholder={t('password')} secureTextEntry style={{ borderWidth: 1, padding: 8 }} />
      <Button title={t('logIn')} onPress={() => run(async () => {})} />
      <Button title={t('register')} onPress={() => run((api) => api.register(email, password))} />
      {user ? <Text>{t('loggedInAs', { email: user })}</Text> : null}
      <Text>{error}</Text>
      {events.map((event, i) => (
        <Text key={i}>{event}</Text>
      ))}
    </ScrollView>
  );
}
