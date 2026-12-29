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

class SaveWorkflowException implements Exception {
  const SaveWorkflowException({
    required this.statusCode,
    this.messages = const [],
    this.locked = false,
  });

  final int statusCode;
  final List<String> messages;
  final bool locked;

  static const _lockedMessages = {
    'Disable the workflow before modifying its graph',
    'Cannot replace the graph of a workflow with execution history',
  };

  factory SaveWorkflowException.fromResponse(
    int statusCode,
    String body, {
    bool checkLocked = false,
  }) {
    final messages = _extractMessages(body);
    final locked =
        checkLocked && messages.any(_lockedMessages.contains);
    return SaveWorkflowException(
      statusCode: statusCode,
      messages: messages,
      locked: locked,
    );
  }

  static List<String> _extractMessages(String body) {
    if (body.trim().isEmpty) return const [];
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map<String, dynamic>) {
        final raw = decoded['message'];
        if (raw is String && raw.isNotEmpty) {
          return [raw];
        }
        if (raw is List) {
          return raw
              .whereType<String>()
              .where((m) => m.isNotEmpty)
              .toList(growable: false);
        }
      }
    } catch (_) {
      // Ignore non-JSON error bodies.
    }
    return const [];
  }

  @override
  String toString() =>
      'SaveWorkflowException($statusCode, locked=$locked, messages=$messages)';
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

  Uri getGoogleMobileLoginUrl() {
    return Uri.parse('$_baseUrl/auth/oidc/mobile/start');
  }

  Future<LoginResponse> exchangeGoogleMobileTicket(String ticket) async {
    final response = await _http.post(
      Uri.parse('$_baseUrl/auth/oidc/mobile/exchange'),
      headers: _headers(jsonBody: true),
      body: jsonEncode({'ticket': ticket}),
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

  Future<List<Workflow>> getWorkflows() async {
    final response = await _http.get(
      Uri.parse('$_baseUrl/workflows'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }

    final decoded = jsonDecode(response.body);
    final List<dynamic> rawList;
    if (decoded is List) {
      rawList = decoded;
    } else if (decoded is Map<String, dynamic>) {
      final nested =
          decoded['workflows'] ?? decoded['data'] ?? decoded['items'];
      rawList = nested is List ? nested : const [];
    } else {
      rawList = const [];
    }

    return rawList
        .whereType<Map<String, dynamic>>()
        .map(Workflow.fromJson)
        .toList();
  }

  Future<void> enableWorkflow(String id) async {
    final response = await _http.patch(
      Uri.parse('$_baseUrl/workflows/$id/enable'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
  }

  Future<void> disableWorkflow(String id) async {
    final response = await _http.patch(
      Uri.parse('$_baseUrl/workflows/$id/disable'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
  }

  Future<void> deleteWorkflow(String id) async {
    final response = await _http.delete(
      Uri.parse('$_baseUrl/workflows/$id'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
  }

  Future<List<ServiceConnection>> getServiceConnections() async {
    final response = await _http.get(
      Uri.parse('$_baseUrl/oauth/connections'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }

    final decoded = jsonDecode(response.body);
    if (decoded is! List) return const [];
    return decoded
        .whereType<Map<String, dynamic>>()
        .map(ServiceConnection.fromJson)
        .toList(growable: false);
  }

  Future<String> getOAuthAuthorizationUrl(
    String service, {
    String client = 'mobile',
  }) async {
    final encoded = Uri.encodeComponent(service);
    final uri = Uri.parse('$_baseUrl/oauth/$encoded/connect')
        .replace(queryParameters: {'client': client});
    final response = await _http.get(uri, headers: _headers());
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return data['authorizationUrl'] as String;
  }

  Future<void> disconnectService(String service) async {
    final encoded = Uri.encodeComponent(service);
    final response = await _http.delete(
      Uri.parse('$_baseUrl/oauth/$encoded'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }
  }

  Future<List<WorkflowRun>> getWorkflowRuns(
    String workflowId, {
    int limit = 20,
    String? before,
  }) async {
    final encodedId = Uri.encodeComponent(workflowId);
    final query = <String, String>{'limit': limit.toString()};
    if (before != null && before.isNotEmpty) {
      query['before'] = before;
    }

    final uri = Uri.parse(
      '$_baseUrl/workflows/$encodedId/runs',
    ).replace(queryParameters: query);

    final response = await _http.get(uri, headers: _headers());
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }

    final decoded = jsonDecode(response.body);
    if (decoded is! List) return const [];
    return decoded
        .whereType<Map<String, dynamic>>()
        .map(WorkflowRun.fromJson)
        .toList(growable: false);
  }

  Future<WorkflowRunDetail> getWorkflowRunDetail(
    String workflowId,
    String runId,
  ) async {
    final encodedWorkflowId = Uri.encodeComponent(workflowId);
    final encodedRunId = Uri.encodeComponent(runId);
    final response = await _http.get(
      Uri.parse('$_baseUrl/workflows/$encodedWorkflowId/runs/$encodedRunId'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return WorkflowRunDetail.fromJson(data);
  }

  Future<List<CatalogueService>> getCatalogue() async {
    final response = await _http.get(
      Uri.parse('$_baseUrl/about.json'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }

    final decoded = jsonDecode(response.body);
    if (decoded is! Map<String, dynamic>) return const [];
    final server = decoded['server'];
    if (server is! Map<String, dynamic>) return const [];
    final services = server['services'];
    if (services is! List) return const [];

    return services
        .whereType<Map<String, dynamic>>()
        .map(CatalogueService.fromJson)
        .toList(growable: false);
  }

  Future<WorkflowDetail> getWorkflow(String id) async {
    final encodedId = Uri.encodeComponent(id);
    final response = await _http.get(
      Uri.parse('$_baseUrl/workflows/$encodedId'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, response.body);
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return WorkflowDetail.fromJson(data);
  }

  Future<Workflow> createWorkflow({
    required String name,
    required WorkflowGraph graph,
  }) async {
    final response = await _http.post(
      Uri.parse('$_baseUrl/workflows'),
      headers: _headers(jsonBody: true),
      body: jsonEncode({'name': name, 'graph': graph.toJson()}),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw SaveWorkflowException.fromResponse(
        response.statusCode,
        response.body,
      );
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return Workflow.fromJson(data);
  }

  Future<Workflow> updateWorkflow(
    String id, {
    required String name,
    required WorkflowGraph graph,
  }) async {
    final encodedId = Uri.encodeComponent(id);
    final response = await _http.patch(
      Uri.parse('$_baseUrl/workflows/$encodedId'),
      headers: _headers(jsonBody: true),
      body: jsonEncode({'name': name, 'graph': graph.toJson()}),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw SaveWorkflowException.fromResponse(
        response.statusCode,
        response.body,
        checkLocked: true,
      );
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return Workflow.fromJson(data);
  }
}
