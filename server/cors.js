const LOCAL_WEB_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function localDevelopmentCors(request, response, next) {
  const origin = request.get("Origin");
  if (!origin) {
    next();
    return;
  }

  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    next();
    return;
  }

  if (
    parsedOrigin.protocol !== "http:" ||
    parsedOrigin.origin !== origin ||
    !LOCAL_WEB_HOSTS.has(parsedOrigin.hostname)
  ) {
    next();
    return;
  }

  response.set("Access-Control-Allow-Origin", origin);
  response.vary("Origin");

  if (request.method === "OPTIONS") {
    response
      .vary("Access-Control-Request-Method")
      .vary("Access-Control-Request-Headers")
      .set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
      .set("Access-Control-Allow-Headers", "Content-Type, Authorization")
      .set("Access-Control-Max-Age", "600");
    response.sendStatus(204);
    return;
  }

  next();
}
