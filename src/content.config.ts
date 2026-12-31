import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { isSafeAllowedUrl, safeMediaPath } from './utils/url-guard';
import siteConfig from './data/site-config.json';

const eventChapters = ['ieee-sb', 'ieee-pes', 'ieee-wie', 'ieee-ias', 'acm'] as const;
const isoDateTimeRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/;
const isValidIsoDateTime = (v: string) => isoDateTimeRe.test(v) && !Number.isNaN(Date.parse(v));

const events = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
  schema: z.object({
    title: z.string().min(3).max(140),
    chapter: z.enum(eventChapters),
    startAt: z.string().refine(isValidIsoDateTime, {
      message: 'startAt must be a valid ISO timestamp with timezone offset (e.g., 2027-01-10T18:00:00+06:00).'
    }),
    endAt: z
      .string()
      .optional()
      .refine((v) => !v || isValidIsoDateTime(v), {
        message: 'endAt must be a valid ISO timestamp with timezone offset.'
      }),
    venue: z.string().min(2).max(160),
    registrationUrl: z
      .string()
      .optional()
      .refine((v) => !v || isSafeAllowedUrl(v, siteConfig.eventRegistrationDomains), {
        message: 'Registration URL must use HTTPS and an allowlisted domain.'
      }),
    registrationDeadline: z
      .string()
      .optional()
      .refine((v) => !v || isValidIsoDateTime(v), {
        message: 'registrationDeadline must be a valid ISO timestamp with timezone offset.'
      }),
    fee: z.string().default('Free'),
    audience: z.enum(['Freshers', 'All NSU Students', 'EEE Students', 'ECE Students', 'CSE Students', 'Chapter Members', 'Open to All']).default('All NSU Students'),
    semesterTag: z.string().min(4).max(32),
    poster: z.string().refine((v) => safeMediaPath(v) !== null, {
      message: 'Poster must be a valid local /media/events/... image path.'
    }),
    posterAlt: z.string().min(3).max(200),
    summary: z.string().min(5).max(500)
  })
});

const notices = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/notices' }),
  schema: z.object({
    title: z.string().min(3).max(180),
    category: z.enum([
      'Advising & Registration',
      'Exams & Rooms',
      'Academic Calendar',
      'EEE Department',
      'Labs & Equipment',
      'Tuition & Payment',
      'Scholarships & Aid',
      'Research & FYDP',
      'Campus & Holiday',
      'General Policy'
    ]),
    publishedAt: z.coerce.date(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    pinned: z.boolean().default(false),
    urgent: z.boolean().default(false),
    summary: z.string().min(5).max(600),
    officialUrl: z.string().refine((v) => isSafeAllowedUrl(v), {
      message: 'Official notice URL must use HTTPS and an allowlisted domain (e.g., northsouth.edu).'
    }),
    sourceLabel: z.string().min(1).max(120).default('North South University')
  }).refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, {
    message: 'endDate cannot be earlier than startDate.'
  })
});

export const collections = { events, notices };
