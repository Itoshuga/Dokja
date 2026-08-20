export type ProviderErrorCode =
  | "PROVIDER_NOT_FOUND"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_RESPONSE_INVALID"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_UNAVAILABLE";

export abstract class ProviderClientError extends Error {
  abstract readonly code: ProviderErrorCode;
  abstract readonly retryable: boolean;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class ProviderNotFoundError extends ProviderClientError {
  readonly code = "PROVIDER_NOT_FOUND" as const;
  readonly retryable = false;
}

export class ProviderRateLimitError extends ProviderClientError {
  readonly code = "PROVIDER_RATE_LIMITED" as const;
  readonly retryable = true;

  constructor(
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export class ProviderResponseError extends ProviderClientError {
  readonly code = "PROVIDER_RESPONSE_INVALID" as const;
  readonly retryable = false;

  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export class ProviderTimeoutError extends ProviderClientError {
  readonly code = "PROVIDER_TIMEOUT" as const;
  readonly retryable = true;
}

export class ProviderUnavailableError extends ProviderClientError {
  readonly code = "PROVIDER_UNAVAILABLE" as const;
  readonly retryable = true;

  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export class UnsupportedProviderError extends Error {
  constructor(readonly provider: string) {
    super(`Le provider ${provider} n'est pas pris en charge.`);
    this.name = "UnsupportedProviderError";
  }
}
