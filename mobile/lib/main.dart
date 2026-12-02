import 'package:google_fonts/google_fonts.dart';
import 'package:material_ui/material_ui.dart';

import 'l10n/app_localizations.dart';
import 'pages/login_page.dart';
import 'pages/register_page.dart';
import 'storage/app_storage.dart';
import 'widgets/top_bar_actions.dart';

void main() {
  runApp(const MyApp());
}

enum _AuthScreen { login, register }

class MyApp extends StatefulWidget {
  const MyApp({
    super.key,
    this.storage = const SecureAppStorage(),
    this.initialLocale,
    this.useGoogleFonts = true,
  });

  final AppStorage storage;
  final Locale? initialLocale;
  final bool useGoogleFonts;

  @override
  State<MyApp> createState() => _MyAppState();
}

class _MyAppState extends State<MyApp> {
  Locale? _locale;
  String _serverUrl = defaultServerUrl();
  _AuthScreen _authScreen = _AuthScreen.login;

  @override
  void initState() {
    super.initState();
    _locale = widget.initialLocale;
    _loadServerUrl();
  }

  Future<void> _loadServerUrl() async {
    final savedUrl = await widget.storage.readServerUrl();
    if (savedUrl != null && savedUrl.isNotEmpty && mounted) {
      setState(() => _serverUrl = savedUrl);
    }
  }

  Future<void> _updateServerUrl(String url) async {
    await widget.storage.writeServerUrl(url);
    if (!mounted) return;
    setState(() => _serverUrl = url);
  }

  void _toggleLanguage(BuildContext innerContext) {
    final current = AppLocalizations.of(innerContext).localeName;
    setState(() {
      _locale = Locale(current.startsWith('fr') ? 'en' : 'fr');
    });
  }

  @override
  Widget build(BuildContext context) {
    final baseTheme = ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF2563EB)),
    );
    final theme = widget.useGoogleFonts
        ? baseTheme.copyWith(
            textTheme: GoogleFonts.montserratTextTheme(baseTheme.textTheme),
          )
        : baseTheme;

    return MaterialApp(
      debugShowCheckedModeBanner: false,
      locale: _locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        ...GlobalMaterialLocalizations.delegates,
      ],
      theme: theme,
      home: Builder(
        builder: (innerContext) {
          final t = AppLocalizations.of(innerContext);
          return Scaffold(
            appBar: AppBar(
              title: Text(t.appTitle),
              actions: [
                TopBarActions(
                  serverUrl: _serverUrl,
                  onServerUrlChanged: _updateServerUrl,
                  onToggleLanguage: () => _toggleLanguage(innerContext),
                ),
              ],
            ),
            body: switch (_authScreen) {
              _AuthScreen.login => LoginPage(
                onGoToRegister: () =>
                    setState(() => _authScreen = _AuthScreen.register),
              ),
              _AuthScreen.register => RegisterPage(
                onGoToLogin: () =>
                    setState(() => _authScreen = _AuthScreen.login),
              ),
            },
          );
        },
      ),
    );
  }
}
