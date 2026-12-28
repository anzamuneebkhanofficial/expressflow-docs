declare module "yazl" {
  class ZipFile {
    outputStream: NodeJS.ReadableStream;
    addFile(filePath: string, metadataPath: string, options?: { mtime?: Date }): void;
    end(): void;
  }
  export default { ZipFile };
}
