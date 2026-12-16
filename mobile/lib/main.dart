import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'api/api_client.dart';
import 'api/models.dart';
import 'api/oauth_browser_auth.dart';
import 'l10n/app_localizations.dart';
import 'pages/check_email_page.dart';
import 'pages/home_page.dart';
import 'pages/login_page.dart';
import 'pages/register_page.dart';
import 'storage/app_storage.dart';
import 'widgets/top_bar_actions.dart';

void main() {
  runApp(const MyApp());
}

enum _AuthScreen { login, register, checkEmail }

class MyApp extends StatefulWidget {
  const MyApp({
    super.key,
    this.storage = const SecureAppStorage(),
    this.httpClient,
    this.oauthAuthenticator,
    this.initialLocale,
    this.useGoogleFonts = true,
  });

  final AppStorage storage;
  final http.Client? httpClient;
  final OAuthBrowserAuthenticator? oauthAuthenticator;
  final Locale? initialLocale;
  final bool useGoogleFonts;

  @override
  State<MyApp> createState() => _MyAppState();
}

class _MyAppState extends State<MyApp> {
  late final ApiClient _api;
  Locale? _locale;
  String _serverUrl = defaultServerUrl();
  User? _user;
  bool _restoringSession = true;
  _AuthScreen _authScreen = _AuthScreen.login;
  String? _registeredEmail;

  @override
  void initState() {
    super.initState();
    _locale = widget.initialLocale;
    _api = ApiClient(baseUrl: _serverUrl, httpClient: widget.httpClient);
    _restoreState();
  }

  Future<void> _restoreState() async {
    final savedUrl = await widget.storage.readServerUrl();
    if (savedUrl != null && savedUrl.isNotEmpty) {
      _serverUrl = savedUrl;
      _api.baseUrl = savedUrl;
    }

    final savedToken = await widget.storage.readToken();
    if (savedToken != null && savedToken.isNotEmpty) {
      _api.token = savedToken;
      try {
        final currentUser = await _api.getMe();
        if (mounted) {
          setState(() {
            _user = currentUser;
            _restoringSession = false;
          });
        }
        return;
      } catch (_) {
        _api.token = null;
        await widget.storage.deleteToken();
      }
    }

    if (mounted) {
      setState(() => _restoringSession = false);
    }
  }

  Future<void> _updateServerUrl(String url) async {
    await widget.storage.writeServerUrl(url);
    if (!mounted) return;
    setState(() {
      _serverUrl = url;
      _api.baseUrl = url;
    });
  }

  void _toggleLanguage(BuildContext innerContext) {
    final current = AppLocalizations.of(innerContext).localeName;
    setState(() {
      _locale = Locale(current.startsWith('fr') ? 'en' : 'fr');
    });
  }

  Future<void> _login(String email, String password) async {
    final auth = await _api.login(LoginDto(email: email, password: password));
    _api.token = auth.accessToken;
    await widget.storage.writeToken(auth.accessToken);

    try {
      final currentUser = await _api.getMe();
      if (!mounted) return;
      setState(() => _user = currentUser);
    } catch (_) {
      _api.token = null;
      await widget.storage.deleteToken();
      rethrow;
    }
  }

  Future<void> _loginWithGoogle() async {
    final authenticator =
        widget.oauthAuthenticator ?? defaultOAuthBrowserAuthenticator;

    final String callbackUrl;
    try {
      callbackUrl = await authenticator(
        url: _api.getGoogleMobileLoginUrl().toString(),
        callbackUrlScheme: areaOAuthCallbackScheme,
      );
    } on PlatformException catch (e) {
      if (e.code.toUpperCase() == 'CANCELED') {
        throw const GoogleLoginException('cancelled');
      }
      throw const GoogleLoginException('failed');
    }

    final uri = Uri.tryParse(callbackUrl);
    if (uri == null || uri.scheme != areaOAuthCallbackScheme) {
      throw const GoogleLoginException('failed');
    }

    final error = uri.queryParameters['error'];
    if (error != null && error.isNotEmpty) {
      throw GoogleLoginException(error);
    }

    final ticket = uri.queryParameters['ticket'];
    if (ticket == null || ticket.isEmpty) {
      throw const GoogleLoginException('failed');
    }

    final auth = await _api.exchangeGoogleMobileTicket(ticket);
    _api.token = auth.accessToken;
    await widget.storage.writeToken(auth.accessToken);

    try {
      final currentUser = await _api.getMe();
      if (!mounted) return;
      setState(() => _user = currentUser);
    } catch (_) {
      _api.token = null;
      await widget.storage.deleteToken();
      rethrow;
    }
  }

  Future<void> _logout() async {
    _api.token = null;
    await widget.storage.deleteToken();
    if (!mounted) return;
    setState(() {
      _user = null;
      _authScreen = _AuthScreen.login;
    });
  }

  Widget _buildBody() {
    if (_restoringSession) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_user != null) {
      return HomePage(
        user: _user!,
        api: _api,
        onLogout: _logout,
        oauthAuthenticator: widget.oauthAuthenticator,
      );
    }

    return switch (_authScreen) {
      _AuthScreen.login => LoginPage(
        onLogin: _login,
        onGoogleLogin: _loginWithGoogle,
        onGoToRegister: () =>
            setState(() => _authScreen = _AuthScreen.register),
      ),
      _AuthScreen.register => RegisterPage(
        api: _api,
        onRegistered: (email) => setState(() {
          _registeredEmail = email;
          _authScreen = _AuthScreen.checkEmail;
        }),
        onGoToLogin: () => setState(() => _authScreen = _AuthScreen.login),
      ),
      _AuthScreen.checkEmail => CheckEmailPage(
        email: _registeredEmail,
        onBackToLogin: () => setState(() => _authScreen = _AuthScreen.login),
      ),
    };
  }

  @override
  Widget build(BuildContext context) {
    const colorScheme = ColorScheme(
      brightness: Brightness.light,
      primary: Color(0xFF000000),
      onPrimary: Color(0xFFFFFFFF),
      secondary: Color(0xFF333333),
      onSecondary: Color(0xFFFFFFFF),
      error: Color(0xFFB00020),
      onError: Color(0xFFFFFFFF),
      errorContainer: Color(0xFFFDF2F2),
      onErrorContainer: Color(0xFFB00020),
      surface: Color(0xFFFFFFFF),
      onSurface: Color(0xFF000000),
      onSurfaceVariant: Color(0xFF4A4A4A),
      surfaceContainerHighest: Color(0xFFF5F5F5),
      outline: Color(0xFF767676),
      outlineVariant: Color(0xFFE5E5E5),
    );
    final baseTheme = ThemeData(
      colorScheme: colorScheme,
      scaffoldBackgroundColor: colorScheme.surface,
      appBarTheme: AppBarTheme(
        backgroundColor: colorScheme.surface,
        foregroundColor: colorScheme.onSurface,
        surfaceTintColor: Colors.transparent,
        shape: Border(bottom: BorderSide(color: colorScheme.outlineVariant)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colorScheme.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: const Color(0xFFF5F5F5),
      ),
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
            body: _buildBody(),
          );
        },
      ),
    );
  }
}
