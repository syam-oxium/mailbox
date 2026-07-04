/**
 * The rich-text editor now lives in @email-platform/ui so admin and webmail share ONE implementation.
 * This thin re-export keeps the historical `@app/components/rich-text-editor` import path working.
 * New code should import { RichTextEditor } from '@email-platform/ui' directly.
 */
export { RichTextEditor } from '@email-platform/ui';
