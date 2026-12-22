import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { mapDetailsValid } from './lib/map-details';

const coordinate = z.tuple([
  z.number().min(-90).max(90),
  z.number().min(-180).max(180),
]);
const sheetPosition = z.tuple([
  z.number().min(0).max(1),
  z.number().min(0).max(1),
]);

const tours = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/tours' }),
  schema: z
    .object({
      title: z.string().min(1),
      subtitle: z.string().min(1),
      totalDistance: z.string().min(1),
      estimatedTime: z.string().min(1),
      kmlFile: z.string().regex(/^\/routes\/[a-zA-Z0-9/_-]+\.kml$/),
      kind: z.enum(['basecamp', 'driving']).default('driving'),
      demonstration: z.boolean().default(false),
      turnMapAppendix: z.boolean().default(false),
      generatedDirections: z.boolean().default(false),
      providedDirections: z.boolean().default(false),
      routeMapPrint: z.boolean().default(false),
      directionNotes: z.record(z.string(), z.array(z.string())).default({}),
      printLayout: z.enum(['standard', 'letter-landscape']).default('standard'),
      printMap: z
        .string()
        .regex(/^\/images\/[a-zA-Z0-9/_-]+\.(svg|png|jpg|webp)$/)
        .optional(),
      order: z.number().default(10),
      notice: z.string().min(1),
      printNote: z.string().min(1).optional(),
      referenceImages: z
        .array(
          z.object({
            src: z
              .string()
              .regex(/^\/images\/[a-zA-Z0-9/_-]+\.(png|jpg|webp)$/),
            alt: z.string().min(1),
            caption: z.string().min(1),
            width: z.number().int().positive(),
            height: z.number().int().positive(),
          }),
        )
        .default([]),
      printInsets: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z][a-z0-9-]*$/),
            title: z.string().min(1).max(80),
            position: z.enum(['top-right', 'bottom-left']),
            categories: z.array(z.string()).min(1),
            labelLocations: z.boolean().default(false),
          }),
        )
        .max(2)
        .default([]),
      printCallouts: z
        .array(
          z.object({
            category: z.string().min(1),
            number: z.number().int().min(1).max(9),
            label: z.string().min(1).max(60),
            detail: z.string().min(1).max(80),
            overviewPosition: sheetPosition,
            detailPosition: sheetPosition,
          }),
        )
        .max(6)
        .default([]),
      legendItems: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z][a-z0-9-]*$/),
            label: z.string().min(1),
            iconType: z.enum([
              'star',
              'flag',
              'parking',
              'camp',
              'view',
              'bed',
              'pin',
              'warning',
            ]),
            color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
            lineStyle: z.enum(['solid', 'dashed']).optional(),
            // Maps source KML style IDs to this category; explicit ExtendedData category wins.
            kmlStyles: z.array(z.string()).default([]),
          }),
        )
        .min(1)
        .refine(
          (items) =>
            new Set(items.map((item) => item.id)).size === items.length,
          'Legend IDs must be unique',
        ),
      navigation: z.object({
        label: z.string().min(1).default('Open driving directions'),
        scenicMapUrl: z.url({ protocol: /^https$/ }).optional(),
        origin: coordinate,
        destination: coordinate,
        // Google mobile browser URLs support at most three intermediate waypoints.
        waypoints: z.array(coordinate).max(3).default([]),
      }),
    })
    .refine(
      (data) =>
        !data.routeMapPrint ||
        (data.kind === 'driving' &&
          data.printLayout === 'letter-landscape' &&
          !data.generatedDirections &&
          (!data.turnMapAppendix || data.providedDirections)),
      {
        message:
          'Route-map printing requires a landscape driving guide without generated directions; an appendix must use providedDirections.',
        path: ['routeMapPrint'],
      },
    )
    .refine(
      (data) =>
        !data.providedDirections ||
        (data.routeMapPrint &&
          data.turnMapAppendix &&
          !data.generatedDirections),
      {
        message:
          'Provided directions require route-map printing and a route-grouped turn appendix, without generated directions.',
        path: ['providedDirections'],
      },
    )
    .refine(
      (data) =>
        mapDetailsValid(
          data.printInsets,
          data.printCallouts,
          data.legendItems.map((item) => item.id),
        ),
      {
        message:
          'Map details must use known categories and unique inset IDs, corner positions, and callout numbers/categories.',
        path: ['printInsets'],
      },
    )
    .refine(
      (data) =>
        !data.turnMapAppendix ||
        (data.kind === 'driving' && data.printLayout === 'letter-landscape'),
      {
        message:
          'Turn-map appendices require kind: driving and printLayout: letter-landscape.',
        path: ['turnMapAppendix'],
      },
    ),
});

export const collections = { tours };
