import type { Provider } from "@dokja/domain";

export type ProviderMetadata = Readonly<{
  key: Provider;
  displayName: string;
}>;
