PDFAD.ProviderRegistry = class ProviderRegistry {
  constructor() {
    this.entries = [];
    this.nextRegistrationOrder = 0;
  }

  register(provider, priority = 0) {
    this.validateProvider(provider);
    if (this.entries.some((entry) => entry.provider.id === provider.id)) {
      throw new Error(`Provider already registered: ${provider.id}`);
    }

    this.entries.push({
      provider,
      priority,
      registrationOrder: this.nextRegistrationOrder++,
    });
    this.entries.sort(
      (left, right) =>
        right.priority - left.priority || left.registrationOrder - right.registrationOrder,
    );
    return this;
  }

  find(item) {
    for (const entry of this.entries) {
      if (entry.provider.match(item) === true) return entry.provider;
    }
    return null;
  }

  validateProvider(provider) {
    if (!provider || typeof provider.id !== "string" || !provider.id) {
      throw new TypeError("Provider must have a non-empty id");
    }
    for (const method of ["match", "resolve", "describeFailure"]) {
      if (typeof provider[method] !== "function") {
        throw new TypeError(`Provider ${provider.id} must implement ${method}()`);
      }
    }
  }
};
