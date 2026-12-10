PDFAD.DownloadCommand = class DownloadCommand {
  constructor({ queueFactory, reporterFactory, tagReporterFactory, nextTurn, logger = () => {} }) {
    this.queueFactory = queueFactory;
    this.reporterFactory = reporterFactory;
    this.tagReporterFactory = tagReporterFactory;
    this.nextTurn = nextTurn;
    this.logger = logger;
    this.runningPromise = null;
    this.activeQueue = null;
    this.activeJob = null;
    this.pendingManual = null;
    this.pendingTags = new Map();
    this.tagTurn = null;
    this.tagProgress = null;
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

    this.pendingTags.set(itemID, { trigger, retried: false });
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

      const [itemID, request] = this.pendingTags.entries().next().value;
      this.pendingTags.delete(itemID);
      return this.startJob({ mode: "tag", itemID, itemIDs: [itemID], ...request });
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
    const reporter = {
      startItem: (item) => this.startTagItem(item),
      completeItem() {},
    };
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
      if (result.retryable && !job.retried) {
        this.pendingTags.set(job.itemID, { trigger: job.trigger, retried: true });
        await this.finishTagItem(job.itemID, result, { willRetry: true });
        return;
      }
      await job.trigger.settle(job.itemID, result, isActive);
      if (isActive()) await this.finishTagItem(job.itemID, result);
    } catch (_error) {
      this.logger({ stage: "tag-download", itemID: job.itemID, code: "TAG_JOB_FAILED" });
    } finally {
      if (!this.pendingTags.size) await this.closeTagProgress();
    }
  }

  startTagItem(item) {
    try {
      if (!this.tagProgress) {
        const reporter = this.tagReporterFactory?.();
        if (!reporter) return;
        this.tagProgress = { reporter, pendingItems: new Set(), results: [] };
      }
      const { pendingItems, reporter } = this.tagProgress;
      const reuse = pendingItems.has(item.id);
      pendingItems.add(item.id);
      reporter.startItem(item, { reuse });
    } catch (_error) {
      this.logger({ stage: "tag-progress", code: "TAG_PROGRESS_FAILED" });
    }
  }

  async finishTagItem(itemID, result, { willRetry = false } = {}) {
    const progress = this.tagProgress;
    if (!progress?.pendingItems.has(itemID)) return;
    const item = { id: itemID };
    try {
      if (willRetry) {
        await progress.reporter.retryItem(item);
      } else {
        progress.pendingItems.delete(itemID);
        progress.results.push(result);
        await progress.reporter.completeItem(item, result);
      }
    } catch (_error) {
      this.logger({ stage: "tag-progress", code: "TAG_PROGRESS_FAILED" });
    }
  }

  async closeTagProgress({ cancelled = false } = {}) {
    const progress = this.tagProgress;
    if (!progress) return;
    this.tagProgress = null;
    try {
      if (cancelled) {
        progress.reporter.close();
      } else {
        await progress.reporter.finish(PDFAD.BatchSummary.from(progress.results));
      }
    } catch (_error) {
      this.logger({ stage: "tag-progress", code: "TAG_PROGRESS_FAILED" });
    }
  }

  stopTagJobs() {
    this.pendingTags.clear();
    this.tagTurn = null;
    void this.closeTagProgress({ cancelled: true });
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
