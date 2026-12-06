import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { mutualFundSchema } from './mutual-funds';
import { digitalGoldSchema } from './digitalGold';
import { stocksSchema } from './stocks';
import { cryptoSchema } from './crypto';

export const emailIntegrationSchema = z.object({
  _id: z.instanceof(ObjectId).optional(),
  userId: z.instanceof(ObjectId),
  email: z.string().email(),
  refreshToken: z.string(), // AES-256-GCM encrypted
  linkedAt: z.date(),
  lastSyncAt: z.date().nullable(),
  safegoldSender: z.string().default('estatements@safegold.in'),
});

export type EmailIntegration = z.infer<typeof emailIntegrationSchema>;

const MAX_IMPORT_ROWS_PER_ASSET = 5000;

const importRowExclusions = { _id: true, userId: true } as const;

function nullishToUndefined<T extends z.ZodTypeAny>(schema: T) {
  return schema.nullish().transform((value) => value ?? undefined);
}

const importedMutualFundSchema = mutualFundSchema
  .omit({ ...importRowExclusions, platform: true })
  .extend({ fundPrice: z.number().nonnegative() });

const importedGoldSchema = digitalGoldSchema.omit(importRowExclusions).extend({
  tax: z.number().nonnegative().default(0),
  platform: nullishToUndefined(z.string()),
  category: nullishToUndefined(digitalGoldSchema.shape.category.unwrap()),
  borrower: nullishToUndefined(z.string()),
  leasedGrams: nullishToUndefined(z.number().positive()),
});

const importedStockSchema = stocksSchema
  .omit(importRowExclusions)
  .extend({ type: z.literal('credit') });

const importedCryptoSchema = cryptoSchema
  .omit(importRowExclusions)
  .extend({ fees: z.number().nonnegative().default(0) });

function importRows<T extends z.ZodTypeAny>(rowSchema: T) {
  return z.array(rowSchema).max(MAX_IMPORT_ROWS_PER_ASSET).default([]);
}

export const emailImportSchema = z.object({
  mutualFunds: importRows(importedMutualFundSchema),
  gold: importRows(importedGoldSchema),
  stocks: importRows(importedStockSchema),
  crypto: importRows(importedCryptoSchema),
});
