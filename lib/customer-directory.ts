// Match only the approved customer names. A similarly named business may have a different logo.
export function brandFor(name: string) {
  switch (
    name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/\s*[-–—]\s*/g, "-")
  ) {
    case "jasper products":
      return "jasper";
    case "pepsi cola":
    case "pepsi-cola":
      return "pepsi";
    case "tat limco":
    case "tat-limco":
      return "tat";
    case "weldco-durant":
      return "weldco";
    default:
      return null;
  }
}

export function initials(name: string) {
  const words = name.split(/[\s.,&+_@/()–—-]+/).filter(Boolean);
  return (
    words.length > 1
      ? Array.from(words[0])[0] + Array.from(words[1])[0]
      : Array.from(words[0] || "CO")
          .slice(0, 2)
          .join("")
  ).toUpperCase();
}

export function directoryLayout(width: number, fontScale: number) {
  const scale = Math.max(1, fontScale);
  const sidebar = width >= 1000 && scale <= 1.35;
  const railWidth = sidebar ? Math.min(320, Math.round(width * 0.23)) : 0;
  const padding = width < 600 ? 16 : width < 1200 ? 26 : 42;
  const available = Math.min(1320, width - railWidth) - padding * 2;
  const gap = width < 600 ? 12 : 22;
  const columns = available >= 840 * scale ? 3 : available >= 316 * scale ? 2 : 1;
  const cardWidth = (available - gap * (columns - 1)) / columns;
  return {
    sidebar,
    railWidth,
    padding,
    gap,
    columns,
    compact: cardWidth < 245,
    stacked: available < 575 * scale,
    logoHeight: Math.max(104, Math.min(212, Math.round(cardWidth * 0.55))),
  };
}
