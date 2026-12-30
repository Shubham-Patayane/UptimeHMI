import { sourceEndpoints, tagEndpoint, type Source } from "@uptimehmi/model/opc.ts";

/** The settings with these PLCs, the first one first. Names of PLCs that are gone go with them. */
function withPlcs(source: Source, urls: string[], names = source.names ?? {}): Source {
  const [endpoint, ...endpoints] = urls;
  const kept = Object.entries(names).filter(([url]) => urls.includes(url));
  return { ...source, endpoint, endpoints, names: Object.fromEntries(kept) };
}

export const tagCount = (source: Source, url: string) =>
  source.tags.filter((tag) => tagEndpoint(tag, source.endpoint) === url).length;

export const namePlc = (source: Source, url: string, name: string): Source => ({
  ...source,
  names: { ...source.names, [url]: name },
});

/** `instead` takes the place of the PLCs so far: nothing was read from them yet. */
export function addPlc(source: Source, url: string, name: string, instead = false): Source {
  const urls = instead ? [url] : [...sourceEndpoints(source), url];
  return withPlcs(source, urls, { ...source.names, [url]: name });
}

/** Without a PLC that has no tags. The next one becomes the first. */
export const removePlc = (source: Source, url: string): Source =>
  withPlcs(
    source,
    sourceEndpoints(source).filter((item) => item !== url),
  );

/** The same PLC at another address. Its tags and its name go with it. */
export function movePlc(source: Source, from: string, to: string): Source {
  const names = Object.entries(source.names ?? {});
  const moved = withPlcs(
    source,
    sourceEndpoints(source).map((url) => (url === from ? to : url)),
    Object.fromEntries(names.map(([url, name]) => [url === from ? to : url, name])),
  );
  return {
    ...moved,
    tags: source.tags.map((tag) => (tag.endpoint === from ? { ...tag, endpoint: to } : tag)),
  };
}
