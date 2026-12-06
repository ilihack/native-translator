/**
 * Production entry point using the same security, body limits and compression as development.
 * @inputs Environment PORT and built frontend assets in dist/
 * @exports None (starts the production HTTP server)
 */
import { createServer } from 'node:http';
import { app, log } from './app';
import { serveStatic } from './static';

serveStatic(app);
const port = parseInt(process.env.PORT || '5000', 10);
createServer(app).listen(
  { port, host: '0.0.0.0', reusePort: true },
  () => log(`serving on port ${port}`),
);
