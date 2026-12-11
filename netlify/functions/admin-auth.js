const crypto = require("node:crypto");

const COOKIE = "sg_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function getCookie(event, name) {
  const header = event.headers.cookie || event.headers.Cookie || "";
  const item = header.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}
function validSession(token, secret) {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [issued, signature] = parts;
  if (!/^\d+$/.test(issued)) return false;
  const age = Math.floor(Date.now() / 1000) - Number(issued);
  return age >= 0 && age <= SESSION_SECONDS && safeEqual(signature, sign(issued, secret));
}

exports.handler = async (event) => {
  const password = process.env.ADMIN_PASSWORD;
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!password || !secret || secret.length < 32) {
    return { statusCode: 503, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ error: "Admin login is not configured. Set ADMIN_PASSWORD and a 32+ character ADMIN_SESSION_SECRET in Netlify." }) };
  }

  if (event.httpMethod === "GET") {
    const ok = validSession(getCookie(event, COOKIE), secret);
    return { statusCode: ok ? 200 : 401, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify({ authenticated: ok }) };
  }

  if (event.httpMethod === "DELETE") {
    return { statusCode: 200, headers: { "Set-Cookie": COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0", "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify({ authenticated: false }) };
  }

  if (event.httpMethod !== "POST") return { statusCode: 405, headers: { Allow: "GET, POST, DELETE" }, body: "Method Not Allowed" };

  let submitted;
  try { submitted = JSON.parse(event.body || "{}").password; } catch { submitted = ""; }
  if (typeof submitted !== "string" || !safeEqual(submitted, password)) {
    return { statusCode: 401, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify({ error: "गलत पासवर्ड। दोबारा कोशिश करें।" }) };
  }

  const issued = String(Math.floor(Date.now() / 1000));
  const token = issued + "." + sign(issued, secret);
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Set-Cookie": COOKIE + "=" + encodeURIComponent(token) + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + SESSION_SECONDS
    },
    body: JSON.stringify({ authenticated: true })
  };
};
