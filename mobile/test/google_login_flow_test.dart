import 'dart:convert';
import 'dart:ui';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/main.dart';
import 'package:mobile/storage/app_storage.dart';

class _InMemoryStorage implements AppStorage {
  String? token;
  String? serverUrl;

  @override
  Future<void> deleteToken() async => token = null;

  @override
  Future<String?> readServerUrl() async => serverUrl;

  @override
  Future<String?> readToken() async => token;

  @override
  Future<void> writeServerUrl(String url) async => serverUrl = url;

  @override
  Future<void> writeToken(String value) async => token = value;
}

void main() {
  testWidgets('Google login succeeds, stores token, and opens home', (
    tester,
  ) async {
    final storage = _InMemoryStorage()..serverUrl = 'http://127.0.0.1:3000';
    String? openedUrl;
    String? usedScheme;
    String? exchangedTicket;

    final client = MockClient((request) async {
      if (request.method == 'POST' &&
          request.url.path == '/auth/oidc/mobile/exchange') {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        exchangedTicket = body['ticket'] as String?;
        return http.Response(
          jsonEncode({
            'access_token': 'jwt-google-123',
            'token_type': 'Bearer',
            'expires_in': 3600,
          }),
          200,
        );
      }

      if (request.method == 'GET' && request.url.path == '/auth/me') {
        expect(request.headers['Authorization'], 'Bearer jwt-google-123');
        return http.Response(
          jsonEncode({'id': 'user-1', 'email': 'google@area.dev'}),
          200,
        );
      }

      if (request.method == 'GET' && request.url.path == '/workflows') {
        return http.Response(jsonEncode([]), 200);
      }

      return http.Response('Not found', 404);
    });

    await tester.pumpWidget(
      MyApp(
        storage: storage,
        httpClient: client,
        initialLocale: const Locale('en'),
        useGoogleFonts: false,
        oauthAuthenticator: ({
          required String url,
          required String callbackUrlScheme,
        }) async {
          openedUrl = url;
          usedScheme = callbackUrlScheme;
          return 'area://auth/google?ticket=one-time-ticket-42';
        },
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();

    expect(openedUrl, 'http://127.0.0.1:3000/auth/oidc/mobile/start');
    expect(usedScheme, 'area');
    expect(exchangedTicket, 'one-time-ticket-42');
    expect(storage.token, 'jwt-google-123');
    expect(find.text('Continue with Google'), findsNothing);
  });

  testWidgets('Google login cancellation stays on login with message', (
    tester,
  ) async {
    final storage = _InMemoryStorage()..serverUrl = 'http://127.0.0.1:3000';
    final client = MockClient((_) async => http.Response('Not found', 404));

    await tester.pumpWidget(
      MyApp(
        storage: storage,
        httpClient: client,
        initialLocale: const Locale('en'),
        useGoogleFonts: false,
        oauthAuthenticator: ({
          required String url,
          required String callbackUrlScheme,
        }) async {
          throw PlatformException(code: 'CANCELED');
        },
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();

    expect(storage.token, isNull);
    expect(find.text('Google sign-in was cancelled.'), findsOneWidget);
  });

  testWidgets('Google login conflict callback displays linking error', (
    tester,
  ) async {
    final storage = _InMemoryStorage()..serverUrl = 'http://127.0.0.1:3000';
    final client = MockClient((_) async => http.Response('Not found', 404));

    await tester.pumpWidget(
      MyApp(
        storage: storage,
        httpClient: client,
        initialLocale: const Locale('en'),
        useGoogleFonts: false,
        oauthAuthenticator: ({
          required String url,
          required String callbackUrlScheme,
        }) async {
          return 'area://auth/google?error=conflict';
        },
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();

    expect(storage.token, isNull);
    expect(
      find.text(
        'An account already exists with this email. Log in with your password to link Google.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('Google login shows error when ticket exchange fails', (
    tester,
  ) async {
    final storage = _InMemoryStorage()..serverUrl = 'http://127.0.0.1:3000';
    final client = MockClient((request) async {
      if (request.url.path == '/auth/oidc/mobile/exchange') {
        return http.Response('Invalid ticket', 401);
      }
      return http.Response('Not found', 404);
    });

    await tester.pumpWidget(
      MyApp(
        storage: storage,
        httpClient: client,
        initialLocale: const Locale('en'),
        useGoogleFonts: false,
        oauthAuthenticator: ({
          required String url,
          required String callbackUrlScheme,
        }) async {
          return 'area://auth/google?ticket=expired-ticket';
        },
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();

    expect(storage.token, isNull);
    expect(
      find.text('Google sign-in failed. Please try again.'),
      findsOneWidget,
    );
  });
}
