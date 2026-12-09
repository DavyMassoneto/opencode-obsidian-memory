import { ulid } from "ulid";

export class Clock {
  day(): string {
    return new Date().toISOString().slice(0, 10);
  }

  id(): string {
    return ulid();
  }

  instant(): string {
    return new Date().toISOString();
  }
}
