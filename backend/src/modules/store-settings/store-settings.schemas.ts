import { z } from "zod";

export const updateStoreSettingsSchema = z.object({
  name: z.string().trim().min(1, "O nome da loja é obrigatório.").max(160).optional(),
  whatsapp: z.string().trim().max(30).nullable().optional()
});

export type UpdateStoreSettingsInput = z.infer<
  typeof updateStoreSettingsSchema
>;
