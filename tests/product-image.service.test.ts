import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../backend/src/generated/prisma/client.ts";

const mocks = vi.hoisted(() => {
  const transaction = {
    product: {
      findUnique: vi.fn()
    },
    productImage: {
      count: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn()
    }
  };

  const prisma = {
    product: {
      findUnique: vi.fn()
    },
    productImage: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn()
    },
    $transaction: vi.fn()
  };

  return {
    prisma,
    transaction,
    saveProductImage: vi.fn(),
    deleteStoredProductImage: vi.fn()
  };
});

vi.mock("../backend/src/database/prisma.js", () => ({
  prisma: mocks.prisma
}));

vi.mock("../backend/src/modules/products/product-image-storage.service.js", () => ({
  saveProductImage: mocks.saveProductImage,
  deleteStoredProductImage: mocks.deleteStoredProductImage,
  ProductImageStorageError: class ProductImageStorageError extends Error {
    constructor(
      public readonly code: "INVALID_IMAGE" | "FILE_TOO_LARGE" | "STORAGE_ERROR",
      message: string
    ) {
      super(message);
      this.name = "ProductImageStorageError";
    }
  }
}));

import {
  addProductImage,
  deleteProductImage,
  listProductImages,
  reorderProductImages,
  updateProductImageAltText,
  ProductImageServiceError
} from "../backend/src/modules/products/product-image.service.ts";

import { ProductImageStorageError } from "../backend/src/modules/products/product-image-storage.service.js";

const PRODUCT_ID = "182f0ab7-11f5-4754-a12a-7909e33b4e25";
const IMAGE_ID = "1b704a21-c825-4eb8-8033-79f29b2c10a2";
const SECOND_IMAGE_ID = "2b704a21-c825-4eb8-8033-79f29b2c10a2";
const FILE_PATH = `products/${PRODUCT_ID}/1635571a-af6f-4da0-8df3-72f3717548e9.webp`;

const imageRecord = {
  id: IMAGE_ID,
  productId: PRODUCT_ID,
  filePath: FILE_PATH,
  altText: "Imagem de teste",
  position: 0,
  createdAt: new Date()
};

const transaction = mocks.transaction;

function createPrismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(
    "Erro simulado do Prisma",
    {
      code,
      clientVersion: "test"
    }
  );
}

describe("ProductImageService", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.saveProductImage.mockResolvedValue(FILE_PATH);
    mocks.deleteStoredProductImage.mockResolvedValue(undefined);

    mocks.prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );

    transaction.product.findUnique.mockResolvedValue({
      id: PRODUCT_ID
    });

    transaction.productImage.count.mockResolvedValue(0);

    transaction.productImage.aggregate.mockResolvedValue({
      _max: { position: -1 }
    });

    transaction.productImage.create.mockResolvedValue(imageRecord);
    transaction.productImage.findMany.mockResolvedValue([imageRecord]);
    transaction.productImage.update.mockResolvedValue(imageRecord);

    mocks.prisma.product.findUnique.mockResolvedValue({
      id: PRODUCT_ID
    });

    mocks.prisma.productImage.findMany.mockResolvedValue([imageRecord]);
    mocks.prisma.productImage.findFirst.mockResolvedValue(imageRecord);
    mocks.prisma.productImage.update.mockResolvedValue(imageRecord);
    mocks.prisma.productImage.delete.mockResolvedValue(imageRecord);
  });

  describe("listProductImages", () => {
    it("deve listar as imagens de um produto existente", async () => {
      const result = await listProductImages(PRODUCT_ID);

      expect(result).toEqual([imageRecord]);
      expect(mocks.prisma.productImage.findMany).toHaveBeenCalledWith({
        where: { productId: PRODUCT_ID },
        orderBy: [
          { position: "asc" },
          { createdAt: "asc" }
        ]
      });
    });

    it("deve rejeitar a listagem de um produto inexistente", async () => {
      mocks.prisma.product.findUnique.mockResolvedValue(null);

      await expect(
        listProductImages(PRODUCT_ID)
      ).rejects.toMatchObject({
        code: "NOT_FOUND"
      });

      expect(mocks.prisma.productImage.findMany).not.toHaveBeenCalled();
    });
  });

  describe("addProductImage", () => {
    it("deve cadastrar uma imagem com sucesso", async () => {
      const result = await addProductImage(
        PRODUCT_ID,
        Buffer.from("imagem"),
        "  Camiseta frontal  "
      );

      expect(result).toEqual(imageRecord);
      expect(mocks.saveProductImage).toHaveBeenCalled();
      expect(transaction.productImage.create).toHaveBeenCalledWith({
        data: {
          productId: PRODUCT_ID,
          filePath: FILE_PATH,
          altText: "Camiseta frontal",
          position: 0
        }
      });

      expect(mocks.deleteStoredProductImage).not.toHaveBeenCalled();
    });

    it("deve rejeitar texto alternativo maior que 180 caracteres", async () => {
      await expect(
        addProductImage(PRODUCT_ID, Buffer.from("imagem"), "a".repeat(181))
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });

      expect(mocks.saveProductImage).not.toHaveBeenCalled();
    });

    it("deve rejeitar cadastro quando o produto não existe e limpar o arquivo", async () => {
      transaction.product.findUnique.mockResolvedValue(null);

      await expect(
        addProductImage(PRODUCT_ID, Buffer.from("imagem"))
      ).rejects.toMatchObject({
        code: "NOT_FOUND"
      });

      expect(mocks.deleteStoredProductImage).toHaveBeenCalledWith(FILE_PATH);
    });

    it("deve respeitar o limite de oito imagens e limpar o arquivo excedente", async () => {
      transaction.productImage.count.mockResolvedValue(8);

      await expect(
        addProductImage(PRODUCT_ID, Buffer.from("imagem"))
      ).rejects.toMatchObject({
        code: "LIMIT_REACHED"
      });

      expect(transaction.productImage.create).not.toHaveBeenCalled();
      expect(mocks.deleteStoredProductImage).toHaveBeenCalledWith(FILE_PATH);
    });

    it("deve converter erros do armazenamento em erros do serviço", async () => {
      mocks.saveProductImage.mockRejectedValue(
        new ProductImageStorageError("FILE_TOO_LARGE", "Arquivo muito grande")
      );

      await expect(
        addProductImage(PRODUCT_ID, Buffer.from("imagem"))
      ).rejects.toMatchObject({
        code: "FILE_TOO_LARGE"
      });
    });

    it("deve converter conflito de transação em CONFLICT e limpar o arquivo", async () => {
      mocks.prisma.$transaction.mockRejectedValue(
        createPrismaError("P2034")
      );

      await expect(
        addProductImage(PRODUCT_ID, Buffer.from("imagem"))
      ).rejects.toMatchObject({
        code: "CONFLICT"
      });

      expect(mocks.deleteStoredProductImage).toHaveBeenCalledWith(FILE_PATH);
    });
  });

  describe("updateProductImageAltText", () => {
    it("deve atualizar o texto alternativo", async () => {
      await updateProductImageAltText(
        PRODUCT_ID,
        IMAGE_ID,
        "  Camiseta traseira  "
      );

      expect(mocks.prisma.productImage.update).toHaveBeenCalledWith({
        where: { id: IMAGE_ID },
        data: { altText: "Camiseta traseira" }
      });
    });

    it("deve rejeitar texto alternativo maior que 180 caracteres", async () => {
      await expect(
        updateProductImageAltText(
          PRODUCT_ID,
          IMAGE_ID,
          "a".repeat(181)
        )
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });

      expect(mocks.prisma.productImage.findFirst).not.toHaveBeenCalled();
    });

    it("deve rejeitar imagem que não pertence ao produto", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue(null);

      await expect(
        updateProductImageAltText(PRODUCT_ID, IMAGE_ID, "Texto")
      ).rejects.toMatchObject({
        code: "NOT_FOUND"
      });
    });
  });

  describe("reorderProductImages", () => {
    it("deve rejeitar IDs repetidos", async () => {
      await expect(
        reorderProductImages(PRODUCT_ID, [IMAGE_ID, IMAGE_ID])
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });

      expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
    });

    it("deve rejeitar uma lista incompleta ou com imagens de outro produto", async () => {
      transaction.productImage.findMany.mockResolvedValue([
        { id: IMAGE_ID },
        { id: SECOND_IMAGE_ID }
      ]);

      await expect(
        reorderProductImages(PRODUCT_ID, [IMAGE_ID])
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });

    it("deve reordenar todas as imagens na ordem solicitada", async () => {
      transaction.productImage.findMany
        .mockResolvedValueOnce([
          { id: IMAGE_ID },
          { id: SECOND_IMAGE_ID }
        ])
        .mockResolvedValueOnce([
          { ...imageRecord, position: 0 },
          { ...imageRecord, id: SECOND_IMAGE_ID, position: 1 }
        ]);

      const result = await reorderProductImages(
        PRODUCT_ID,
        [SECOND_IMAGE_ID, IMAGE_ID]
      );

      expect(transaction.productImage.update).toHaveBeenNthCalledWith(1, {
        where: { id: SECOND_IMAGE_ID },
        data: { position: 0 }
      });

      expect(transaction.productImage.update).toHaveBeenNthCalledWith(2, {
        where: { id: IMAGE_ID },
        data: { position: 1 }
      });

      expect(result).toHaveLength(2);
    });

    it("deve converter conflito de transação em CONFLICT", async () => {
      mocks.prisma.$transaction.mockRejectedValue(
        createPrismaError("P2034")
      );

      await expect(
        reorderProductImages(PRODUCT_ID, [IMAGE_ID])
      ).rejects.toMatchObject({
        code: "CONFLICT"
      });
    });
  });

  describe("deleteProductImage", () => {
    it("deve remover o arquivo físico e o registro do banco", async () => {
      const result = await deleteProductImage(PRODUCT_ID, IMAGE_ID);

      expect(mocks.deleteStoredProductImage).toHaveBeenCalledWith(FILE_PATH);
      expect(mocks.prisma.productImage.delete).toHaveBeenCalledWith({
        where: { id: IMAGE_ID }
      });

      expect(
        mocks.deleteStoredProductImage.mock.invocationCallOrder[0]
      ).toBeLessThan(
        mocks.prisma.productImage.delete.mock.invocationCallOrder[0]
      );

      expect(result).toEqual(imageRecord);
    });

    it("deve preservar o registro se a exclusão física falhar", async () => {
      mocks.deleteStoredProductImage.mockRejectedValue(
        new ProductImageStorageError("STORAGE_ERROR", "Falha no disco")
      );

      await expect(
        deleteProductImage(PRODUCT_ID, IMAGE_ID)
      ).rejects.toMatchObject({
        code: "STORAGE_ERROR"
      });

      expect(mocks.prisma.productImage.delete).not.toHaveBeenCalled();
    });

    it("deve rejeitar imagem inexistente", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue(null);

      await expect(
        deleteProductImage(PRODUCT_ID, IMAGE_ID)
      ).rejects.toMatchObject({
        code: "NOT_FOUND"
      });

      expect(mocks.deleteStoredProductImage).not.toHaveBeenCalled();
    });

    it("deve converter registro já removido no banco em NOT_FOUND", async () => {
      mocks.prisma.productImage.delete.mockRejectedValue(
        createPrismaError("P2025")
      );

      await expect(
        deleteProductImage(PRODUCT_ID, IMAGE_ID)
      ).rejects.toMatchObject({
        code: "NOT_FOUND"
      });
    });
  });
});
