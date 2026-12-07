
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  mkdir,
  rename,
  unlink,
  rm
} from "node:fs/promises";

import sharp, { type Metadata } from "sharp";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

const ALLOWED_FORMATS = new Set([
  "jpeg",
  "png",
  "webp",
  "avif"
]);

const STORAGE_ROOT = path.resolve(
  process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage")
);

const UUID_REGEX =
  "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

// Erros controlados do armazenamento.
export class ProductImageStorageError extends Error {
  constructor(
    public readonly code:
      | "INVALID_IMAGE"
      | "FILE_TOO_LARGE"
      | "STORAGE_ERROR",
    message: string
  ) {
    super(message);
    this.name = "ProductImageStorageError";
  }
}

// Valida o identificador antes de utilizá-lo em caminhos.
function validateProductId(productId: string): void {
  const uuidRegex = new RegExp(`^${UUID_REGEX}$`, "i");

  if (!uuidRegex.test(productId)) {
    throw new ProductImageStorageError(
      "INVALID_IMAGE",
      "Identificador do produto inválido."
    );
  }
}

// Retorna o diretório de armazenamento de um produto.
function getProductDirectory(productId: string): string {
  validateProductId(productId);

  return path.join(
    STORAGE_ROOT,
    "products",
    productId
  );
}

// Remove um arquivo temporário sem interromper o tratamento original.
async function cleanupTemporaryFile(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }

    console.error(
      "[ProductImageStorage] Falha ao remover arquivo temporário:",
      error
    );
  }
}

// Converte e salva uma imagem no formato WebP.
export async function saveProductImage(
  productId: string,
  buffer: Buffer
): Promise<string> {
  validateProductId(productId);

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ProductImageStorageError(
      "INVALID_IMAGE",
      "O arquivo enviado está vazio ou é inválido."
    );
  }

  if (buffer.length > MAX_FILE_SIZE) {
    throw new ProductImageStorageError(
      "FILE_TOO_LARGE",
      "A imagem ultrapassa o limite de 5 MB."
    );
  }

  // Primeiro valida o conteúdo real da imagem.
  let metadata: Metadata;

  try {
    metadata = await sharp(buffer, {
      limitInputPixels: MAX_IMAGE_PIXELS
    }).metadata();
  } catch {
    throw new ProductImageStorageError(
      "INVALID_IMAGE",
      "O arquivo enviado não é uma imagem válida ou está corrompido."
    );
  }

  if (
    !metadata.format ||
    !ALLOWED_FORMATS.has(metadata.format)
  ) {
    throw new ProductImageStorageError(
      "INVALID_IMAGE",
      "Formato inválido. Envie JPEG, PNG, WebP ou AVIF."
    );
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width * metadata.height > MAX_IMAGE_PIXELS
  ) {
    throw new ProductImageStorageError(
      "INVALID_IMAGE",
      "As dimensões da imagem não são permitidas."
    );
  }

  const productDirectory = getProductDirectory(productId);
  const fileName = `${randomUUID()}.webp`;

  const finalPath = path.join(
    productDirectory,
    fileName
  );

  const temporaryPath = `${finalPath}.tmp`;

  try {
    await mkdir(productDirectory, { recursive: true });

    // Normaliza a orientação e converte para WebP.
    try {
      await sharp(buffer, {
        limitInputPixels: MAX_IMAGE_PIXELS
      })
        .rotate()
        .webp({
          quality: 82,
          effort: 4
        })
        .toFile(temporaryPath);
    } catch {
      throw new ProductImageStorageError(
        "INVALID_IMAGE",
        "Não foi possível decodificar ou converter a imagem enviada."
      );
    }

    // Publica o arquivo somente após o processamento completo.
    await rename(temporaryPath, finalPath);

    return `products/${productId}/${fileName}`;
  } catch (error) {
    await cleanupTemporaryFile(temporaryPath);

    if (error instanceof ProductImageStorageError) {
      throw error;
    }

    throw new ProductImageStorageError(
      "STORAGE_ERROR",
      "Não foi possível armazenar a imagem."
    );
  }
}

// Remove uma imagem individual armazenada.
export async function deleteStoredProductImage(
  filePath: string
): Promise<void> {
  const normalizedPath = filePath.replace(/\\/g, "/");

  const filePathRegex = new RegExp(
    `^products/${UUID_REGEX}/${UUID_REGEX}\\.webp$`,
    "i"
  );

  if (!filePathRegex.test(normalizedPath)) {
    throw new ProductImageStorageError(
      "STORAGE_ERROR",
      "Caminho de imagem inválido."
    );
  }

  const absolutePath = path.resolve(
    STORAGE_ROOT,
    ...normalizedPath.split("/")
  );

  const expectedRoot =
    path.resolve(STORAGE_ROOT, "products") + path.sep;

  if (!absolutePath.startsWith(expectedRoot)) {
    throw new ProductImageStorageError(
      "STORAGE_ERROR",
      "O caminho da imagem está fora do armazenamento permitido."
    );
  }

  try {
    await unlink(absolutePath);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }

    throw new ProductImageStorageError(
      "STORAGE_ERROR",
      "Não foi possível excluir o arquivo da imagem."
    );
  }
}

// Remove todas as imagens físicas de um produto.
export async function deleteProductImageDirectory(
  productId: string
): Promise<void> {
  const productDirectory = getProductDirectory(productId);

  try {
    await rm(productDirectory, {
      recursive: true,
      force: true
    });
  } catch {
    throw new ProductImageStorageError(
      "STORAGE_ERROR",
      "Não foi possível excluir as imagens do produto."
    );
  }
}
