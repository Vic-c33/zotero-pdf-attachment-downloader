(() => {
  const providerID = "ieee";

  function normalizeDOI(value) {
    return String(value || "")
      .trim()
      .replace(/^doi:\s*/i, "")
      .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
      .trim();
  }

  function parseIEEEArticleURL(value, { requireHTTPS = true } = {}) {
    if (!value) return null;
    try {
      const url = new URL(String(value).trim());
      if (requireHTTPS && url.protocol !== "https:") return null;
      if (!requireHTTPS && url.protocol !== "https:" && url.protocol !== "http:") return null;
      if (url.hostname.toLowerCase() !== "ieeexplore.ieee.org") return null;
      if (url.port || url.username || url.password) return null;
      const match = url.pathname.match(/^\/document\/(\d+)\/?$/);
      return match ? match[1] : null;
    } catch (_error) {
      return null;
    }
  }

  function parseExtraArticleNumbers(value) {
    const articleNumbers = [];
    for (const line of String(value || "").split(/\r?\n/)) {
      const match = line.match(/^\s*(?:IEEE Article Number|arnumber)\s*[:=]\s*(\d+)\s*$/i);
      if (match) articleNumbers.push(match[1]);
    }
    return articleNumbers;
  }

  function directArticleNumbers(item) {
    const articleNumbers = [];
    const fromURL = parseIEEEArticleURL(item.getField("url"));
    if (fromURL) articleNumbers.push(fromURL);
    articleNumbers.push(...parseExtraArticleNumbers(item.getField("extra")));
    return [...new Set(articleNumbers)];
  }

  function responseHeader(response, name) {
    if (typeof response.getResponseHeader === "function") {
      return response.getResponseHeader(name);
    }
    const headers = response.headers || {};
    const expected = name.toLowerCase();
    for (const [headerName, value] of Object.entries(headers)) {
      if (headerName.toLowerCase() === expected) return value;
    }
    return null;
  }

  function parseCrossrefBody(response) {
    if (response.response && typeof response.response === "object") return response.response;
    return JSON.parse(response.responseText || "");
  }

  function crossrefResourceURLs(message) {
    const urls = [];
    if (message.resource && message.resource.primary && message.resource.primary.URL) {
      urls.push(message.resource.primary.URL);
    }
    if (message.resource && Array.isArray(message.resource.secondary)) {
      for (const resource of message.resource.secondary) {
        if (resource && resource.URL) urls.push(resource.URL);
      }
    }
    if (Array.isArray(message.link)) {
      for (const link of message.link) {
        if (link && link.URL) urls.push(link.URL);
      }
    }
    if (message.URL) urls.push(message.URL);
    return urls;
  }

  function isIEEEURL(value) {
    try {
      const hostname = new URL(value).hostname.toLowerCase();
      return hostname === "ieee.org" || hostname.endsWith(".ieee.org");
    } catch (_error) {
      return false;
    }
  }

  function hasIEEEOwnership(message, resourceURLs) {
    const publisher = String(message.publisher || "");
    const member = String(message.member || "").replace(/\/$/, "");
    return (
      /IEEE/i.test(publisher) ||
      member === "263" ||
      member.endsWith("/263") ||
      resourceURLs.some(isIEEEURL)
    );
  }

  function candidate(articleNumber) {
    const sourceURL = `https://ieeexplore.ieee.org/document/${articleNumber}`;
    const pdfURL =
      `https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=${articleNumber}&ref=`;
    return {
      providerID,
      articleNumber,
      sourceURL,
      attachmentTitle: "IEEE Full Text PDF",
      request: {
        method: "GET",
        url: pdfURL,
        headers: { Referer: sourceURL },
        timeout: 60000,
        successCodes: [200],
        errorCodes: { 502: PDFAD.ResultCode.SESSION_NOT_ESTABLISHED },
      },
    };
  }

  function pluginError(message, code, stage, details = {}) {
    return new PDFAD.PluginError(message, {
      code,
      stage,
      details: { providerID, ...details },
    });
  }

  PDFAD.IEEEProvider = class IEEEProvider {
    constructor() {
      this.id = providerID;
    }

    match(item) {
      if (directArticleNumbers(item).length) return true;
      return /^10\.1109\//i.test(normalizeDOI(item.getField("DOI")));
    }

    async resolve(item, session) {
      const direct = directArticleNumbers(item);
      if (direct.length > 1) {
        throw pluginError(
          "Conflicting IEEE article numbers",
          PDFAD.ResultCode.IDENTIFIER_RESOLUTION_FAILED,
          "identifier",
        );
      }
      if (direct.length === 1) return candidate(direct[0]);

      const doi = normalizeDOI(item.getField("DOI"));
      if (!/^10\.1109\//i.test(doi)) {
        throw pluginError(
          "Missing IEEE identifier",
          PDFAD.ResultCode.MISSING_IDENTIFIER,
          "identifier",
        );
      }

      try {
        const response = await session.request("GET", `https://doi.org/${doi}`, {
          followRedirects: false,
        });
        if (response.status === 302) {
          const articleNumber = parseIEEEArticleURL(responseHeader(response, "Location"));
          if (articleNumber) return candidate(articleNumber);
        }
      } catch (error) {
        if (error && error.code === PDFAD.ResultCode.CANCELLED) throw error;
        // The exact Crossref lookup below is the single bounded fallback.
      }

      return this.resolveWithCrossref(doi, session);
    }

    async resolveWithCrossref(doi, session) {
      let response;
      try {
        response = await session.request(
          "GET",
          `https://api.crossref.org/works/${encodeURIComponent(doi)}`,
          { responseType: "json" },
        );
      } catch (cause) {
        if (cause && cause.code === PDFAD.ResultCode.CANCELLED) throw cause;
        throw new PDFAD.PluginError("Crossref lookup failed", {
          code: PDFAD.ResultCode.IDENTIFIER_RESOLUTION_FAILED,
          stage: "identifier",
          cause,
          details: { providerID },
        });
      }

      try {
        if (response.status !== 200) throw new Error("Unexpected Crossref status");
        const payload = parseCrossrefBody(response);
        const message = payload && payload.message;
        if (!message || normalizeDOI(message.DOI).toLowerCase() !== doi.toLowerCase()) {
          throw new Error("Crossref DOI mismatch");
        }

        const resourceURLs = crossrefResourceURLs(message);
        if (!hasIEEEOwnership(message, resourceURLs)) {
          throw new Error("Crossref record is not confirmed as IEEE");
        }

        const articleNumbers = [
          ...new Set(
            resourceURLs
              .map((url) => parseIEEEArticleURL(url, { requireHTTPS: false }))
              .filter(Boolean),
          ),
        ];
        if (articleNumbers.length !== 1) {
          throw new Error("Crossref record lacks one unique IEEE article number");
        }
        return candidate(articleNumbers[0]);
      } catch (cause) {
        throw new PDFAD.PluginError("IEEE identifier resolution failed", {
          code: PDFAD.ResultCode.IDENTIFIER_RESOLUTION_FAILED,
          stage: "identifier",
          cause,
          details: {
            providerID,
            status: response && response.status,
          },
        });
      }
    }

    describeFailure(error) {
      if (error && error.code === PDFAD.ResultCode.MISSING_IDENTIFIER) {
        return "pdf-attachment-downloader-missing-identifier";
      }
      if (error && error.code === PDFAD.ResultCode.IDENTIFIER_RESOLUTION_FAILED) {
        return "pdf-attachment-downloader-identifier-resolution-failed";
      }
      return null;
    }
  };
})();
