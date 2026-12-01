import { z } from 'zod';

export const CATEGORIES = ['electricity', 'transportation', 'products', 'waste'] as const;
export const REPORTING_PERIODS = ['day', 'week', 'month', 'year'] as const;
export const ELECTRICITY_SOURCES = ['grid', 'solar', 'natural_gas'] as const;
export const TRANSPORT_MODES = [
  'car_petrol',
  'car_diesel',
  'car_electric',
  'motorcycle',
  'bus',
  'train',
  'metro',
  'bicycle',
  'walking',
  'flight',
] as const;
export const PRODUCT_TYPES = [
  'beef',
  'poultry',
  'vegetables',
  'dairy',
  'clothing',
  'electronics',
] as const;
export const WASTE_TYPES = ['landfill', 'recycled', 'composted'] as const;

export const CategorySchema = z.enum(CATEGORIES);
export const ReportingPeriodSchema = z.enum(REPORTING_PERIODS);

const quantitySchema = z.number().finite().gt(0);
const unitSchema = z.string().trim().min(1);
const isoTimestampSchema = z.string().datetime({ offset: true });

export const ElectricityDetailsSchema = z.object({ sourceType: z.enum(ELECTRICITY_SOURCES) });
export const TransportationDetailsSchema = z.object({
  mode: z.enum(TRANSPORT_MODES),
  distanceKm: z.number().finite().gt(0),
  tripCount: z.number().int().gte(1),
});
export const ProductsDetailsSchema = z.object({ productType: z.enum(PRODUCT_TYPES) });
export const WasteDetailsSchema = z.object({ wasteType: z.enum(WASTE_TYPES) });

const baseShape = {
  id: z.string().min(1),
  reportingPeriod: ReportingPeriodSchema,
  quantity: quantitySchema,
  unit: unitSchema,
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
};

export const ActivityEntrySchema = z.discriminatedUnion('category', [
  z.object({ ...baseShape, category: z.literal('electricity'), details: ElectricityDetailsSchema }),
  z.object({
    ...baseShape,
    category: z.literal('transportation'),
    details: TransportationDetailsSchema,
  }),
  z.object({ ...baseShape, category: z.literal('products'), details: ProductsDetailsSchema }),
  z.object({ ...baseShape, category: z.literal('waste'), details: WasteDetailsSchema }),
]);

export const BackupFileSchema = z.object({
  schemaVersion: z.number().int().gte(1),
  exportedAt: isoTimestampSchema,
  entries: z.array(ActivityEntrySchema),
});

export type Category = z.infer<typeof CategorySchema>;
export type ReportingPeriod = z.infer<typeof ReportingPeriodSchema>;
export type ElectricityDetails = z.infer<typeof ElectricityDetailsSchema>;
export type TransportationDetails = z.infer<typeof TransportationDetailsSchema>;
export type ProductsDetails = z.infer<typeof ProductsDetailsSchema>;
export type WasteDetails = z.infer<typeof WasteDetailsSchema>;
export type ActivityEntry = z.infer<typeof ActivityEntrySchema>;
export type BackupFile = z.infer<typeof BackupFileSchema>;

export const BACKUP_SCHEMA_VERSION = 1;
