import 'dart:convert';
import 'dart:io';

/// Fetches the OpenAPI specification from the backend (default: http://localhost:4242/api/docs-json)
/// and regenerates DTO classes in lib/api/schema_dtos.dart.
///
/// Usage: dart run tool/gen_api.dart [url]
Future<void> main(List<String> args) async {
  final url = args.isNotEmpty
      ? args.first
      : 'http://localhost:4242/api/docs-json';
  final client = HttpClient();

  try {
    final request = await client.getUrl(Uri.parse(url));
    final response = await request.close();
    if (response.statusCode != 200) {
      stderr.writeln(
        'Failed to fetch OpenAPI spec: HTTP ${response.statusCode}',
      );
      exitCode = 1;
      return;
    }

    final body = await response.transform(utf8.decoder).join();
    final spec = jsonDecode(body) as Map<String, dynamic>;
    final components = spec['components'] as Map<String, dynamic>? ?? {};
    final schemas = components['schemas'] as Map<String, dynamic>? ?? {};

    final buffer = StringBuffer()
      ..writeln('// GENERATED CODE - DO NOT MODIFY BY HAND')
      ..writeln('// Source: $url')
      ..writeln();

    for (final entry in schemas.entries) {
      final className = entry.key;
      final schema = entry.value as Map<String, dynamic>;
      final props = schema['properties'] as Map<String, dynamic>? ?? {};
      final requiredFields = (schema['required'] as List<dynamic>? ?? [])
          .cast<String>()
          .toSet();

      buffer.writeln('class $className {');
      if (props.isEmpty) {
        buffer.writeln('  const $className();');
      } else {
        buffer.writeln('  const $className({');
        for (final prop in props.keys) {
          final req = requiredFields.contains(prop) ? 'required ' : '';
          buffer.writeln('    ${req}this.$prop,');
        }
        buffer.writeln('  });');
      }
      buffer.writeln();

      for (final propEntry in props.entries) {
        final propName = propEntry.key;
        final propSchema = propEntry.value as Map<String, dynamic>;
        final dartType = _mapOpenApiType(
          propSchema,
          isRequired: requiredFields.contains(propName),
        );
        buffer.writeln('  final $dartType $propName;');
      }

      buffer
        ..writeln()
        ..writeln('  Map<String, dynamic> toJson() => {');
      for (final propName in props.keys) {
        buffer.writeln("    '$propName': $propName,");
      }
      buffer
        ..writeln('  };')
        ..writeln('}')
        ..writeln();
    }

    final outFile = File('lib/api/schema_dtos.dart');
    await outFile.writeAsString(buffer.toString());
    stdout.writeln('Wrote ${schemas.length} schema(s) to ${outFile.path}');
  } finally {
    client.close();
  }
}

String _mapOpenApiType(Map<String, dynamic> prop, {required bool isRequired}) {
  final type = prop['type'] as String?;
  final base = switch (type) {
    'string' => 'String',
    'integer' => 'int',
    'number' => 'double',
    'boolean' => 'bool',
    'array' => 'List<dynamic>',
    'object' => 'Map<String, dynamic>',
    _ => 'dynamic',
  };
  return isRequired || base == 'dynamic' ? base : '$base?';
}
