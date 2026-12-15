import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';

const String areaOAuthCallbackScheme = 'area';

typedef OAuthBrowserAuthenticator = Future<String> Function({
  required String url,
  required String callbackUrlScheme,
});

Future<String> defaultOAuthBrowserAuthenticator({
  required String url,
  required String callbackUrlScheme,
}) {
  return FlutterWebAuth2.authenticate(
    url: url,
    callbackUrlScheme: callbackUrlScheme,
    options: const FlutterWebAuth2Options(useWebview: false),
  );
}
