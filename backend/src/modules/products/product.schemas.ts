
import { z } from "zod";

const categoryIdSchema = z
  .string()
  .uuid("O ID da categoria não é um UUID válido.");

const skuSchema = z
  .string()
  .trim()
  .min(1, "O SKU não pode ser vazio.")
  .max(100, "O SKU deve ter no máximo 100 caracteres.")
  .optional()
  .nullable();

export const createProductSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "O nome do produto é obrigatório.")
    .max(150, "O nome deve ter no máximo 150 caracteres."),

  slug: z
    .string()
    .trim()
    .min(1, "O slug não pode ser vazio.")
    .max(180, "O slug deve ter no máximo 180 caracteres.")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "O slug deve conter apenas letras minúsculas, números e hífens."
    )
    .optional(),

  description: z
    .string()
    .trim()
    .max(5000, "A descrição deve ter no máximo 5000 caracteres.")
    .optional()
    .nullable(),

  sku: skuSchema,

  categoryId: categoryIdSchema.optional().nullable(),

  priceCents: z
    .number()
    .int("O preço deve ser informado em centavos.")
    .min(0, "O preço não pode ser negativo."),

  compareAtCents: z
    .number()
    .int("O preço de referência deve ser informado em centavos.")
    .min(0, "O preço de referência não pode ser negativo.")
    .optional()
    .nullable(),

  stockQuantity: z
    .number()
    .int("O estoque deve ser um número inteiro.")
    .min(0, "O estoque não pode ser negativo.")
    .default(0),

  condition: z
    .enum(["NEW", "REFURBISHED", "USED"])
    .default("NEW"),

  status: z
    .enum(["DRAFT", "ACTIVE", "ARCHIVED"])
    .default("DRAFT")
});

export const updateProductSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "O nome do produto não pode ser vazio.")
      .max(150, "O nome deve ter no máximo 150 caracteres.")
      .optional(),

    slug: z
      .string()
      .trim()
      .min(1, "O slug não pode ser vazio.")
      .max(180, "O slug deve ter no máximo 180 caracteres.")
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "O slug deve conter apenas letras minúsculas, números e hífens."
      )
      .optional(),

    description: z
      .string()
      .trim()
      .max(5000, "A descrição deve ter no máximo 5000 caracteres.")
      .nullable()
      .optional(),

    sku: skuSchema,

    categoryId: categoryIdSchema.nullable().optional(),

    priceCents: z
      .number()
      .int("O preço deve ser informado em centavos.")
      .min(0, "O preço não pode ser negativo.")
      .optional(),

    compareAtCents: z
      .number()
      .int("O preço de referência deve ser informado em centavos.")
      .min(0, "O preço de referência não pode ser negativo.")
      .nullable()
      .optional(),

    stockQuantity: z
      .number()
      .int("O estoque deve ser um número inteiro.")
      .min(0, "O estoque não pode ser negativo.")
      .optional(),

    condition: z
      .enum(["NEW", "REFURBISHED", "USED"])
      .optional(),

    status: z
      .enum(["DRAFT", "ACTIVE", "ARCHIVED"])
      .optional()
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "Informe pelo menos um campo para atualizar."
  );

export const productIdSchema = z.object({
  id: z.string().uuid("O ID do produto não é um UUID válido.")
});

export type CreateProductInput = z.infer<
  typeof createProductSchema
>;

export type UpdateProductInput = z.infer<
  typeof updateProductSchema
>;
