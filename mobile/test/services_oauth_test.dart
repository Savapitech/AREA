import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:mobile/api/api_client.dart';
import 'package:mobile/api/oauth_browser_auth.dart';
import 'package:mobile/l10n/app_localizations.dart';
import 'package:mobile/pages/services_page.dart';

Widget _wrapWithApp(Widget child) {
  return MaterialApp(
    locale: const Locale('fr'),
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: const [
      AppLocalizations.delegate,
      ...GlobalMaterialLocalizations.delegates,
    ],
    home: Scaffold(body: child),
  );
}

void main() {
  test(
    'getOAuthAuthorizationUrl requests client=mobile with Bearer auth',
    () async {
      Uri? requestedUri;
      String? authHeader;

      final mockHttp = MockClient((request) async {
        requestedUri = request.url;
        authHeader = request.headers['Authorization'];
        return http.Response(
          jsonEncode({
            'authorizationUrl':
                'http://localhost:3000/oauth/github/start?ticket=t123',
          }),
          200,
        );
      });

      final api = ApiClient(
        baseUrl: 'http://10.0.2.2:3000',
        token: 'jwt-mobile-token',
        httpClient: mockHttp,
      );

      final url = await api.getOAuthAuthorizationUrl('github');

      expect(requestedUri?.path, '/oauth/github/connect');
      expect(requestedUri?.queryParameters['client'], 'mobile');
      expect(authHeader, 'Bearer jwt-mobile-token');
      expect(url, 'http://localhost:3000/oauth/github/start?ticket=t123');
    },
  );

  testWidgets(
    'connects a service via system browser handoff and refreshes its state',
    (tester) async {
      bool githubConnected = false;
      String? launchedUrl;
      String? launchedScheme;

      final mockHttp = MockClient((request) async {
        if (request.url.path == '/oauth/connections' &&
            request.method == 'GET') {
          return http.Response(
            jsonEncode([
              {
                'service': 'github',
                'connected': githubConnected,
                'reconnectRequired': false,
                'available': true,
              },
              {
                'service': 'discord',
                'connected': false,
                'reconnectRequired': false,
                'available': false,
              },
            ]),
            200,
          );
        }
        if (request.url.path == '/oauth/github/connect' &&
            request.url.queryParameters['client'] == 'mobile') {
          return http.Response(
            jsonEncode({
              'authorizationUrl':
                  'http://localhost:3000/oauth/github/start?ticket=ticket-abc',
            }),
            200,
          );
        }
        return http.Response('Not Found', 404);
      });

      Future<String> fakeBrowserAuth({
        required String url,
        required String callbackUrlScheme,
      }) async {
        launchedUrl = url;
        launchedScheme = callbackUrlScheme;
        githubConnected = true;
        return 'area://oauth/callback?connected=github';
      }

      final api = ApiClient(
        baseUrl: 'http://localhost:3000',
        token: 'jwt-token',
        httpClient: mockHttp,
      );

      await tester.pumpWidget(
        _wrapWithApp(
          ServicesScreen(api: api, oauthAuthenticator: fakeBrowserAuth),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Non connecté'), findsOneWidget);
      expect(find.text('Indisponible'), findsOneWidget);

      await tester.tap(find.widgetWithText(FilledButton, 'Connecter'));
      await tester.pumpAndSettle();

      expect(
        launchedUrl,
        'http://localhost:3000/oauth/github/start?ticket=ticket-abc',
      );
      expect(launchedScheme, areaOAuthCallbackScheme);
      expect(find.text('Connecté'), findsOneWidget);
      expect(find.text('Déconnecter'), findsOneWidget);
      expect(find.text('GitHub connecté.'), findsOneWidget);
    },
  );

  testWidgets('shows an error snackbar when the OAuth callback reports error', (
    tester,
  ) async {
    final mockHttp = MockClient((request) async {
      if (request.url.path == '/oauth/connections') {
        return http.Response(
          jsonEncode([
            {
              'service': 'github',
              'connected': true,
              'reconnectRequired': true,
              'available': true,
            },
          ]),
          200,
        );
      }
      if (request.url.path == '/oauth/github/connect') {
        return http.Response(
          jsonEncode({
            'authorizationUrl':
                'http://localhost:3000/oauth/github/start?ticket=ticket-err',
          }),
          200,
        );
      }
      return http.Response('Not Found', 404);
    });

    final api = ApiClient(
      baseUrl: 'http://localhost:3000',
      token: 'jwt-token',
      httpClient: mockHttp,
    );

    await tester.pumpWidget(
      _wrapWithApp(
        ServicesScreen(
          api: api,
          oauthAuthenticator: ({
            required url,
            required callbackUrlScheme,
          }) async => 'area://oauth/callback?error=oauth',
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.widgetWithText(FilledButton, 'Reconnecter'));
    await tester.pumpAndSettle();

    expect(find.text('Impossible de connecter le service.'), findsOneWidget);
    expect(find.text('Reconnexion requise'), findsOneWidget);
  });

  testWidgets('silently resets pending state when user cancels the browser', (
    tester,
  ) async {
    final mockHttp = MockClient((request) async {
      if (request.url.path == '/oauth/connections') {
        return http.Response(
          jsonEncode([
            {
              'service': 'github',
              'connected': false,
              'reconnectRequired': false,
              'available': true,
            },
          ]),
          200,
        );
      }
      if (request.url.path == '/oauth/github/connect') {
        return http.Response(
          jsonEncode({
            'authorizationUrl':
                'http://localhost:3000/oauth/github/start?ticket=ticket-cancel',
          }),
          200,
        );
      }
      return http.Response('Not Found', 404);
    });

    final api = ApiClient(
      baseUrl: 'http://localhost:3000',
      token: 'jwt-token',
      httpClient: mockHttp,
    );

    await tester.pumpWidget(
      _wrapWithApp(
        ServicesScreen(
          api: api,
          oauthAuthenticator:
              ({required url, required callbackUrlScheme}) async {
                throw PlatformException(
                  code: 'CANCELED',
                  message: 'User canceled',
                );
              },
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.widgetWithText(FilledButton, 'Connecter'));
    await tester.pumpAndSettle();

    expect(find.text('Impossible de connecter le service.'), findsNothing);
    expect(find.text('Non connecté'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Connecter'), findsOneWidget);
  });
}
