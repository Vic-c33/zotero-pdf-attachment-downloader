import test from "node:test";
import assert from "node:assert/strict";

import { loadScripts } from "../helpers/load-scripts.mjs";

function createValidator() {
  const PDFAD = loadScripts(["content/errors.js", "content/pdf-validator.js"]);
  return { validator: new PDFAD.PDFValidator(), ...PDFAD };
}

function download(overrides = {}) {
  return {
    path: "C:/Temp/paper.pdf",
    status: 200,
    contentType: "application/pdf",
    responseBytes: 12000,
    fileBytes: 12000,
    responseMagic: "%PDF-1.7\n",
    fileMagic: "%PDF-1.7\n",
    finalURL: "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tag=1",
    sourceURL: "https://ieeexplore.ieee.org/document/10849561",
    ...overrides,
  };
}

test("valid PDFs pass with PDF or generic MIME types", () => {
  const { validator } = createValidator();

  assert.equal(validator.validate(download()), true);
  assert.equal(validator.validate(download({ contentType: "application/octet-stream" })), true);
});

test("non-200 and repeated-tag 502 responses use stable errors", () => {
  const { validator, ResultCode } = createValidator();

  assert.throws(
    () => validator.validate(download({ status: 404 })),
    (error) => error.code === ResultCode.HTTP_ERROR,
  );
  assert.throws(
    () =>
      validator.validate(
        download({
          status: 502,
          contentType: "text/html",
          responseMagic: "<script>temporary failure</script>",
          fileMagic: "<script>temporary failure</script>",
          finalURL: "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tag=1&tag=1",
        }),
      ),
    (error) => error.code === ResultCode.SESSION_NOT_ESTABLISHED,
  );
});

test("HTML and script responses are rejected", () => {
  const { validator, ResultCode } = createValidator();
  const cases = [
    download({ contentType: "text/html" }),
    download({ contentType: "application/octet-stream", responseMagic: "<html>error" }),
    download({ contentType: "application/octet-stream", responseMagic: "<script>error" }),
  ];

  for (const value of cases) {
    assert.throws(
      () => validator.validate(value),
      (error) => error.code === ResultCode.HTML_RESPONSE,
    );
  }
});

test("login and captcha markers map to network required", () => {
  const { validator, ResultCode } = createValidator();
  for (const prefix of ["<html>Please login</html>", "<script>captcha challenge</script>"]) {
    assert.throws(
      () =>
        validator.validate(
          download({
            contentType: "text/html",
            responseMagic: prefix,
            fileMagic: prefix,
          }),
        ),
      (error) => error.code === ResultCode.NETWORK_REQUIRED,
    );
  }
});

test("structural PDF failures map to invalid PDF", () => {
  const { validator, ResultCode } = createValidator();
  const cases = [
    download({ responseMagic: "NOTPDF" }),
    download({ fileMagic: "NOTPDF" }),
    download({ responseBytes: 9999, fileBytes: 9999 }),
    download({ responseBytes: 12000, fileBytes: 11999 }),
    download({ fileBytes: null, fileMagic: null }),
  ];

  for (const value of cases) {
    assert.throws(
      () => validator.validate(value),
      (error) => error.code === ResultCode.INVALID_PDF,
    );
  }
});
