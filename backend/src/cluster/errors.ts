export class ClusterError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ClusterError";
    this.status = status;
    this.code = code;
  }
}
