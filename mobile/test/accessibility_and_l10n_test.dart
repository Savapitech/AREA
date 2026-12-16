import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/l10n/app_localizations_en.dart';
import 'package:mobile/l10n/app_localizations_fr.dart';
import 'package:mobile/main.dart';
import 'package:mobile/storage/app_storage.dart';

class _InMemoryStorage implements AppStorage {
  _InMemoryStorage({this.token});

  String? token;
  String? serverUrl = 'http://127.0.0.1:3000';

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

MockClient _buildMockClient() {
  return MockClient((request) async {
    final path = request.url.path;

    if (request.method == 'POST' && path == '/auth/register') {
      return http.Response(jsonEncode({'ok': true}), 201);
    }

    if (request.method == 'GET' && path == '/auth/me') {
      return http.Response(
        jsonEncode({'id': 'user-1', 'email': 'arthur@area.dev'}),
        200,
      );
    }

    if (request.method == 'GET' && path == '/workflows') {
      return http.Response(
        jsonEncode([
          {
            'id': 'wf-1',
            'name': 'GitHub to Discord',
            'description': 'Posts a Discord message on new issues',
            'enabled': true,
            'services': ['github', 'discord'],
          },
          {
            'id': 'wf-2',
            'name': 'Spotify Liked Backup',
            'description': 'Adds liked tracks to archive playlist',
            'enabled': false,
            'services': ['spotify'],
          },
        ]),
        200,
      );
    }

    if (request.method == 'GET' && path == '/oauth/connections') {
      return http.Response(
        jsonEncode([
          {
            'service': 'github',
            'connected': true,
            'reconnectRequired': false,
            'available': true,
          },
          {
            'service': 'discord',
            'connected': false,
            'reconnectRequired': false,
            'available': true,
          },
          {
            'service': 'spotify',
            'connected': true,
            'reconnectRequired': true,
            'available': true,
          },
          {
            'service': 'slack',
            'connected': false,
            'reconnectRequired': false,
            'available': false,
          },
        ]),
        200,
      );
    }

    if (request.method == 'GET' && path == '/workflows/wf-1/runs') {
      return http.Response(
        jsonEncode([
          {
            'id': 'run-1',
            'status': 'succeeded',
            'createdAt': '2026-12-15T12:00:00.000Z',
            'startedAt': '2026-12-15T12:00:01.000Z',
            'finishedAt': '2026-12-15T12:00:02.500Z',
          },
          {
            'id': 'run-2',
            'status': 'failed',
            'createdAt': '2026-12-15T11:30:00.000Z',
            'startedAt': '2026-12-15T11:30:01.000Z',
            'finishedAt': '2026-12-15T11:30:01.400Z',
          },
        ]),
        200,
      );
    }

    if (request.method == 'GET' && path == '/workflows/wf-1/runs/run-1') {
      return http.Response(
        jsonEncode({
          'id': 'run-1',
          'status': 'succeeded',
          'createdAt': '2026-12-15T12:00:00.000Z',
          'startedAt': '2026-12-15T12:00:01.000Z',
          'finishedAt': '2026-12-15T12:00:02.500Z',
          'event': {'title': 'Bug report'},
          'nodes': [
            {
              'nodeId': 'node-1',
              'name': 'new_issue',
              'type': 'action',
              'service': 'github',
              'operation': 'issue_opened',
              'status': 'succeeded',
              'input': null,
              'output': {'title': 'Bug report'},
              'error': null,
              'startedAt': '2026-12-15T12:00:01.000Z',
              'finishedAt': '2026-12-15T12:00:01.200Z',
            },
            {
              'nodeId': 'node-2',
              'name': 'send_message',
              'type': 'reaction',
              'service': 'discord',
              'operation': 'send_message',
              'status': 'failed',
              'input': {'content': 'Bug report'},
              'output': null,
              'error': 'Discord channel not found',
              'startedAt': '2026-12-15T12:00:01.200Z',
              'finishedAt': '2026-12-15T12:00:02.500Z',
            },
          ],
        }),
        200,
      );
    }

    return http.Response('Not found', 404);
  });
}

Future<void> _expectMeetsAllGuidelines(WidgetTester tester) async {
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  await expectLater(tester, meetsGuideline(textContrastGuideline));
}

void main() {
  for (final locale in const [Locale('en'), Locale('fr')]) {
    final isFr = locale.languageCode == 'fr';
    final l10n = isFr ? AppLocalizationsFr() : AppLocalizationsEn();
    final label = isFr ? 'FR' : 'EN';

    group('Accessibility & L10n ($label)', () {
      testWidgets('Auth flow screens meet all guidelines', (tester) async {
        final handle = tester.ensureSemantics();
        try {
          await tester.pumpWidget(
            MyApp(
              storage: _InMemoryStorage(),
              httpClient: _buildMockClient(),
              initialLocale: locale,
              useGoogleFonts: false,
            ),
          );
          await tester.pumpAndSettle();

          expect(find.text(l10n.loginTitle), findsAtLeastNWidgets(1));
          expect(
            find.widgetWithText(FilledButton, l10n.loginSubmit),
            findsOneWidget,
          );
          await _expectMeetsAllGuidelines(tester);

          await tester.tap(find.text(l10n.loginRegisterLink));
          await tester.pumpAndSettle();
          expect(find.text(l10n.registerTitle), findsAtLeastNWidgets(1));
          expect(
            find.widgetWithText(FilledButton, l10n.registerSubmit),
            findsOneWidget,
          );
          await _expectMeetsAllGuidelines(tester);

          final registerFields = find.byType(TextField);
          expect(registerFields, findsNWidgets(3));
          await tester.enterText(registerFields.at(0), 'new@area.dev');
          await tester.enterText(
            registerFields.at(1),
            'a-very-secure-password',
          );
          await tester.enterText(
            registerFields.at(2),
            'a-very-secure-password',
          );
          await tester.tap(
            find.widgetWithText(FilledButton, l10n.registerSubmit),
          );
          await tester.pumpAndSettle();

          expect(find.text(l10n.checkEmailTitle), findsOneWidget);
          expect(find.text(l10n.checkEmailBackToLogin), findsOneWidget);
          await _expectMeetsAllGuidelines(tester);
        } finally {
          handle.dispose();
        }
      });

      testWidgets('Authenticated screens meet all guidelines', (tester) async {
        final handle = tester.ensureSemantics();
        try {
          await tester.pumpWidget(
            MyApp(
              storage: _InMemoryStorage(token: 'valid-jwt'),
              httpClient: _buildMockClient(),
              initialLocale: locale,
              useGoogleFonts: false,
            ),
          );
          await tester.pumpAndSettle();

          expect(find.text('GitHub to Discord'), findsOneWidget);
          expect(find.text(l10n.workflowStatusActive), findsOneWidget);
          await _expectMeetsAllGuidelines(tester);

          await tester.tap(find.byTooltip(l10n.carouselViewTooltip));
          await tester.pumpAndSettle();
          expect(find.text('GitHub to Discord'), findsOneWidget);
          await _expectMeetsAllGuidelines(tester);

          await tester.tap(find.byTooltip(l10n.listViewTooltip));
          await tester.pumpAndSettle();

          await tester.tap(find.text(l10n.servicesTab));
          await tester.pumpAndSettle();
          expect(find.text(l10n.serviceStatusConnected), findsOneWidget);
          expect(find.text(l10n.serviceStatusDisconnected), findsOneWidget);
          await _expectMeetsAllGuidelines(tester);

          await tester.tap(find.text(l10n.accountTab));
          await tester.pumpAndSettle();
          expect(find.text(l10n.homeTitle), findsOneWidget);
          expect(find.text(l10n.logout), findsOneWidget);
          await _expectMeetsAllGuidelines(tester);

          await tester.tap(find.text(l10n.workflowsTitle));
          await tester.pumpAndSettle();
          await tester.tap(find.text('GitHub to Discord'));
          await tester.pumpAndSettle();

          expect(find.text(l10n.runHistoryTitle), findsOneWidget);
          expect(find.text(l10n.runStatusSucceeded), findsOneWidget);
          expect(find.text(l10n.runStatusFailed), findsOneWidget);
          await _expectMeetsAllGuidelines(tester);

          await tester.tap(find.text(l10n.runStatusSucceeded));
          await tester.pumpAndSettle();
          expect(find.text(l10n.runDetailTitle), findsOneWidget);
          expect(find.text('Discord channel not found'), findsOneWidget);
          await _expectMeetsAllGuidelines(tester);
        } finally {
          handle.dispose();
        }
      });
    });
  }
}
