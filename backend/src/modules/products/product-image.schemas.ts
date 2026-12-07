
import { z } from "zod";

export const productImageIdSchema = z.object({
  id: z.string().uuid("ID da imagem inválido.")
});

export const productImageProductIdSchema = z.object({
  productId: z.string().uuid("ID do produto inválido.")
});

// Atualiza o texto alternativo de uma imagem.
export const updateProductImageSchema = z.object({
  altText: z
    .string()
    .trim()
    .max(180, "O texto alternativo deve ter no máximo 180 caracteres.")
    .nullable()
});

export const reorderProductImagesSchema = z.object({
  imageIds: z
    .array(z.string().uuid("Um dos IDs de imagem é inválido."))
    .min(1, "Informe ao menos uma imagem.")
    .max(8, "Um produto pode ter no máximo 8 imagens.")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "A lista não pode conter IDs repetidos."
    )
});

export type UpdateProductImageInput = z.infer<
  typeof updateProductImageSchema
>;

export type ReorderProductImagesInput = z.infer<
  typeof reorderProductImagesSchema
>;
