let cachedApp: any = null;

export default async function handler(req: any, res: any) {
  try {
    if (!cachedApp) {
      const mod = await import("../server");
      cachedApp = mod.default || mod;
    }
    return cachedApp(req, res);
  } catch (err: any) {
    console.error("[Vercel API Init Error]", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          success: false,
          error: `API server failed to initialize: ${err?.code ? `[${err.code}] ` : ""}${err?.message || String(err)}`,
        })
      );
    }
  }
}
