export function newId() {
  return crypto.getRandomValues(new Uint32Array(2)).join("-");
}
