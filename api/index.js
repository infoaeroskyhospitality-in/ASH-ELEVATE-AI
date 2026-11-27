let app = null;
let bootError = null;

try {
  app = require('../server');
} catch (err) {
  bootError = err;
  console.error('[AeroSky Vercel Boot Error]', err);
}

module.exports = (req, res) => {
  if (bootError || !app) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(
      JSON.stringify({
        error: 'Server initialization failed.',
        detail: bootError ? bootError.message : 'Express app missing'
      })
    );
  }
  return app(req, res);
};
