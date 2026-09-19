PDFAD.TempFileManager = class TempFileManager {
  constructor({ io, pathUtils, random = () => `${Date.now()}-${Math.random()}` }) {
    this.io = io;
    this.pathUtils = pathUtils;
    this.directory = pathUtils.join(
      pathUtils.tempDir,
      `pdf-attachment-downloader-${random()}`,
    );
    this.paths = new Set();
    this.nextFile = 0;
    this.disposed = false;
    this.ready = io.makeDirectory(this.directory, { ignoreExisting: true });
  }

  async createPDFPath() {
    if (this.disposed) throw new Error("TempFileManager is disposed");
    await this.ready;
    const path = this.pathUtils.join(this.directory, `${++this.nextFile}.pdf`);
    this.paths.add(path);
    return path;
  }

  async remove(path) {
    if (!this.paths.has(path)) return;
    this.paths.delete(path);
    await this.io.remove(path, { ignoreAbsent: true });
  }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    await this.ready;
    this.paths.clear();
    await this.io.remove(this.directory, { recursive: true, ignoreAbsent: true });
  }
};
