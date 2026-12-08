// Vercel serverless entry point.
// The Express app is exported as the request handler; server.js only calls app.listen() when it is
// executed directly, so requiring it here is safe inside a serverless function.
module.exports = require('../server').app;