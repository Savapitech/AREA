import 'dart:convert';

import 'package:http/http.dart' as http;

class Api {
  Api(this.baseUrl);

  final String baseUrl;
  String? token;

  Future<dynamic> _call(String method, String path, [Map<String, String>? body]) async {
    final request = http.Request(method, Uri.parse('$baseUrl$path'))
      ..headers['Content-Type'] = 'application/json'
      ..headers['Accept'] = 'application/json';
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    if (body != null) request.body = jsonEncode(body);
    final response = await http.Response.fromStream(await request.send());
    if (response.statusCode >= 400) throw Exception('HTTP ${response.statusCode}: ${response.body}');
    return jsonDecode(response.body);
  }

  Future<void> register(String email, String password) =>
      _call('POST', '/auth/register', {'email': email, 'password': password});

  Future<void> login(String email, String password) async {
    token = (await _call('POST', '/auth/login', {'email': email, 'password': password}))['access_token'];
  }

  Future<String> me() async => (await _call('GET', '/auth/me'))['email'];

  Future<List<String>> events() async => [
        for (final e in await _call('GET', '/hooks/events')) '${e['source']} ${e['externalId']}',
      ];
}
