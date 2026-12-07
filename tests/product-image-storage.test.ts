import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const TEST_PRODUCT_ID = "182f0ab7-11f5-4754-a12a-7909e33b4e25";
const INVALID_PRODUCT_ID = "produto-invalido";

let storageRoot: string;

let storageService: typeof import("../backend/src/modules/products/product-image-storage.service.ts");

async function createValidImage(): Promise<Buffer> {
  return sharp({
    create: {
      width: 20,
      height: 20,
      channels: 3,
      background: { r: 30, g: 120, b: 200 }
    }
  })
    .png()
    .toBuffer();
}

describe("ProductImageStorageService", () => {
  beforeAll(async () => {
    // Cada execução utiliza um armazenamento temporário isolado.
    storageRoot = await mkdtemp(
      path.join(os.tmpdir(), "loja-virtual-image-tests-")
    );

    // O serviço lê STORAGE_DIR durante a importação.
    process.env.STORAGE_DIR = storageRoot;

    storageService = await import(
      "../backend/src/modules/products/product-image-storage.service.ts"
    );
  });

  afterAll(async () => {
    // Remove todos os arquivos criados pelos testes.
    await rm(storageRoot, { recursive: true, force: true });
  });

  describe("saveProductImage", () => {
    it("deve rejeitar um identificador de produto inválido", async () => {
      await expect(
        storageService.saveProductImage(INVALID_PRODUCT_ID, await createValidImage())
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });

    it("deve rejeitar um buffer vazio", async () => {
      await expect(
        storageService.saveProductImage(TEST_PRODUCT_ID, Buffer.alloc(0))
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });

    it("deve rejeitar um valor que não seja Buffer", async () => {
      await expect(
        storageService.saveProductImage(
          TEST_PRODUCT_ID,
          "não é um buffer" as unknown as Buffer
        )
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });

    it("deve rejeitar arquivos maiores que 5 MB", async () => {
      const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1);

      await expect(
        storageService.saveProductImage(TEST_PRODUCT_ID, oversizedBuffer)
      ).rejects.toMatchObject({
        code: "FILE_TOO_LARGE"
      });
    });

    it("deve rejeitar arquivos corrompidos", async () => {
      await expect(
        storageService.saveProductImage(
          TEST_PRODUCT_ID,
          Buffer.from("arquivo inválido")
        )
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });

    it("deve rejeitar formatos não permitidos", async () => {
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>'
      );

      await expect(
        storageService.saveProductImage(TEST_PRODUCT_ID, svg)
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });

    it("deve rejeitar imagens que ultrapassem o limite de pixels", async () => {
      const oversizedImage = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="7000" height="6000"><rect width="7000" height="6000" fill="red"/></svg>'
      );

      await expect(
        storageService.saveProductImage(TEST_PRODUCT_ID, oversizedImage)
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });

    it("deve converter e salvar uma imagem válida em WebP", async () => {
      const imageBuffer = await createValidImage();

      const filePath = await storageService.saveProductImage(
        TEST_PRODUCT_ID,
        imageBuffer
      );

      expect(filePath).toMatch(
        /^products\/[0-9a-f-]+\/[0-9a-f-]+\.webp$/i
      );

      const absolutePath = path.join(
        storageRoot,
        ...filePath.split("/")
      );

      const fileStats = await stat(absolutePath);
      const savedBuffer = await readFile(absolutePath);
      const metadata = await sharp(savedBuffer).metadata();

      expect(fileStats.size).toBeGreaterThan(0);
      expect(metadata.format).toBe("webp");
      expect(metadata.width).toBe(20);
      expect(metadata.height).toBe(20);
    });
  });

  describe("deleteStoredProductImage", () => {
    it("deve remover uma imagem existente", async () => {
      const filePath = await storageService.saveProductImage(
        TEST_PRODUCT_ID,
        await createValidImage()
      );

      const absolutePath = path.join(
        storageRoot,
        ...filePath.split("/")
      );

      await storageService.deleteStoredProductImage(filePath);

      await expect(stat(absolutePath)).rejects.toMatchObject({
        code: "ENOENT"
      });
    });

    it("deve aceitar a exclusão de um arquivo que já não existe", async () => {
      const missingFilePath =
        `products/${TEST_PRODUCT_ID}/` +
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp";

      await expect(
        storageService.deleteStoredProductImage(missingFilePath)
      ).resolves.toBeUndefined();
    });

    it("deve rejeitar caminhos inválidos", async () => {
      await expect(
        storageService.deleteStoredProductImage(
          "../../arquivo.webp"
        )
      ).rejects.toMatchObject({
        code: "STORAGE_ERROR"
      });
    });

    it("deve rejeitar caminhos que não correspondam ao padrão permitido", async () => {
      await expect(
        storageService.deleteStoredProductImage(
          `products/${TEST_PRODUCT_ID}/imagem.jpg`
        )
      ).rejects.toMatchObject({
        code: "STORAGE_ERROR"
      });
    });
  });

  describe("deleteProductImageDirectory", () => {
    it("deve remover a pasta e todas as imagens do produto", async () => {
      await storageService.saveProductImage(
        TEST_PRODUCT_ID,
        await createValidImage()
      );

      const productDirectory = path.join(
        storageRoot,
        "products",
        TEST_PRODUCT_ID
      );

      await storageService.deleteProductImageDirectory(TEST_PRODUCT_ID);

      await expect(stat(productDirectory)).rejects.toMatchObject({
        code: "ENOENT"
      });
    });

    it("deve aceitar a exclusão de uma pasta inexistente", async () => {
      await expect(
        storageService.deleteProductImageDirectory(TEST_PRODUCT_ID)
      ).resolves.toBeUndefined();
    });

    it("deve rejeitar um identificador inválido", async () => {
      await expect(
        storageService.deleteProductImageDirectory(INVALID_PRODUCT_ID)
      ).rejects.toMatchObject({
        code: "INVALID_IMAGE"
      });
    });
  });
});
