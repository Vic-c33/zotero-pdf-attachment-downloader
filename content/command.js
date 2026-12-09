PDFAD.DownloadCommand = class DownloadCommand {
  constructor({ queueFactory, reporterFactory, nextTurn, logger = () => {} }) {
    this.queueFactory = queueFactory;
    this.reporterFactory = reporterFactory;
    this.nextTurn = nextTurn;
    this.logger = logger;
    this.runningPromise = null;
    this.activeQueue = null;
    this.activeJob = null;
    this.pendingManual = null;
    this.pendingTags = new Map();
    this.tagTurn = null;
    this.stopped = false;
  }

  get isRunning() {
    return this.activeJob !== null || this.pendingManual !== null;
  }

  runSelected(win) {
    const itemIDs = Object.freeze(
      win.ZoteroPane.getSelectedItems().map((item) => item.id),
    );
    if (this.stopped) {
      return Promise.resolve({ status: "failed", code: PDFAD.ResultCode.CANCELLED });
    }
    if (this.activeJob?.mode === "manual" || this.pendingManual) {
      return Promise.resolve({ status: "failed", code: PDFAD.ResultCode.QUEUE_RUNNING });
    }
    if (!itemIDs.length) {
      return Promise.resolve({ results: [], summary: PDFAD.BatchSummary.from([]) });
    }

    const job = { mode: "manual", itemIDs, win };
    if (!this.activeJob) return this.startJob(job);
    return new Promise((resolve, reject) => {
      this.pendingManual = { job, resolve, reject };
    });
  }

  enqueueTag(itemID, trigger) {
    if (this.stopped || this.pendingTags.has(itemID)) return;
    if (this.activeJob?.itemID === itemID && !this.activeJob.cancelled && !this.activeJob.settling) {
      this.activeJob.sawAnotherAdd = true;
      return;
    }

    this.pendingTags.set(itemID, trigger);
    this.scheduleTags();
  }

  scheduleTags() {
    if (this.stopped || this.activeJob || this.tagTurn || !this.pendingTags.size) return;

    // Zotero awaits notification callbacks. Download work starts on a later turn.
    const turn = this.nextTurn();
    this.tagTurn = turn;
    void turn.then(() => {
      if (this.tagTurn !== turn) return;
      this.tagTurn = null;
      if (this.stopped || this.activeJob || !this.pendingTags.size) return;

      const [itemID, trigger] = this.pendingTags.entries().next().value;
      this.pendingTags.delete(itemID);
      return this.startJob({ mode: "tag", itemID, itemIDs: [itemID], trigger });
    }).catch(() => {
      if (this.tagTurn === turn) this.tagTurn = null;
      this.logger({ stage: "tag-download", code: "TAG_JOB_FAILED" });
    });
  }

  startJob(job) {
    this.activeJob = job;
    const running = this.runJob(job).finally(() => {
      this.runningPromise = null;
      this.activeQueue = null;
      this.activeJob = null;
      if (this.stopped) return;
      if (this.pendingManual) {
        const { job: manualJob, resolve, reject } = this.pendingManual;
        this.pendingManual = null;
        this.startJob(manualJob).then(resolve, reject);
        return;
      }
      this.scheduleTags();
    });
    this.runningPromise = running;
    return running;
  }

  async runJob(job) {
    if (job.mode === "manual") {
      const reporter = this.reporterFactory(job.win);
      this.activeQueue = this.queueFactory({ reporter });
      const results = await this.activeQueue.run(job.itemIDs);
      const summary = PDFAD.BatchSummary.from(results);
      await reporter.finish(summary);
      return { results, summary };
    }

    const isActive = () => !this.stopped && !job.cancelled;
    const reporter = { startItem() {}, completeItem() {} };
    try {
      this.activeQueue = this.queueFactory({ reporter });
      const [result] = await this.activeQueue.run(job.itemIDs, {
        shouldProcess: (item) => isActive() && job.trigger.isRequested(item),
      });
      job.settling = true;
      this.logger({ stage: "tag-download", itemID: job.itemID, code: result.code });
      if (!isActive()) return;
      const { CANCELLED, INELIGIBLE_ITEM, READ_ONLY_LIBRARY } = PDFAD.ResultCode;
      if (job.sawAnotherAdd && [CANCELLED, INELIGIBLE_ITEM, READ_ONLY_LIBRARY].includes(result.code)) {
        this.enqueueTag(job.itemID, job.trigger);
        return;
      }
      await job.trigger.settle(job.itemID, result, isActive);
    } catch (_error) {
      this.logger({ stage: "tag-download", itemID: job.itemID, code: "TAG_JOB_FAILED" });
    }
  }

  stopTagJobs() {
    this.pendingTags.clear();
    this.tagTurn = null;
    if (this.activeJob?.mode === "tag" && !this.activeJob.cancelled) {
      this.activeJob.cancelled = true;
      this.activeQueue?.cancel();
    }
  }

  async shutdown() {
    this.stopped = true;
    if (this.pendingManual) {
      this.pendingManual.resolve({ status: "failed", code: PDFAD.ResultCode.CANCELLED });
      this.pendingManual = null;
    }

    const running = this.runningPromise;
    try {
      this.stopTagJobs();
      if (this.activeJob?.mode === "manual") this.activeQueue?.cancel();
    } finally {
      if (running) {
        try {
          await running;
        } catch (error) {
          if (error?.code !== PDFAD.ResultCode.CANCELLED) throw error;
        }
      }
    }
  }
};
