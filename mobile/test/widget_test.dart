import 'package:flutter_test/flutter_test.dart';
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
}
