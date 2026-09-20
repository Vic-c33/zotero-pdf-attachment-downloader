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

  function httpError(error, code = PDFAD.ResultCode.HTTP_ERROR) {
    return new PDFAD.PluginError("HTTP request failed", {
      code,
      stage: "download",
      cause: error,
      details: {
        status: error && error.status,
        providerID: "ieee",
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
      let response;
      try {
        response = await this.request("GET", candidate.pdfURL, {
          responseType: "arraybuffer",
          timeout: 30000,
          successCodes: [200],
          headers: { Referer: candidate.landingURL },
        });
      } catch (error) {
        if (error && error.code === PDFAD.ResultCode.CANCELLED) throw error;
        const code = error && error.status === 502
          ? PDFAD.ResultCode.SESSION_NOT_ESTABLISHED
          : PDFAD.ResultCode.HTTP_ERROR;
        throw httpError(error, code);
      }

      if (response.status === 502) {
        throw new PDFAD.PluginError("IEEE session was not established", {
          code: PDFAD.ResultCode.SESSION_NOT_ESTABLISHED,
          stage: "download",
          details: { status: 502, providerID: candidate.providerID },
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
        finalURL: response.responseURL || candidate.pdfURL,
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
