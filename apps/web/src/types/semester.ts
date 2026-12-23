export interface Semester {
  id: string;
  name: string;
  /** As stored; decides which semester is the newest. */
  createdAt?: unknown;
}
