/**
 * Client-side pre-check of the artwork form's text fields, run before any image is uploaded.
 * It reuses `parseArtworkForm` (same zod schema and messages as the server) and ignores the image fields,
 * which are only known after the upload. The server action stays the authority.
 */
import { parseArtworkForm, type FieldErrors } from './forms';

const IMAGE_FIELDS = new Set(['image', 'blink']);

/** Field errors for the text fields, or null when they would pass server validation. */
export function precheckArtworkFields(formData: FormData): FieldErrors | null {
  const parsed = parseArtworkForm(formData, null);
  if (parsed.ok) return null;
  const errors: FieldErrors = {};
  for (const [field, messages] of Object.entries(parsed.result.fieldErrors ?? {})) {
    if (!IMAGE_FIELDS.has(field) && messages?.length) errors[field] = messages;
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
