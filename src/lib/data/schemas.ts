import { z } from 'zod';

/** CONTRACT FILE: zod schemas used by the seed loader, the Supabase adapter and admin server actions. */

export const slugSchema = z
  .string()
  .trim()
  .min(1, 'Slug is required')
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single dashes');

const currentYear = new Date().getFullYear();
export const yearSchema = z.coerce.number().int().min(1900).max(currentYear + 5);

export const tagsSchema = z
  .array(z.string().trim().toLowerCase().min(1).max(32))
  .max(12)
  .transform((tags) => Array.from(new Set(tags)));

export const seriesSchema = z.object({
  id: z.string().min(1),
  slug: slugSchema,
  title: z.string().trim().min(1).max(120),
  overline: z.string().trim().max(80).default(''),
  year: yearSchema,
  description: z.string().trim().max(4000).default(''),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const artworkSchema = z.object({
  id: z.string().min(1),
  seriesId: z.string().min(1),
  slug: slugSchema,
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(8000).default(''),
  author: z.string().trim().min(1).max(120),
  year: yearSchema,
  tags: tagsSchema.default([]),
  imageUrl: z.string().min(1),
  thumbUrl: z.string().min(1),
  blinkUrl: z.string().min(1).nullable().default(null),
  width: z.coerce.number().int().positive(),
  height: z.coerce.number().int().positive(),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isSecret: z.boolean().default(false),
});

export const seedSchema = z.object({
  series: z.array(seriesSchema).min(1),
  artworks: z.array(artworkSchema).min(1),
});

/** Admin form input (no id / image urls: those come from the upload step). */
export const seriesInputSchema = seriesSchema.omit({ id: true });
export const artworkInputSchema = artworkSchema.omit({ id: true, imageUrl: true, thumbUrl: true, blinkUrl: true, width: true, height: true }).extend({
  width: z.coerce.number().int().positive().optional(),
  height: z.coerce.number().int().positive().optional(),
});

/** "spooky, Ghost ,  kiro" -> ["spooky","ghost","kiro"] */
export function parseTags(input: string): string[] {
  return tagsSchema.parse(
    input
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
  );
}

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

export type SeriesInput = z.infer<typeof seriesInputSchema>;
export type ArtworkInput = z.infer<typeof artworkInputSchema>;
export type SeedData = z.infer<typeof seedSchema>;
