// Vercel serverless entry: every /api/* request is rewritten here (see vercel.json).
function fail(res, message) {
  res.statusCode = 500;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message }));
}

module.exports = async (req, res) => {
  if (!process.env.TURSO_URL || !process.env.TURSO_TOKEN) {
    return fail(res, 'TURSO_URL / TURSO_TOKEN env vars are not set on Vercel');
  }
  try {
    const { handleApi } = require('../server/server');
    const url = new URL(req.url, `http://${req.headers.host}`);
    const sub = url.searchParams.get('path') || '';
    await handleApi(req, res, '/api/' + sub);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) fail(res, err.message || 'Function failed to start');
  }
};
