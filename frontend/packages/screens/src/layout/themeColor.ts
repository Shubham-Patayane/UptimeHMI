// The picker needs a concrete color even while the widget follows the theme.
export function themeColor(token: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  // The build shortens #ffffff to #fff, which the picker does not accept.
  if (/^#[0-9a-fA-F]{3}$/.test(value)) return value.replace(/[^#]/g, "$&$&");
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#808080";
}
