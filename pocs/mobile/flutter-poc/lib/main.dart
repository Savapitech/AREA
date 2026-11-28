import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'l10n/app_localizations.dart';

void main() => runApp(const App());

class App extends StatefulWidget {
  const App({super.key});

  @override
  State<App> createState() => _AppState();
}

class _AppState extends State<App> {
  Locale? _locale; // null: follow the phone language

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      locale: _locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [AppLocalizations.delegate, ...GlobalMaterialLocalizations.delegates],
      home: HomePage(
        onSwitchLanguage: (current) => setState(() => _locale = Locale(current == 'fr' ? 'en' : 'fr')),
      ),
    );
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.onSwitchLanguage});

  final ValueChanged<String> onSwitchLanguage;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  final _server = TextEditingController(text: 'http://10.0.2.2:13000');
  final _email = TextEditingController(text: 'mobile@area.dev');
  final _password = TextEditingController(text: 'mobile-password');
  String? _user;
  String _error = '';
  List<String> _events = [];

  Future<void> _run(Future<void> Function(Api api) action) async {
    final api = Api(_server.text.trim());
    try {
      await action(api);
      await api.login(_email.text, _password.text);
      final user = await api.me();
      final events = await api.events();
      setState(() {
        _user = user;
        _error = '';
        _events = events;
      });
    } catch (e) {
      setState(() => _error = '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(t.title),
        actions: [
          TextButton(
            onPressed: () => widget.onSwitchLanguage(t.localeName),
            child: Text(t.otherLanguage),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(controller: _server, decoration: InputDecoration(labelText: t.server)),
          TextField(controller: _email, decoration: InputDecoration(labelText: t.email)),
          TextField(controller: _password, decoration: InputDecoration(labelText: t.password), obscureText: true),
          const SizedBox(height: 16),
          FilledButton(onPressed: () => _run((api) async {}), child: Text(t.logIn)),
          OutlinedButton(
            onPressed: () => _run((api) => api.register(_email.text, _password.text)),
            child: Text(t.register),
          ),
          const SizedBox(height: 16),
          if (_user != null) Text(t.loggedInAs(_user!)),
          Text(_error),
          for (final event in _events) Text(event),
        ],
      ),
    );
  }
}
