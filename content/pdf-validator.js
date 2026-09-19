(() => {
  function fail(code, message, download) {
    throw new PDFAD.PluginError(message, {
      code,
      stage: "validation",
      details: {
        status: download && download.status,
        host: download && download.finalURL
          ? new URL(download.finalURL).hostname
          : undefined,
      },
    });
  }

  function isRepeatedTagFailure(download) {
    if (download.status !== 502) return false;
    try {
      const tags = new URL(download.finalURL).searchParams.getAll("tag");
      return tags.filter((value) => value === "1").length >= 2;
    } catch (_error) {
      return false;
    }
  }

  function combinedPrefix(download) {
    return `${download.responseMagic || ""}\n${download.fileMagic || ""}`.slice(0, 1024);
  }

  PDFAD.PDFValidator = class PDFValidator {
    validate(download) {
      const prefix = combinedPrefix(download);
      const lowerPrefix = prefix.toLowerCase();
      const mime = String(download.contentType || "").split(";", 1)[0].trim().toLowerCase();

      if (isRepeatedTagFailure(download)) {
        fail(PDFAD.ResultCode.SESSION_NOT_ESTABLISHED, "IEEE session was not established", download);
      }
      if (download.status !== 200) {
        fail(PDFAD.ResultCode.HTTP_ERROR, "Unexpected HTTP status", download);
      }
      if (/login|sign[ -]?in|captcha|access denied|institutional access/.test(lowerPrefix)) {
        fail(PDFAD.ResultCode.NETWORK_REQUIRED, "Institution network access is required", download);
      }
      if (mime === "text/html" || /^\s*<(?:!doctype\s+html|html|script)\b/i.test(prefix)) {
        fail(PDFAD.ResultCode.HTML_RESPONSE, "Server returned HTML instead of PDF", download);
      }
      if (
        typeof download.responseMagic !== "string" ||
        typeof download.fileMagic !== "string" ||
        !download.responseMagic.startsWith("%PDF-") ||
        !download.fileMagic.startsWith("%PDF-") ||
        !Number.isFinite(download.responseBytes) ||
        !Number.isFinite(download.fileBytes) ||
        download.responseBytes !== download.fileBytes ||
        download.fileBytes < 10000
      ) {
        fail(PDFAD.ResultCode.INVALID_PDF, "Downloaded file is not a valid PDF", download);
      }
      return true;
    }
  };
})();
