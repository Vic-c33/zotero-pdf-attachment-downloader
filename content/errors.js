(() => {
  PDFAD.ResultCode = Object.freeze({
    ATTACHED: "ATTACHED",
    EXISTING_PDF: "EXISTING_PDF",
    INELIGIBLE_ITEM: "INELIGIBLE_ITEM",
    READ_ONLY_LIBRARY: "READ_ONLY_LIBRARY",
    NO_PROVIDER: "NO_PROVIDER",
    MISSING_IDENTIFIER: "MISSING_IDENTIFIER",
    IDENTIFIER_RESOLUTION_FAILED: "IDENTIFIER_RESOLUTION_FAILED",
    SESSION_NOT_ESTABLISHED: "SESSION_NOT_ESTABLISHED",
    NETWORK_REQUIRED: "NETWORK_REQUIRED",
    HTTP_ERROR: "HTTP_ERROR",
    HTML_RESPONSE: "HTML_RESPONSE",
    INVALID_PDF: "INVALID_PDF",
    ATTACHMENT_IMPORT_FAILED: "ATTACHMENT_IMPORT_FAILED",
    CANCELLED: "CANCELLED",
    QUEUE_RUNNING: "QUEUE_RUNNING",
  });

  const safeDetailKeys = ["status", "statusCode", "host", "itemID", "providerID"];

  function sanitizeDetails(details) {
    const safe = {};
    if (!details || typeof details !== "object") return safe;

    for (const key of safeDetailKeys) {
      if (Object.prototype.hasOwnProperty.call(details, key) && details[key] !== undefined) {
        safe[key] = details[key];
      }
    }
    return safe;
  }

  PDFAD.PluginError = class PluginError extends Error {
    constructor(message, { code, stage, cause, details, retryable } = {}) {
      super(message);
      this.name = "PluginError";
      this.code = code;
      this.stage = stage;
      if (cause !== undefined) this.cause = cause;
      if (retryable) this.retryable = true;
      this.details = sanitizeDetails(details);
    }
  };
})();
