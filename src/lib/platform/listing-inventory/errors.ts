export class ListingInventoryActionError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "ListingInventoryActionError";
    this.status = status;
    this.code = code;
  }
}

export class DataConnectionActionError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "DataConnectionActionError";
    this.status = status;
    this.code = code;
  }
}
