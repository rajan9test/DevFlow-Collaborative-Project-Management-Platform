import { createHmac, timingSafeEqual } from "node:crypto";

function unauthorized(message = "Authentication required") {
  const error = new Error(message);
  error.statusCode = 401;
  return error;
}

export function authenticate(req, _res, next) {
  try {
    const authorization = req.get("authorization") || "";
    const match = authorization.match(
      /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/,
    );
    if (!match) throw unauthorized();

    const [encodedHeader, encodedPayload, signature] = match[1].split(".");
    const header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8"),
    );
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    );
    if (
      !header ||
      typeof header !== "object" ||
      !payload ||
      typeof payload !== "object" ||
      header.alg !== "HS256" ||
      typeof payload.sub !== "string" ||
      payload.sub.trim().length === 0
    ) {
      throw unauthorized("Invalid access token");
    }

    if (!process.env.JWT_SECRET) {
      const error = new Error("JWT_SECRET is not configured");
      error.statusCode = 500;
      throw error;
    }

    const expected = createHmac("sha256", process.env.JWT_SECRET)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw unauthorized("Invalid access token");

    const now = Math.floor(Date.now() / 1000);
    if (
      (payload.exp !== undefined &&
        (!Number.isFinite(payload.exp) || payload.exp <= now)) ||
      (payload.nbf !== undefined &&
        (!Number.isFinite(payload.nbf) || payload.nbf > now))
    ) {
      throw unauthorized("Expired or inactive access token");
    }
    req.user = { id: payload.sub };
    next();
  } catch (error) {
    next(error.statusCode ? error : unauthorized("Invalid access token"));
  }
}
