import 'package:dio/dio.dart';

import '../storage/token_storage.dart';
import 'api_exception.dart';

/// Thin Dio wrapper that speaks the gateway's conventions:
///  - `Authorization: Bearer <token>` from secure storage
///  - `x-client-id` for per-client rate limiting
///  - errors normalised to [ApiException] using the `{ code, message }` shape
class ApiClient {
  final Dio _dio;
  final String clientId;

  ApiClient({
    required String baseUrl,
    required TokenStorage tokens,
    required this.clientId,
    Dio? dio,
  }) : _dio = dio ?? Dio() {
    _dio.options
      ..baseUrl = baseUrl
      ..connectTimeout = const Duration(seconds: 15)
      ..receiveTimeout = const Duration(seconds: 20)
      ..headers['x-client-id'] = clientId
      ..validateStatus = (status) => status != null && status < 300;

    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await tokens.readToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
      ),
    );
  }

  Future<Map<String, dynamic>> getJson(String path,
      {Map<String, dynamic>? query}) async {
    final res = await _guard(() => _dio.get(path, queryParameters: query));
    return _asMap(res.data);
  }

  Future<List<dynamic>> getList(String path,
      {Map<String, dynamic>? query}) async {
    final res = await _guard(() => _dio.get(path, queryParameters: query));
    final data = res.data;
    if (data is List) return data;
    if (data is Map && data['items'] is List) return data['items'] as List;
    return const [];
  }

  Future<Map<String, dynamic>> postJson(String path,
      {Object? body}) async {
    final res = await _guard(() => _dio.post(path, data: body));
    return _asMap(res.data);
  }

  Map<String, dynamic> _asMap(dynamic data) =>
      data is Map<String, dynamic> ? data : <String, dynamic>{};

  Future<Response<dynamic>> _guard(Future<Response<dynamic>> Function() run) async {
    try {
      return await run();
    } on DioException catch (e) {
      throw _toApiException(e);
    }
  }

  ApiException _toApiException(DioException e) {
    final response = e.response;
    if (response == null) {
      return ApiException.network(e.message);
    }
    final data = response.data;
    final code = (data is Map && data['code'] is String)
        ? data['code'] as String
        : 'HTTP_${response.statusCode}';
    final message = (data is Map && data['message'] is String)
        ? data['message'] as String
        : 'Request failed (${response.statusCode}).';
    return ApiException(
      code: code,
      message: message,
      statusCode: response.statusCode,
    );
  }
}
