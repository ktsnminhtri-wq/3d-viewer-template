import { verifyToken } from "@clerk/backend";

const unauthorized = () => Object.assign(new Error("Sign in is required."), { status: 401 });

// Only provider-verified session identity enters the ownership layer.
export async function requireUser(request, env) {
  const token = request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw unauthorized();
  const authorizedParties = String(env.CLERK_AUTHORIZED_PARTIES || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!env.CLERK_JWT_KEY || !env.CLERK_ISSUER || !authorizedParties.length) {
    throw Object.assign(new Error("Authentication is not configured."), { status: 503 });
  }
  let claims;
  try {
    claims = await verifyToken(token, {
      jwtKey: env.CLERK_JWT_KEY.replaceAll("\\n", "\n"),
      authorizedParties,
      clockSkewInMs: 5000,
    });
    if (claims.iss !== env.CLERK_ISSUER || !authorizedParties.includes(claims.azp)
      || (request.headers.get("Origin") && request.headers.get("Origin") !== claims.azp)
      || typeof claims.sub !== "string" || !claims.sub.startsWith("user_")
      || typeof claims.sid !== "string" || !claims.sid.startsWith("sess_")
      || claims.sts === "pending" || !Number.isFinite(claims.exp)) throw unauthorized();
  } catch { throw unauthorized(); }
  // Namespace identity by issuer, so test/production providers cannot collide.
  const id = `${claims.iss}|${claims.sub}`;
  await env.DB.prepare("INSERT INTO users (id, provider, provider_subject, created_at) VALUES (?, 'clerk', ?, ?) ON CONFLICT(id) DO NOTHING")
    .bind(id, claims.sub, new Date().toISOString()).run();
  return { id, providerSubject: claims.sub };
}
