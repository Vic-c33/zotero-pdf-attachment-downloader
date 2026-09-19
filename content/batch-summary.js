PDFAD.BatchSummary = class BatchSummary {
  constructor(results) {
    this.results = [...results];
    this.total = this.results.length;
    this.success = this.results.filter((result) => result.status === "success").length;
    this.skipped = this.results.filter((result) => result.status === "skipped").length;
    this.failed = this.results.filter((result) => result.status === "failed").length;
  }

  static from(results) {
    return new PDFAD.BatchSummary(results);
  }
};
