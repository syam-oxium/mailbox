import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../data/models/attachment.dart';

/// A compact attachment row shown under a message body.
class AttachmentTile extends StatelessWidget {
  final Attachment attachment;
  final VoidCallback? onOpen;

  const AttachmentTile({super.key, required this.attachment, this.onOpen});

  IconData get _icon {
    if (attachment.isImage) return Icons.image_outlined;
    if (attachment.isPdf) return Icons.picture_as_pdf_outlined;
    return Icons.insert_drive_file_outlined;
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(top: 8),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Theme.of(context).dividerColor),
      ),
      child: ListTile(
        dense: true,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        leading: Icon(_icon, color: GroviaColors.primary),
        title: Text(
          attachment.filename,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w500),
        ),
        subtitle: Text(attachment.humanSize),
        trailing: IconButton(
          icon: const Icon(Icons.download_outlined),
          onPressed: onOpen,
        ),
        onTap: onOpen,
      ),
    );
  }
}
