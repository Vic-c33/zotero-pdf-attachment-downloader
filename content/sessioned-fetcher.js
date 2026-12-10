(() => {
  function prefix(bytes) {
    return new TextDecoder().decode(bytes.slice(0, 512));
  }

  function contentType(response) {
    if (typeof response.getResponseHeader === "function") {
      return response.getResponseHeader("Content-Type") || "";
    }
    return "";
  }

  function mappedErrorCode(candidate, status) {
    const errorCodes = candidate && candidate.request && candidate.request.errorCodes;
    return errorCodes && errorCodes[status]
      ? errorCodes[status]
      : PDFAD.ResultCode.HTTP_ERROR;
  }

  function retryAfter(response) {
    try {
      return response?.getResponseHeader?.("Retry-After");
    } catch (_error) {
      return undefined;
    }
  }

  function httpError(candidate, { error, response, timedOut } = {}) {
    let status = response?.status ?? error?.status;
    if (status === 0 && error?.responseStatus >= 400 && error.responseStatus <= 599) {
      status = error.responseStatus;
    }
    const throttled = status === 503
      && (retryAfter(response ?? error?.xmlhttp) || retryAfter(error?.channel));
    const retryable = timedOut || status === 0 || status === 408
      || (status >= 500 && status <= 599 && !throttled);
    return new PDFAD.PluginError("HTTP request failed", {
      code: mappedErrorCode(candidate, status),
      stage: "download",
      cause: error,
      retryable,
      details: { status, providerID: candidate.providerID },
    });
  }

  PDFAD.SessionedFetcher = class SessionedFetcher {
    constructor({ http, io, tempFiles }) {
      this.http = http;
      this.io = io;
      this.tempFiles = tempFiles;
      this.cookieContext = http.newCookieContext();
      this.activeCancellers = new Set();
      this.cancelled = false;
      this.disposed = false;
    }

    async request(method, url, options = {}) {
      if (this.cancelled) {
        throw new PDFAD.PluginError("Request cancelled", {
          code: PDFAD.ResultCode.CANCELLED,
          stage: "request",
        });
      }
      let activeCanceller = null;
      const requestOptions = {
        ...options,
        userContextId: this.cookieContext.id,
        timeout: options.timeout ?? 30000,
        errorDelayMax: 0,
        noRetryOnThrottle: true,
        cancellerReceiver: (canceller) => {
          activeCanceller = canceller;
          this.activeCancellers.add(canceller);
        },
      };

      try {
        return await this.http.request(method, url, requestOptions);
      } finally {
        if (activeCanceller) this.activeCancellers.delete(activeCanceller);
      }
    }

    async download(candidate) {
      const request = candidate && candidate.request;
      if (!request || typeof request.url !== "string" || !request.url) {
        throw new TypeError("Download candidate must include request.url");
      }
      const {
        method = "GET",
        url,
        errorCodes: _errorCodes,
        ...providerOptions
      } = request;
      const successCodes = Array.isArray(providerOptions.successCodes)
        ? providerOptions.successCodes
        : [200];
      let response;
      try {
        response = await this.request(method, url, {
          ...providerOptions,
          responseType: "arraybuffer",
          successCodes,
        });
      } catch (error) {
        if (error && error.code === PDFAD.ResultCode.CANCELLED) throw error;
        const timedOut = typeof this.http.TimeoutException === "function"
          && error instanceof this.http.TimeoutException;
        throw httpError(candidate, { error, timedOut });
      }

      if (!successCodes.includes(response.status)) {
        throw httpError(candidate, { response });
      }

      const responseData = new Uint8Array(response.response);
      const path = await this.tempFiles.createPDFPath();
      await this.io.write(path, responseData);
      const stat = await this.io.stat(path);
      const fileData = await this.io.read(path);

      return {
        path,
        status: response.status,
        contentType: contentType(response),
        responseBytes: responseData.byteLength,
        fileBytes: stat.size,
        responseMagic: prefix(responseData),
        fileMagic: prefix(fileData),
        finalURL: response.responseURL || url,
        sourceURL: candidate.sourceURL,
      };
    }

    cancelAll() {
      this.cancelled = true;
      for (const cancel of [...this.activeCancellers]) cancel();
    }

    async dispose() {
      if (this.disposed) return;
      this.disposed = true;
      this.cancelAll();
      await this.cookieContext.dispose();
    }
  };
})();
