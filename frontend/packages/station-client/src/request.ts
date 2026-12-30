/** The answer to a request, or the server's own words about why it refused. */
export async function answerOf<T>(response: Response, refused: string): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data === "string" ? data : refused);
  return data;
}

/** Asks the projects server: a GET without a body, otherwise a POST. */
export async function askServer<T>(
  path: string,
  body?: unknown,
  { timeout = 10000, refused = "The server refused the request" } = {},
): Promise<T> {
  const response = await fetch(path, {
    signal: AbortSignal.timeout(timeout),
    ...(body !== undefined && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  return answerOf(response, refused);
}
