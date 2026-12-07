// GENERATED CODE - DO NOT MODIFY BY HAND
// Source: http://localhost:4242/api/docs-json

class RegisterDto {
  const RegisterDto({required this.email, required this.password});

  final String email;
  final String password;

  Map<String, dynamic> toJson() => {'email': email, 'password': password};
}

class LoginDto {
  const LoginDto({required this.email, required this.password});

  final String email;
  final String password;

  Map<String, dynamic> toJson() => {'email': email, 'password': password};
}
