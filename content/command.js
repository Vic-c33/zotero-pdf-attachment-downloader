PDFAD.DownloadCommand = class DownloadCommand {
  constructor({ queueFactory, reporterFactory }) {
    this.queueFactory = queueFactory;
    this.reporterFactory = reporterFactory;
    this.runningPromise = null;
    this.activeQueue = null;
  }

  get isRunning() {
    return this.runningPromise !== null;
  }

  runSelected(win) {
    const itemIDs = Object.freeze(
      win.ZoteroPane.getSelectedItems().map((item) => item.id),
    );
    if (this.runningPromise) {
      return Promise.resolve({
        status: "failed",
        code: PDFAD.ResultCode.QUEUE_RUNNING,
      });
    }
    if (!itemIDs.length) {
      const summary = PDFAD.BatchSummary.from([]);
      return Promise.resolve({ results: [], summary });
    }

    const reporter = this.reporterFactory(win);
    const queue = this.queueFactory({ reporter });
    this.activeQueue = queue;

    let queueRun;
    try {
      queueRun = queue.run(itemIDs);
    } catch (error) {
      queueRun = Promise.reject(error);
    }
    const task = Promise.resolve(queueRun).then(async (results) => {
      const summary = PDFAD.BatchSummary.from(results);
      await reporter.finish(summary);
      return { results, summary };
    });
    const tracked = task.finally(() => {
      if (this.runningPromise === tracked) {
        this.runningPromise = null;
        this.activeQueue = null;
      }
    });
    this.runningPromise = tracked;
    return tracked;
  }

  async shutdown() {
    if (!this.runningPromise) return;
    this.activeQueue.cancel();
    try {
      await this.runningPromise;
    } catch (error) {
      if (!error || error.code !== PDFAD.ResultCode.CANCELLED) throw error;
    }
  }
};
