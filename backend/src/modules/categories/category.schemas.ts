import { z } from "zod";

const slugSchema = z
  .string()
  .trim()
  .min(1, "O slug não pode ser vazio.")
  .max(120, "O slug deve ter no máximo 120 caracteres.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "O slug deve conter apenas letras minúsculas, números e hífens."
  );

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "O nome da categoria é obrigatório.")
    .max(100, "O nome deve ter no máximo 100 caracteres."),

  slug: slugSchema.optional(),

  position: z
    .number()
    .int("A posição deve ser um número inteiro.")
    .min(0, "A posição não pode ser negativa.")
    .optional()
});

export const updateCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "O nome da categoria não pode ser vazio.")
      .max(100, "O nome deve ter no máximo 100 caracteres.")
      .optional(),

    slug: slugSchema.optional(),

    position: z
      .number()
      .int("A posição deve ser um número inteiro.")
      .min(0, "A posição não pode ser negativa.")
      .optional(),

    isActive: z.boolean().optional()
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "Informe pelo menos um campo para atualizar."
  );

export const categoryIdSchema = z.object({
  id: z.string().uuid("O ID informado não é um UUID válido.")
});

export type CreateCategoryInput = z.infer<
  typeof createCategorySchema
>;

export type UpdateCategoryInput = z.infer<
  typeof updateCategorySchema
>;