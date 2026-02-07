import express from 'express';
import { WebSocketServer } from 'ws';
import * as http from 'http';
import * as path from 'path';
import handlers from './workers/server-handlers';
import { setCustomSend } from './workers/server-ipc';
import log from 'electron-log';

// Configure logging for web environment
log.transports.console.level = 'info';

const app = express();
const port = process.env.PORT || 8080;

// Serve static files from the React app
// Assuming the build structure puts the frontend in a 'public' folder relative to the server root
// or relative to the compiled file.
// If compiled file is in dist/server/web-server.js, and public is in dist/public or just public/
const publicPath = path.resolve(__dirname, '../../public');
app.use(express.static(publicPath));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Override send function to broadcast to all WebSocket clients
setCustomSend((name, args, option) => {
  const message = JSON.stringify({ type: 'push', name, args, option });
  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // OPEN
      client.send(message);
    }
  });
});

wss.on('connection', (ws) => {
  console.log('Client connected');

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      const { id, name, args } = data;

      if (handlers[name]) {
        handlers[name](args).then(
          (result: any) => {
            ws.send(JSON.stringify({ type: 'reply', id, result }));
          },
          (error: Error) => {
            console.error(error);
            ws.send(JSON.stringify({ type: 'error', id, message: error.message }));
          }
        );
      } else {
        console.warn('Unknown method: ' + name);
        ws.send(JSON.stringify({ type: 'reply', id, result: null }));
      }
    } catch (e) {
      console.error('Error parsing message', e);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

// Fallback for SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(publicPath, 'index.html'));
});

server.listen(port, () => {
  console.log(`Server started on port ${port}`);
  console.log(`Serving static files from ${publicPath}`);
});
