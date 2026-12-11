export function sendError(res, error, status = 500) {
  console.error(error);
  // Debugging aid: set DEBUG_ERRORS=true in Vercel to show the real message.
  // Leave it unset (or false) for the final demo so database details stay private.
  const showDetails = process.env.DEBUG_ERRORS === "true";
  return res.status(status).json({
    error: status === 500 && !showDetails
      ? "The request could not be completed."
      : (error.sqlMessage || error.message),
  });
}

export function requireMethod(req, res, method) {
  if (req.method === method) return true;
  res.setHeader("Allow", method);
  res.status(405).json({ error: `${method} only` });
  return false;
}

export function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body);
  return {};
}

export function parseId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}
