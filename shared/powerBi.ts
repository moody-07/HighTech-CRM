const POWER_BI_EMBED_HOSTS = new Set([
  "app.powerbi.com",
  "app.powerbigov.us",
  "app.powerbi.de",
  "app.powerbi.cn",
]);

const REPORT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Accept only HTTPS secure-embed URLs copied from Power BI's Website or portal
 * dialog. Public Publish to web URLs and arbitrary iframe destinations are rejected.
 */
export function normalizePowerBiEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const reportId = url.searchParams.get("reportId") ?? "";
    if (
      url.protocol !== "https:" ||
      !POWER_BI_EMBED_HOSTS.has(url.hostname.toLowerCase()) ||
      url.port !== "" ||
      url.username !== "" ||
      url.password !== "" ||
      url.pathname !== "/reportEmbed" ||
      !REPORT_ID_PATTERN.test(reportId)
    ) {
      return null;
    }
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
