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
