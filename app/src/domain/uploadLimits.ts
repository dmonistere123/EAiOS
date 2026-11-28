/** Decimal MB; limits apply to original bytes, not base64 or JSON overhead. */
export const MAX_UPLOAD_BYTES = 20_000_000;
export const MAX_ASSISTANT_ATTACHMENT_BYTES = MAX_UPLOAD_BYTES;
export const MAX_PROJECT_TEXT_CHARS = 20_000_000;
export const PROJECT_UPLOAD_BODY_BYTES = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 10_000;
// Text attachments may expand sixfold when JSON escapes control characters.
export const ASSISTANT_UPLOAD_BODY_BYTES = MAX_ASSISTANT_ATTACHMENT_BYTES * 6 + 1_000_000;
export function attachmentBytes(a: {content: string; encoding: string}): number {
  return a.encoding === 'base64'
    ? Math.floor(a.content.length * 3 / 4) - (a.content.endsWith('==') ? 2 : a.content.endsWith('=') ? 1 : 0)
    : new TextEncoder().encode(a.content).byteLength;
}
