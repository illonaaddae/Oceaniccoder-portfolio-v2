// The daily GitHub Actions jobs call the site with CRON_SECRET in the
// x-cron-key header (.github/workflows/maintenance-offers.yml).

const crypto = require("crypto");

// Hashing both sides first gives equal-length buffers, so the comparison
// takes the same time whatever the caller sent.
function sameSecret(given, expected) {
  const digest = (v) => crypto.createHash("sha256").update(String(v)).digest();
  return crypto.timingSafeEqual(digest(given), digest(expected));
}

function header(req, name) {
  const headers = req.headers || {};
  if (typeof headers.get === "function") return headers.get(name) || "";
  return headers[name] || headers[name.toLowerCase()] || "";
}

/** null when the call may go ahead, else [status, message] to answer with. */
function cronRefusal(req, secret) {
  if (req.method && req.method.toUpperCase() !== "POST") return [405, "Use POST."];
  if (!secret) return [503, "CRON_SECRET is not configured."];
  const given = header(req, "x-cron-key");
  if (!given || !sameSecret(given, secret)) return [401, "Unauthorized."];
  return null;
}

module.exports = { cronRefusal };
