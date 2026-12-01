/**
 * The one place an ID number goes in and out of the database. Today the number is stored as typed
 * (masked on screen). To encrypt it at rest, change these two functions (and add the key to the environment):
 * no screen, action or report reads the column any other way.
 */
export function encodeIdNumber(plain: string): string {
  return plain;
}

export function decodeIdNumber(stored: string): string {
  return stored;
}
