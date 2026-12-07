import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

String defaultServerUrl() {
  if (kIsWeb) {
    return 'http://localhost:4242';
  }
  if (defaultTargetPlatform == TargetPlatform.android) {
    return 'http://10.0.2.2:4242';
  }
  return 'http://localhost:4242';
}

abstract class AppStorage {
  Future<String?> readToken();
  Future<void> writeToken(String token);
  Future<void> deleteToken();

  Future<String?> readServerUrl();
  Future<void> writeServerUrl(String url);
}

class SecureAppStorage implements AppStorage {
  const SecureAppStorage([this._storage = const FlutterSecureStorage()]);

  static const _tokenKey = 'access_token';
  static const _serverUrlKey = 'server_url';

  final FlutterSecureStorage _storage;

  @override
  Future<String?> readToken() => _storage.read(key: _tokenKey);

  @override
  Future<void> writeToken(String token) =>
      _storage.write(key: _tokenKey, value: token);

  @override
  Future<void> deleteToken() => _storage.delete(key: _tokenKey);

  @override
  Future<String?> readServerUrl() => _storage.read(key: _serverUrlKey);

  @override
  Future<void> writeServerUrl(String url) =>
      _storage.write(key: _serverUrlKey, value: url);
}

class MemoryAppStorage implements AppStorage {
  MemoryAppStorage({String? initialToken, String? initialServerUrl})
    : _token = initialToken,
      _serverUrl = initialServerUrl;

  String? _token;
  String? _serverUrl;

  @override
  Future<String?> readToken() async => _token;

  @override
  Future<void> writeToken(String token) async {
    _token = token;
  }

  @override
  Future<void> deleteToken() async {
    _token = null;
  }

  @override
  Future<String?> readServerUrl() async => _serverUrl;

  @override
  Future<void> writeServerUrl(String url) async {
    _serverUrl = url;
  }
}
