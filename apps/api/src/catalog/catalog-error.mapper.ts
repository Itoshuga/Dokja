import {
  CatalogPersistenceUnavailableError,
  CatalogSeriesNotFoundError,
  CatalogSeriesSourceMissingError,
} from "@dokja/application";
import {
  ProviderClientError,
  UnsupportedProviderError,
} from "@dokja/providers";
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Logger } from "@nestjs/common";

type ErrorLogger = Pick<Logger, "warn">;

export function rethrowCatalogError(
  error: unknown,
  logger: ErrorLogger,
  provider: string,
  operation: string,
): never {
  if (error instanceof UnsupportedProviderError) {
    throw new BadRequestException({
      code: "UNSUPPORTED_PROVIDER",
      message: error.message,
    });
  }

  if (error instanceof CatalogSeriesNotFoundError) {
    throw new NotFoundException({
      code: "SERIES_NOT_FOUND",
      message: error.message,
    });
  }

  if (error instanceof CatalogSeriesSourceMissingError) {
    throw new ConflictException({
      code: "SERIES_SOURCE_MISSING",
      message: error.message,
    });
  }

  if (error instanceof CatalogPersistenceUnavailableError) {
    logger.warn(
      `provider=${provider} operation=${operation} failure=PERSISTENCE_UNAVAILABLE`,
    );
    throw new ServiceUnavailableException({
      code: "PERSISTENCE_UNAVAILABLE",
      message: error.message,
    });
  }

  if (error instanceof ProviderClientError) {
    logger.warn(
      `provider=${provider} operation=${operation} failure=${error.code}`,
    );

    const body = {
      code: error.code,
      message: error.message,
      ...(error.code === "PROVIDER_RATE_LIMITED" &&
      "retryAfterSeconds" in error &&
      typeof error.retryAfterSeconds === "number"
        ? { retryAfterSeconds: error.retryAfterSeconds }
        : {}),
    };

    if (error.code === "PROVIDER_NOT_FOUND") {
      throw new NotFoundException(body);
    }
    if (error.code === "PROVIDER_RESPONSE_INVALID") {
      throw new BadGatewayException(body);
    }
    throw new ServiceUnavailableException(body);
  }

  throw error;
}
