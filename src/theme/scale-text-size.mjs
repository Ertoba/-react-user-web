/** Scale explicit text lengths without changing the root rem or any layout units. */
export function scaleTextSize(value) {
  if (typeof value === "number") value = `${value}px`;
  if (typeof value !== "string") return value;
  const parts = value.trim().match(
    /^((?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|pt|vw|vh|vmin|vmax|svw|svh|lvw|lvh|dvw|dvh))(\s*!important)?$/i,
  );
  // Relative sizes (em, %, smaller/larger) already inherit scaled text.
  if (!parts) return value;
  return `calc(${parts[1]} * var(--mili-text-scale, 0.88))${parts[2] ?? ""}`;
}

export function scaleTextSizeInEmotion(element) {
  if (element.type !== "decl" || element.props !== "font-size") return;

  const scaled = scaleTextSize(element.children);
  if (scaled !== element.children) {
    element.children = scaled;
    element.value = `font-size:${scaled};`;
  }
}
