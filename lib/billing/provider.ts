import { getDodoConfig, type DodoConfig } from "../env";

export type CheckoutPlan = "creator" | "pro" | "pack";

export type BillingProvider = {
  createCheckout(input: {
    userId: string;
    plan: CheckoutPlan;
  }): Promise<{ url: string }>;
  syncSubscription(input: { providerSubscriptionId: string }): Promise<void>;
  customerPortalUrl(input: { providerCustomerId: string }): Promise<string>;
};

export function isDodoConfigured(config: DodoConfig = getDodoConfig()): boolean {
  return Boolean(
    config.apiKey &&
      config.webhookSecret &&
      config.productCreator &&
      config.productPro &&
      config.productPack20,
  );
}

export function createDodoProvider(config: DodoConfig = getDodoConfig()): BillingProvider {
  return {
    async createCheckout() {
      assertConfigured(config);
      throw new Error("not configured");
    },
    async syncSubscription() {
      assertConfigured(config);
      throw new Error("not configured");
    },
    async customerPortalUrl() {
      assertConfigured(config);
      throw new Error("not configured");
    },
  };
}

function assertConfigured(config: DodoConfig): void {
  if (!config.apiKey || !config.webhookSecret) {
    throw new Error("not configured");
  }
}
