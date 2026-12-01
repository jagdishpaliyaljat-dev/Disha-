import DOMPurify from "dompurify";

/**
 * Utility for client-side SVG validation and security sanitization.
 */
export function sanitizeSvgContent(svgText: string): string {
  if (!svgText) return "";

  if (typeof window !== "undefined" && typeof DOMPurify?.sanitize === "function") {
    return DOMPurify.sanitize(svgText.trim(), {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ["script", "foreignobject", "iframe", "object", "embed"],
    });
  }

  let clean = svgText.trim();
  clean = clean.replace(/<script[\s\S]*?<\/script>/gi, "");
  clean = clean.replace(/<foreignobject[\s\S]*?<\/foreignobject>/gi, "");
  clean = clean.replace(/\son\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, "");
  clean = clean.replace(/href\s*=\s*["']?\s*javascript:[^"'>\s]+/gi, 'href="#"');
  clean = clean.replace(/xlink:href\s*=\s*["']?\s*javascript:[^"'>\s]+/gi, 'xlink:href="#"');
  return clean;
}

export function isValidPngOrSvg(file: File): { valid: boolean; error?: string; type?: "png" | "svg" } {
  const MAX_SIZE = 5 * 1024 * 1024; // 5MB limit
  if (file.size > MAX_SIZE) {
    return { valid: false, error: "File size exceeds limit (Max 5MB)." };
  }

  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  if (name.endsWith(".svg") || type.includes("svg")) {
    return { valid: true, type: "svg" };
  }

  if (name.endsWith(".png") || type.includes("png")) {
    return { valid: true, type: "png" };
  }

  return { valid: false, error: "Unsupported format. Only PNG and SVG files are allowed." };
}
