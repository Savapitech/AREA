import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:mobile/main.dart';
import 'package:mobile/storage/app_storage.dart';

void main() {
  testWidgets('switches language between English and French', (tester) async {
    final storage = MemoryAppStorage();
    await tester.pumpWidget(
      MyApp(
        storage: storage,
        initialLocale: const Locale('en'),
        useGoogleFonts: false,
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Sign in'), findsWidgets);
    expect(find.text('FR'), findsOneWidget);

    await tester.tap(find.text('FR'));
    await tester.pumpAndSettle();

    expect(find.text('Connexion'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
    expect(find.text('EN'), findsOneWidget);
  });

  testWidgets('updates and persists server URL from header dialog', (
    tester,
  ) async {
    final storage = MemoryAppStorage(initialServerUrl: 'http://10.0.2.2:4242');
    await tester.pumpWidget(
      MyApp(
        storage: storage,
        initialLocale: const Locale('fr'),
        useGoogleFonts: false,
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.dns_outlined));
    await tester.pumpAndSettle();

    expect(find.text('Adresse du serveur'), findsOneWidget);
    await tester.enterText(
      find.widgetWithText(TextField, 'http://10.0.2.2:4242'),
      'http://192.168.1.10:4242',
    );
    await tester.tap(find.text('Enregistrer'));
    await tester.pumpAndSettle();

    expect(await storage.readServerUrl(), 'http://192.168.1.10:4242');
  });

  testWidgets('validates registration form and navigates to check email', (
    tester,
  ) async {
    String? registeredEmail;
    final mockClient = MockClient((request) async {
      if (request.url.path == '/auth/register' && request.method == 'POST') {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        registeredEmail = body['email'] as String;
        return http.Response('{}', 201);
      }
      return http.Response('Not Found', 404);
    });

    await tester.pumpWidget(
      MyApp(
        storage: MemoryAppStorage(),
        httpClient: mockClient,
        initialLocale: const Locale('fr'),
        useGoogleFonts: false,
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Créer un compte'));
    await tester.pumpAndSettle();

    expect(find.text('Inscription'), findsOneWidget);

    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'user@area.dev');
    await tester.enterText(fields.at(1), 'short');
    await tester.enterText(fields.at(2), 'short');
    await tester.tap(find.text("S'inscrire"));
    await tester.pumpAndSettle();

    expect(
      find.text('Le mot de passe doit contenir au moins 12 caractères.'),
      findsOneWidget,
    );

    await tester.enterText(fields.at(1), 'motdepassevalide123');
    await tester.enterText(fields.at(2), 'autrechose12345');
    await tester.tap(find.text("S'inscrire"));
    await tester.pumpAndSettle();

    expect(
      find.text('Les mots de passe ne correspondent pas.'),
      findsOneWidget,
    );

    await tester.enterText(fields.at(2), 'motdepassevalide123');
    await tester.tap(find.text("S'inscrire"));
    await tester.pumpAndSettle();

    expect(registeredEmail, 'user@area.dev');
    expect(find.text('Vérifiez vos emails'), findsOneWidget);
    expect(
      find.text('Un lien de confirmation a été envoyé à user@area.dev.'),
      findsOneWidget,
    );

    await tester.tap(find.text('Retour à la connexion'));
    await tester.pumpAndSettle();
    expect(find.text('Connexion'), findsOneWidget);
  });

  testWidgets('logs in, stores token in secure storage, and logs out', (
    tester,
  ) async {
    final storage = MemoryAppStorage();
    final mockClient = MockClient((request) async {
      if (request.url.path == '/auth/login' && request.method == 'POST') {
        return http.Response(
          jsonEncode({
            'access_token': 'jwt-test-token',
            'token_type': 'Bearer',
            'expires_in': 3600,
          }),
          201,
        );
      }
      if (request.url.path == '/auth/me' && request.method == 'GET') {
        if (request.headers['Authorization'] == 'Bearer jwt-test-token') {
          return http.Response(
            jsonEncode({'id': '1', 'email': 'arthur@area.dev'}),
            200,
          );
        }
        return http.Response('Unauthorized', 401);
      }
      if (request.url.path == '/workflows' && request.method == 'GET') {
        return http.Response('[]', 200);
      }
      return http.Response('Not Found', 404);
    });

    await tester.pumpWidget(
      MyApp(
        storage: storage,
        httpClient: mockClient,
        initialLocale: const Locale('fr'),
        useGoogleFonts: false,
      ),
    );
    await tester.pumpAndSettle();

    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'arthur@area.dev');
    await tester.enterText(fields.at(1), 'motdepassevalide123');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(await storage.readToken(), 'jwt-test-token');
    await tester.tap(find.text('Compte'));
    await tester.pumpAndSettle();
    expect(find.text('Connecté en tant que arthur@area.dev'), findsOneWidget);

    await tester.tap(find.text('Se déconnecter'));
    await tester.pumpAndSettle();

    expect(await storage.readToken(), isNull);
    expect(find.text('Connexion'), findsOneWidget);
  });

  testWidgets('meets accessibility guidelines on login screen', (tester) async {
    final handle = tester.ensureSemantics();
    try {
      await tester.pumpWidget(
        MyApp(
          storage: MemoryAppStorage(),
          initialLocale: const Locale('fr'),
          useGoogleFonts: false,
        ),
      );
      await tester.pumpAndSettle();

      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
    } finally {
      handle.dispose();
    }
  });
}
