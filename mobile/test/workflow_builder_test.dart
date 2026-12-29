import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile/api/api_client.dart';
import 'package:mobile/l10n/app_localizations.dart';
import 'package:mobile/l10n/app_localizations_en.dart';
import 'package:mobile/l10n/app_localizations_fr.dart';
import 'package:mobile/pages/workflow_builder_page.dart';

Map<String, dynamic> _sampleAboutJson() => {
  'version': 1,
  'client': {'host': '127.0.0.1'},
  'server': {
    'current_time': 1796947200,
    'services': [
      {
        'name': 'github',
        'actions': [
          {
            'name': 'issue_opened',
            'description': 'Fires when a new issue is opened.',
            'params': [
              {
                'name': 'owner',
                'type': 'string',
                'required': true,
                'description': 'Owner of the repository.',
              },
              {
                'name': 'repo',
                'type': 'string',
                'required': true,
                'description': 'Repository name.',
              },
            ],
            'outputKeys': ['title', 'url', 'author'],
          },
        ],
        'reactions': [],
        'conditions': [],
      },
      {
        'name': 'logic',
        'actions': [],
        'reactions': [],
        'conditions': [
          {
            'name': 'text_contains',
            'description': 'Checks if text contains a substring.',
            'params': [
              {
                'name': 'text',
                'type': 'string',
                'required': true,
                'description': 'Input text.',
              },
              {
                'name': 'substring',
                'type': 'string',
                'required': true,
                'description': 'Text to look for.',
              },
              {
                'name': 'case_sensitive',
                'type': 'boolean',
                'required': false,
                'description': 'Match letter case.',
              },
            ],
            'outputKeys': [],
          },
        ],
      },
      {
        'name': 'discord',
        'actions': [],
        'reactions': [
          {
            'name': 'send_message',
            'description': 'Posts a message to a Discord channel.',
            'params': [
              {
                'name': 'channel_id',
                'type': 'string',
                'required': true,
                'description': 'Target Discord channel ID.',
              },
              {
                'name': 'content',
                'type': 'string',
                'required': true,
                'description': 'Message content.',
              },
            ],
            'outputKeys': ['message_id'],
          },
        ],
        'conditions': [],
      },
    ],
  },
};

Widget _wrapBuilder({
  required ApiClient api,
  String? workflowId,
  Locale locale = const Locale('fr'),
}) {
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

  return MaterialApp(
    locale: locale,
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: const [
      AppLocalizations.delegate,
      ...GlobalMaterialLocalizations.delegates,
    ],
    theme: ThemeData(
      colorScheme: colorScheme,
      scaffoldBackgroundColor: colorScheme.surface,
    ),
    home: WorkflowBuilderPage(api: api, workflowId: workflowId),
  );
}

Future<void> _reveal(
  WidgetTester tester,
  Finder finder, {
  Finder? scrollable,
}) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      150,
      scrollable: scrollable ?? find.byType(Scrollable).last,
    );
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('creates a workflow with condition branches and key paths', (
    tester,
  ) async {
    Map<String, dynamic>? savedPayload;

    final mockClient = MockClient((request) async {
      if (request.method == 'GET' && request.url.path == '/about.json') {
        return http.Response(jsonEncode(_sampleAboutJson()), 200);
      }
      if (request.method == 'POST' && request.url.path == '/workflows') {
        savedPayload = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(
          jsonEncode({
            'id': 'wf-new',
            'name': savedPayload!['name'],
            'enabled': false,
          }),
          201,
        );
      }
      return http.Response('Not found', 404);
    });

    final api = ApiClient(
      baseUrl: 'http://127.0.0.1:4242',
      token: 'jwt',
      httpClient: mockClient,
    );
    final l10n = AppLocalizationsFr();

    await tester.pumpWidget(_wrapBuilder(api: api));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, l10n.builderWorkflowNameLabel),
      'Triage issues',
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text(l10n.builderStepConfigureAction));
    await tester.pumpAndSettle();

    await tester.tap(find.text(l10n.builderConfigServicePlaceholder));
    await tester.pumpAndSettle();
    await tester.tap(find.text('GitHub'));
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextField, 'Owner *'), 'area');
    await tester.enterText(find.widgetWithText(TextField, 'Repo *'), 'mobile');
    await tester.tap(find.text(l10n.builderConfigApply));
    await tester.pumpAndSettle();

    expect(find.text('Issue opened'), findsOneWidget);
    await tester.tap(find.text(l10n.builderAddCondition));
    await tester.pumpAndSettle();

    await tester.tap(find.text(l10n.builderConfigServicePlaceholder));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Core'));
    await tester.pumpAndSettle();

    final variableButtons = find.text(l10n.builderInsertVariable);
    await tester.tap(variableButtons.first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('title'));
    await tester.pumpAndSettle();

    final substringField = find.widgetWithText(TextField, 'Substring *');
    await _reveal(tester, substringField);
    await tester.enterText(substringField, 'bug');
    await tester.tap(find.text(l10n.builderConfigApply));
    await tester.pumpAndSettle();

    expect(find.text('Text contains'), findsOneWidget);
    expect(find.text(l10n.builderBranchTrue(0)), findsOneWidget);
    expect(find.text(l10n.builderBranchFalse(0)), findsOneWidget);

    final addReactionBtn = find.text(l10n.builderAddReaction);
    await _reveal(
      tester,
      addReactionBtn,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(addReactionBtn);
    await tester.pumpAndSettle();

    await tester.tap(find.text(l10n.builderConfigServicePlaceholder));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Discord'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, 'Channel id *'),
      'bugs-chan',
    );
    final contentField = find.widgetWithText(TextField, 'Content *');
    await _reveal(tester, contentField);
    await tester.enterText(contentField, 'Bug: {{ trigger.title }}');
    await tester.tap(find.text(l10n.builderConfigApply));
    await tester.pumpAndSettle();

    final falseBranchTab = find.text(l10n.builderBranchFalse(0));
    await _reveal(
      tester,
      falseBranchTab,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(falseBranchTab);
    await tester.pumpAndSettle();

    await _reveal(
      tester,
      addReactionBtn,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(addReactionBtn);
    await tester.pumpAndSettle();

    await tester.tap(find.text(l10n.builderConfigServicePlaceholder));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Discord'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, 'Channel id *'),
      'general-chan',
    );
    await _reveal(tester, contentField);
    await tester.enterText(contentField, 'Other: {{ trigger.url }}');
    await tester.tap(find.text(l10n.builderConfigApply));
    await tester.pumpAndSettle();

    await tester.tap(find.text(l10n.builderSave));
    await tester.pumpAndSettle();

    expect(savedPayload, isNotNull);
    expect(savedPayload!['name'], 'Triage issues');

    final graph = savedPayload!['graph'] as Map<String, dynamic>;
    final nodes = (graph['nodes'] as List).cast<Map<String, dynamic>>();
    final edges = (graph['edges'] as List).cast<Map<String, dynamic>>();

    expect(nodes.length, 4);
    expect(nodes[0]['type'], 'action');
    expect(nodes[0]['service'], 'github');
    expect(nodes[0]['operation'], 'issue_opened');
    expect(nodes[1]['type'], 'condition');
    expect(nodes[1]['config']['text'], '{{ trigger.title }}');
    expect(nodes[2]['type'], 'reaction');
    expect(nodes[3]['type'], 'reaction');

    expect(edges.length, 3);
    expect(edges[0]['sourceNodeId'], nodes[0]['id']);
    expect(edges[0]['targetNodeId'], nodes[1]['id']);
    expect(edges[0]['branch'], isNull);

    final trueEdge = edges.firstWhere((e) => e['branch'] == 'true');
    final falseEdge = edges.firstWhere((e) => e['branch'] == 'false');
    expect(trueEdge['sourceNodeId'], nodes[1]['id']);
    expect(trueEdge['targetNodeId'], nodes[2]['id']);
    expect(falseEdge['sourceNodeId'], nodes[1]['id']);
    expect(falseEdge['targetNodeId'], nodes[3]['id']);
  });

  testWidgets('handles locked workflow on edit and saves a copy with new IDs', (
    tester,
  ) async {
    const oldActionId = '11111111-1111-4111-8111-111111111111';
    const oldReactionId = '22222222-2222-4222-8222-222222222222';
    Map<String, dynamic>? copyPayload;

    final mockClient = MockClient((request) async {
      if (request.method == 'GET' && request.url.path == '/about.json') {
        return http.Response(jsonEncode(_sampleAboutJson()), 200);
      }
      if (request.method == 'GET' && request.url.path == '/workflows/wf-1') {
        return http.Response(
          jsonEncode({
            'id': 'wf-1',
            'name': 'Live Flow',
            'enabled': true,
            'nodes': [
              {
                'id': oldActionId,
                'name': 'trigger',
                'type': 'action',
                'service': 'github',
                'operation': 'issue_opened',
                'config': {'owner': 'area', 'repo': 'app'},
                'position': 0,
              },
              {
                'id': oldReactionId,
                'name': 'notify',
                'type': 'reaction',
                'service': 'discord',
                'operation': 'send_message',
                'config': {'channel_id': '123', 'content': 'Hi'},
                'position': 1,
              },
            ],
            'edges': [
              {
                'sourceNodeId': oldActionId,
                'targetNodeId': oldReactionId,
                'branch': null,
              },
            ],
          }),
          200,
        );
      }
      if (request.method == 'PATCH' && request.url.path == '/workflows/wf-1') {
        return http.Response(
          jsonEncode({
            'message': 'Disable the workflow before modifying its graph',
          }),
          400,
        );
      }
      if (request.method == 'POST' && request.url.path == '/workflows') {
        copyPayload = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(
          jsonEncode({
            'id': 'wf-copy',
            'name': copyPayload!['name'],
            'enabled': false,
          }),
          201,
        );
      }
      return http.Response('Not found', 404);
    });

    final api = ApiClient(
      baseUrl: 'http://127.0.0.1:4242',
      token: 'jwt',
      httpClient: mockClient,
    );
    final l10n = AppLocalizationsEn();

    await tester.pumpWidget(
      _wrapBuilder(api: api, workflowId: 'wf-1', locale: const Locale('en')),
    );
    await tester.pumpAndSettle();

    expect(find.text('Live Flow'), findsOneWidget);
    expect(find.text('Issue opened'), findsOneWidget);
    expect(find.text('Send message'), findsOneWidget);

    await tester.tap(find.text(l10n.builderSave));
    await tester.pumpAndSettle();

    expect(find.text(l10n.builderLockedMessage), findsOneWidget);
    expect(find.text(l10n.builderSaveCopy), findsOneWidget);

    await tester.tap(find.text(l10n.builderSaveCopy));
    await tester.pumpAndSettle();

    expect(copyPayload, isNotNull);
    expect(copyPayload!['name'], 'Live Flow (copy)');
    final copiedNodes =
        ((copyPayload!['graph'] as Map<String, dynamic>)['nodes'] as List)
            .cast<Map<String, dynamic>>();
    expect(copiedNodes[0]['id'], isNot(oldActionId));
    expect(copiedNodes[1]['id'], isNot(oldReactionId));
  });

  testWidgets('shows localized validation errors before and from the server', (
    tester,
  ) async {
    var postCalls = 0;
    final mockClient = MockClient((request) async {
      if (request.method == 'GET' && request.url.path == '/about.json') {
        return http.Response(jsonEncode(_sampleAboutJson()), 200);
      }
      if (request.method == 'POST' && request.url.path == '/workflows') {
        postCalls++;
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        final nodes =
            ((body['graph'] as Map<String, dynamic>)['nodes'] as List)
                .cast<Map<String, dynamic>>();
        final actionId = nodes.first['id'] as String;
        return http.Response(
          jsonEncode({
            'message': [
              'Node $actionId: owner is required',
              'Unclosed key path',
            ],
          }),
          400,
        );
      }
      return http.Response('Not found', 404);
    });

    final api = ApiClient(
      baseUrl: 'http://127.0.0.1:4242',
      token: 'jwt',
      httpClient: mockClient,
    );
    final l10n = AppLocalizationsFr();

    await tester.pumpWidget(
      _wrapBuilder(api: api, locale: const Locale('fr')),
    );
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, l10n.builderWorkflowNameLabel),
      'Flux incomplet',
    );
    await tester.tap(find.text(l10n.builderSave));
    await tester.pumpAndSettle();

    expect(postCalls, 0);
    expect(find.text(l10n.builderSaveErrorTitle), findsOneWidget);
    expect(
      find.text('• ${l10n.builderErrorStepIncomplete('trigger')}'),
      findsOneWidget,
    );

    await tester.tap(find.text(l10n.builderStepConfigureAction));
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10n.builderConfigServicePlaceholder));
    await tester.pumpAndSettle();
    await tester.tap(find.text('GitHub'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Owner *'), 'area');
    await tester.enterText(find.widgetWithText(TextField, 'Repo *'), 'mobile');
    await tester.tap(find.text(l10n.builderConfigApply));
    await tester.pumpAndSettle();

    await tester.tap(find.text(l10n.builderSave));
    await tester.pumpAndSettle();

    expect(postCalls, 1);
    expect(
      find.text('• ${l10n.builderErrorParamRequired('trigger', 'Owner')}'),
      findsOneWidget,
    );
    expect(
      find.text('• ${l10n.builderErrorKeyPathUnclosed}'),
      findsOneWidget,
    );
  });

  for (final locale in const [Locale('en'), Locale('fr')]) {
    testWidgets('builder meets accessibility guidelines (${locale.languageCode})', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      try {
        final mockClient = MockClient((request) async {
          if (request.method == 'GET' && request.url.path == '/about.json') {
            return http.Response(jsonEncode(_sampleAboutJson()), 200);
          }
          return http.Response('Not found', 404);
        });
        final api = ApiClient(
          baseUrl: 'http://127.0.0.1:4242',
          token: 'jwt',
          httpClient: mockClient,
        );
        final l10n = locale.languageCode == 'fr'
            ? AppLocalizationsFr()
            : AppLocalizationsEn();

        await tester.pumpWidget(_wrapBuilder(api: api, locale: locale));
        await tester.pumpAndSettle();

        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));

        await tester.tap(find.text(l10n.builderStepConfigureAction));
        await tester.pumpAndSettle();

        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
      } finally {
        handle.dispose();
      }
    });
  }
}
