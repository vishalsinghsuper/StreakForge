/**
 * StreakForge — Local Device Storage Configuration
 *
 * All data is persisted locally on the user's device via IndexedDB
 * (with automatic localStorage fallback). No remote database or
 * backend server is used.
 */
export const API_BASE = "";

/**
 * Resolves a stored media URL (Data URL, Blob URL, or relative asset path)
 * safely for rendering in <img> tags and downloads.
 */
export function resolveMediaUrl(url) {
  if (!url) return "";
  if (
    url.startsWith("data:") ||
    url.startsWith("blob:") ||
    url.startsWith("http://") ||
    url.startsWith("https://")
  ) {
    return url;
  }
  return `${API_BASE}${url}`;
}
