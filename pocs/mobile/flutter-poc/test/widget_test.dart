import 'package:area_flutter_poc/main.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('switches the screen from English to French', (tester) async {
    await tester.pumpWidget(const App());
    await tester.tap(find.text('Français'));
    await tester.pumpAndSettle();
    expect(find.text('Se connecter'), findsOneWidget);
  });
}
