import 'package:flutter/foundation.dart';

/// An immutable message attachment. [url] is where the bytes can be fetched
/// (populated by the backend); null for locally-composed drafts.
@immutable
class Attachment {
  final String id;
  final String filename;
  final String mimeType;
  final int sizeBytes;
  final String? url;

  const Attachment({
    required this.id,
    required this.filename,
    required this.mimeType,
    required this.sizeBytes,
    this.url,
  });

  bool get isImage => mimeType.startsWith('image/');
  bool get isPdf => mimeType == 'application/pdf';

  /// Human-friendly size, e.g. "1.4 MB".
  String get humanSize {
    const units = ['B', 'KB', 'MB', 'GB'];
    var size = sizeBytes.toDouble();
    var unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
      size /= 1024;
      unit++;
    }
    final rounded = unit == 0 ? size.toStringAsFixed(0) : size.toStringAsFixed(1);
    return '$rounded ${units[unit]}';
  }

  factory Attachment.fromJson(Map<String, dynamic> json) => Attachment(
        id: (json['id'] ?? '').toString(),
        filename: (json['filename'] as String?)?.trim() ?? 'attachment',
        mimeType: (json['mimeType'] as String?)?.trim() ??
            'application/octet-stream',
        sizeBytes: (json['sizeBytes'] as num?)?.toInt() ?? 0,
        url: json['url'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'filename': filename,
        'mimeType': mimeType,
        'sizeBytes': sizeBytes,
        if (url != null) 'url': url,
      };
}
