export 'schema_dtos.dart';

class LoginResponse {
  const LoginResponse({
    required this.accessToken,
    required this.tokenType,
    required this.expiresIn,
  });

  factory LoginResponse.fromJson(Map<String, dynamic> json) {
    return LoginResponse(
      accessToken: json['access_token'] as String,
      tokenType: (json['token_type'] as String?) ?? 'Bearer',
      expiresIn: (json['expires_in'] as int?) ?? 3600,
    );
  }

  final String accessToken;
  final String tokenType;
  final int expiresIn;
}

class User {
  const User({required this.id, required this.email});

  factory User.fromJson(Map<String, dynamic> json) {
    return User(id: json['id'].toString(), email: json['email'] as String);
  }

  final String id;
  final String email;
}

class Workflow {
  const Workflow({
    required this.id,
    required this.name,
    required this.enabled,
    this.description,
    this.services = const [],
    this.actionName,
    this.reactionNames = const [],
  });

  factory Workflow.fromJson(Map<String, dynamic> json) {
    final rawEnabled =
        json['enabled'] ??
        json['isEnabled'] ??
        json['active'] ??
        json['isActive'];

    return Workflow(
      id: json['id'].toString(),
      name: (json['name'] ?? json['title'] ?? '').toString(),
      enabled: rawEnabled is bool ? rawEnabled : false,
      description: json['description'] as String?,
      services: _extractServices(json),
      actionName: _extractActionName(json),
      reactionNames: _extractReactionNames(json),
    );
  }

  final String id;
  final String name;
  final bool enabled;
  final String? description;
  final List<String> services;
  final String? actionName;
  final List<String> reactionNames;

  Workflow copyWith({
    String? id,
    String? name,
    bool? enabled,
    String? description,
    List<String>? services,
    String? actionName,
    List<String>? reactionNames,
  }) {
    return Workflow(
      id: id ?? this.id,
      name: name ?? this.name,
      enabled: enabled ?? this.enabled,
      description: description ?? this.description,
      services: services ?? this.services,
      actionName: actionName ?? this.actionName,
      reactionNames: reactionNames ?? this.reactionNames,
    );
  }

  static List<String> _extractServices(Map<String, dynamic> json) {
    final found = <String>{};

    if (json['services'] is List) {
      for (final item in json['services'] as List) {
        if (item is String && item.isNotEmpty) {
          found.add(item);
        } else if (item is Map && item['name'] != null) {
          found.add(item['name'].toString());
        }
      }
    }

    for (final key in ['trigger', 'action']) {
      final node = json[key];
      if (node is Map) {
        final service = node['service'] ?? node['serviceName'];
        if (service is String && service.isNotEmpty) found.add(service);
        if (service is Map && service['name'] != null) {
          found.add(service['name'].toString());
        }
      }
    }

    for (final key in ['reactions', 'actions', 'nodes', 'steps']) {
      final list = json[key];
      if (list is List) {
        for (final item in list) {
          if (item is Map) {
            final service = item['service'] ?? item['serviceName'];
            if (service is String && service.isNotEmpty) found.add(service);
            if (service is Map && service['name'] != null) {
              found.add(service['name'].toString());
            }
          }
        }
      }
    }

    return found.toList(growable: false);
  }

  static String? _extractActionName(Map<String, dynamic> json) {
    final node = json['trigger'] ?? json['action'];
    if (node is Map) {
      return (node['name'] ?? node['type'] ?? node['event'])?.toString();
    }
    return null;
  }

  static List<String> _extractReactionNames(Map<String, dynamic> json) {
    final list = json['reactions'] ?? json['actions'];
    if (list is! List) return const [];
    return list
        .whereType<Map>()
        .map((e) => (e['name'] ?? e['type'] ?? '').toString())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
  }
}

class ServiceConnection {
  const ServiceConnection({
    required this.service,
    required this.connected,
    required this.reconnectRequired,
    required this.available,
  });

  factory ServiceConnection.fromJson(Map<String, dynamic> json) {
    return ServiceConnection(
      service: (json['service'] ?? '').toString(),
      connected: json['connected'] == true,
      reconnectRequired: json['reconnectRequired'] == true,
      available: json['available'] == true,
    );
  }

  final String service;
  final bool connected;
  final bool reconnectRequired;
  final bool available;

  ServiceConnection copyWith({
    String? service,
    bool? connected,
    bool? reconnectRequired,
    bool? available,
  }) {
    return ServiceConnection(
      service: service ?? this.service,
      connected: connected ?? this.connected,
      reconnectRequired: reconnectRequired ?? this.reconnectRequired,
      available: available ?? this.available,
    );
  }
}

class WorkflowRun {
  const WorkflowRun({
    required this.id,
    required this.status,
    required this.createdAt,
    this.startedAt,
    this.finishedAt,
  });

  factory WorkflowRun.fromJson(Map<String, dynamic> json) {
    return WorkflowRun(
      id: json['id'].toString(),
      status: (json['status'] ?? 'queued').toString(),
      createdAt: DateTime.parse(json['createdAt'].toString()),
      startedAt: _parseNullableDate(json['startedAt']),
      finishedAt: _parseNullableDate(json['finishedAt']),
    );
  }

  final String id;
  final String status;
  final DateTime createdAt;
  final DateTime? startedAt;
  final DateTime? finishedAt;

  Duration? get duration {
    if (startedAt == null || finishedAt == null) return null;
    final diff = finishedAt!.difference(startedAt!);
    return diff.isNegative ? Duration.zero : diff;
  }

  static DateTime? _parseNullableDate(Object? value) {
    if (value == null) return null;
    return DateTime.tryParse(value.toString());
  }
}

class NodeResult {
  const NodeResult({
    required this.nodeId,
    required this.name,
    required this.type,
    required this.service,
    required this.operation,
    required this.status,
    required this.startedAt,
    this.finishedAt,
    this.error,
    this.input,
    this.output,
  });

  factory NodeResult.fromJson(Map<String, dynamic> json) {
    return NodeResult(
      nodeId: json['nodeId'].toString(),
      name: (json['name'] ?? '').toString(),
      type: (json['type'] ?? '').toString(),
      service: (json['service'] ?? '').toString(),
      operation: (json['operation'] ?? '').toString(),
      status: (json['status'] ?? 'running').toString(),
      startedAt: DateTime.parse(json['startedAt'].toString()),
      finishedAt: WorkflowRun._parseNullableDate(json['finishedAt']),
      error: json['error'] as String?,
      input: json['input'] is Map<String, dynamic>
          ? json['input'] as Map<String, dynamic>
          : null,
      output: json['output'] is Map<String, dynamic>
          ? json['output'] as Map<String, dynamic>
          : null,
    );
  }

  final String nodeId;
  final String name;
  final String type;
  final String service;
  final String operation;
  final String status;
  final DateTime startedAt;
  final DateTime? finishedAt;
  final String? error;
  final Map<String, dynamic>? input;
  final Map<String, dynamic>? output;

  Duration? get duration {
    if (finishedAt == null) return null;
    final diff = finishedAt!.difference(startedAt);
    return diff.isNegative ? Duration.zero : diff;
  }
}

class WorkflowRunDetail {
  const WorkflowRunDetail({
    required this.run,
    required this.event,
    required this.nodes,
  });

  factory WorkflowRunDetail.fromJson(Map<String, dynamic> json) {
    final rawNodes = json['nodes'];
    final nodes = rawNodes is List
        ? rawNodes
              .whereType<Map<String, dynamic>>()
              .map(NodeResult.fromJson)
              .toList(growable: false)
        : const <NodeResult>[];

    return WorkflowRunDetail(
      run: WorkflowRun.fromJson(json),
      event: json['event'] is Map<String, dynamic>
          ? json['event'] as Map<String, dynamic>
          : const {},
      nodes: nodes,
    );
  }

  final WorkflowRun run;
  final Map<String, dynamic> event;
  final List<NodeResult> nodes;
}
