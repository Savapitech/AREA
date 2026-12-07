import 'dart:convert';

import 'package:http/http.dart' as http;

import 'models.dart';

class ApiException implements Exception {
  const ApiException(this.statusCode, [this.body = '']);

  final int statusCode;
  final String body;

  @override
  String toString() => 'ApiException($statusCode): $body';
}

class ApiClient {
  ApiClient({required String baseUrl, this.token, http.Client? httpClient})
    : _baseUrl = _normalizeUrl(baseUrl),
      _http = httpClient ?? http.Client();

  String _baseUrl;
  String? token;
  final http.Client _http;

  String get baseUrl => _baseUrl;
  set baseUrl(String value) => _baseUrl = _normalizeUrl(value);

  static String _normalizeUrl(String url) {
    final trimmed = url.trim();
    if (trimmed.endsWith('/')) {
      return trimmed.substring(0, trimmed.length - 1);
    }
    return trimmed;
  }

  Map<String, String> _headers({bool jsonBody = false}) {
    final headers = <String, String>{'Accept': 'application/json'};
    if (jsonBody) {
      headers['Content-Type'] = 'application/json';
    }
    if (token != null && token!.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    return headers;
  }

  Future<void> register(RegisterDto dto) async {
    final response = await _http.post(
      Uri.parse('$_baseUrl/auth/register'),
      headers: _headers(jsonBody: true),
      body: jsonEncode(dto.toJson()),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
  }

  Future<LoginResponse> login(LoginDto dto) async {
    final response = await _http.post(
      Uri.parse('$_baseUrl/auth/login'),
      headers: _headers(jsonBody: true),
      body: jsonEncode(dto.toJson()),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return LoginResponse.fromJson(data);
  }

  Future<User> getMe() async {
    final response = await _http.get(
      Uri.parse('$_baseUrl/auth/me'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return User.fromJson(data);
  }
}
