(() => {
  const providerID = "arxiv";

  function parseArxivID(value) {
    const input = String(value || "").trim();
    const modern = input.match(/^(\d{2})(\d{2})\.(\d{4,5})(v[1-9]\d*)?$/i);
    if (modern) {
      const stamp = Number(`${modern[1]}${modern[2]}`);
      const month = Number(modern[2]);
      const expectedDigits = stamp >= 1501 ? 5 : 4;
      if (
        month >= 1 &&
        month <= 12 &&
        stamp >= 704 &&
        modern[3].length === expectedDigits &&
        Number(modern[3]) > 0
      ) {
        return `${modern[1]}${modern[2]}.${modern[3]}${(modern[4] || "").toLowerCase()}`;
      }
      return null;
    }

    const legacy = input.match(
      /^([a-z][a-z0-9-]*(?:\.[a-z]{2})?\/)(\d{2})(\d{2})(\d{3})(v[1-9]\d*)?$/i,
    );
    if (!legacy) return null;
    const stamp = Number(`${legacy[2]}${legacy[3]}`);
    const month = Number(legacy[3]);
    const isLegacyDate = stamp >= 9107 || stamp <= 703;
    if (month < 1 || month > 12 || !isLegacyDate || Number(legacy[4]) === 0) return null;
    return `${legacy[1]}${legacy[2]}${legacy[3]}${legacy[4]}${(legacy[5] || "").toLowerCase()}`;
  }

  function parseArxivURL(value) {
    if (!value) return null;
    try {
      const url = new URL(String(value).trim());
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      if (url.hostname.toLowerCase() !== "arxiv.org") return null;
      if (url.port || url.username || url.password) return null;
      const match = url.pathname.match(/^\/(?:abs|pdf)\/(.+?)\/?$/);
      if (!match) return null;
      return parseArxivID(match[1].replace(/\.pdf$/i, ""));
    } catch (_error) {
      return null;
    }
  }

  function parseLabeledID(value) {
    const match = String(value || "").match(
      /^\s*arxiv\s*:\s*(\S+?)(?:\s+\[[^\]\r\n]+\])?\s*$/i,
    );
    return match ? parseArxivID(match[1]) : null;
  }

  function parseExtraLabeledIDs(value) {
    const identifiers = [];
    const pattern = /(?:^|\s)arxiv\s*:\s*([^\s\]]+)/gi;
    for (const match of String(value || "").matchAll(pattern)) {
      const identifier = parseArxivID(match[1]);
      if (identifier) identifiers.push(identifier);
    }
    return identifiers;
  }

  function parseArxivDOI(value) {
    const normalized = String(value || "")
      .trim()
      .replace(/^doi:\s*/i, "")
      .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
    const match = normalized.match(/^10\.48550\/arxiv\.(.+)$/i);
    return match ? parseArxivID(match[1]) : null;
  }

  function splitIdentifier(identifier) {
    const match = String(identifier || "").match(/^(.*?)(?:v([1-9]\d*))?$/i);
    return {
      base: match ? match[1] : "",
      version: match && match[2] ? match[2] : null,
    };
  }

  function extraEvidence(value) {
    const identifiers = [];
    const versions = [];
    for (const line of String(value || "").split(/\r?\n/)) {
      identifiers.push(...parseExtraLabeledIDs(line));
      const version = line.match(/^\s*version\s*:\s*([1-9]\d*)\s*$/i);
      if (version) versions.push(version[1]);
    }

    const uniqueVersions = [...new Set(versions)];
    if (!identifiers.length) {
      return { identifiers, versionConflict: false };
    }
    if (uniqueVersions.length > 1) {
      return { identifiers, versionConflict: true };
    }
    if (uniqueVersions.length === 1) {
      const requestedVersion = uniqueVersions[0];
      const normalized = [];
      for (const identifier of identifiers) {
        const { version } = splitIdentifier(identifier);
        if (version && version !== requestedVersion) {
          return { identifiers, versionConflict: true };
        }
        normalized.push(version ? identifier : `${identifier}v${requestedVersion}`);
      }
      return { identifiers: normalized, versionConflict: false };
    }
    return { identifiers, versionConflict: false };
  }

  function itemField(item, name) {
    try {
      return item.getField(name);
    } catch (_error) {
      return "";
    }
  }

  function directEvidence(item) {
    const extra = extraEvidence(itemField(item, "extra"));
    return {
      identifiers: [
        parseArxivURL(itemField(item, "url")),
        parseLabeledID(itemField(item, "archiveID")),
        parseArxivDOI(itemField(item, "DOI")),
        ...extra.identifiers,
      ].filter(Boolean),
      versionConflict: extra.versionConflict,
    };
  }

  function pluginError(message, code) {
    return new PDFAD.PluginError(message, {
      code,
      stage: "identifier",
      details: { providerID },
    });
  }

  function resolveIdentifier(item) {
    const evidence = directEvidence(item);
    if (!evidence.identifiers.length) {
      throw pluginError("Missing arXiv identifier", PDFAD.ResultCode.MISSING_IDENTIFIER);
    }

    const parsed = evidence.identifiers.map(splitIdentifier);
    const bases = [...new Set(parsed.map(({ base }) => base.toLowerCase()))];
    const versions = [...new Set(parsed.map(({ version }) => version).filter(Boolean))];
    if (evidence.versionConflict || bases.length !== 1 || versions.length > 1) {
      throw pluginError(
        "Conflicting arXiv identifiers",
        PDFAD.ResultCode.IDENTIFIER_RESOLUTION_FAILED,
      );
    }

    const base = parsed[0].base;
    return versions.length ? `${base}v${versions[0]}` : base;
  }

  function candidate(arxivID) {
    return {
      providerID,
      arxivID,
      sourceURL: `https://arxiv.org/abs/${arxivID}`,
      attachmentTitle: "arXiv Preprint PDF",
      request: {
        method: "GET",
        url: `https://arxiv.org/pdf/${arxivID}`,
        timeout: 30000,
        successCodes: [200],
      },
    };
  }

  PDFAD.ArxivProvider = class ArxivProvider {
    constructor() {
      this.id = providerID;
    }

    match(item) {
      return directEvidence(item).identifiers.length > 0;
    }

    async resolve(item) {
      return candidate(resolveIdentifier(item));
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
