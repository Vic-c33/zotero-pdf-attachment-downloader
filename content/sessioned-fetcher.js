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

  function httpError(error, candidate) {
    return new PDFAD.PluginError("HTTP request failed", {
      code: mappedErrorCode(candidate, error && error.status),
      stage: "download",
      cause: error,
      details: {
        status: error && error.status,
        providerID: candidate && candidate.providerID,
      },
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
        throw httpError(error, candidate);
      }

      if (!successCodes.includes(response.status)) {
        throw new PDFAD.PluginError("Unexpected HTTP status", {
          code: mappedErrorCode(candidate, response.status),
          stage: "download",
          details: { status: response.status, providerID: candidate.providerID },
        });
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
