import type { Provider } from "@dokja/domain";

import type { CatalogSeriesProvider } from "./contracts/series-provider.js";
import { UnsupportedProviderError } from "./errors.js";

export class ProviderRegistry {
  private readonly providers: ReadonlyMap<Provider, CatalogSeriesProvider>;

  constructor(providers: readonly CatalogSeriesProvider[]) {
    this.providers = new Map(
      providers.map((provider) => [provider.metadata.key, provider]),
    );
  }

  get(provider: Provider | string): CatalogSeriesProvider {
    const registered = this.providers.get(provider as Provider);

    if (!registered) throw new UnsupportedProviderError(provider);
    return registered;
  }

  keys(): readonly Provider[] {
    return [...this.providers.keys()];
  }
}
