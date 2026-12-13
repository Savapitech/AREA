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
