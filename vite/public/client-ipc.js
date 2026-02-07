if (window.ipc) {
  window.getServerSocket = window.ipc.getServerSocket;
  window.ipcConnect = window.ipc.ipcConnect;
  window.uuid = window.ipc.uuid;
} else {
  // Web Polyfill for Cloud Run deployment
  console.log("Running in Web Mode (No Electron IPC detected)");

  window.getServerSocket = async () => 'ws';

  // UUID Polyfill
  window.uuid = {
    v4: () => {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    }
  };

  window.ipcConnect = (id, func) => {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${location.host}`;

    console.log(`Connecting to WebSocket at ${wsUrl}`);
    const ws = new WebSocket(wsUrl);

    const client = {
      on: (event, cb) => {
        if (event === 'message') {
          ws.addEventListener('message', (e) => cb(e.data));
        } else if (event === 'connect') {
          if (ws.readyState === WebSocket.OPEN) {
            cb();
          } else {
            ws.addEventListener('open', () => cb());
          }
        } else if (event === 'disconnect') {
           ws.addEventListener('close', () => cb());
        }
      },
      emit: (event, data) => {
        if (event === 'message') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(data);
          } else {
            console.warn("WebSocket not ready, message dropped", data);
          }
        }
      }
    };

    func(client);
  };
}

// Init
async function init() {
  const socketName = await window.getServerSocket();
  connectSocket(socketName, () => {
    console.log("Connected!");
  });
}

init();

// State
const replyHandlers = new Map();
const listeners = new Map();
let messageQueue = [];
let socketClient = null;

// Functions
function connectSocket(name, onOpen) {
  window.ipcConnect(name, function (client) {
    client.on("message", (data) => {
      const msg = JSON.parse(data);

      if (window.IS_DEV) {
        console.log("Received from server", msg);
      }

      if (msg.type === "error") {
        // Up to you whether or not to care about the error
        const { id, message } = msg;

        const handler = replyHandlers.get(id);
        if (handler) {
          replyHandlers.delete(id);
          handler.reject(new Error(message || "Unknown error"));
        }
      } else if (msg.type === "reply") {
        const { id, result } = msg;

        const handler = replyHandlers.get(id);
        if (handler) {
          replyHandlers.delete(id);
          handler.resolve(result);
        }
      } else if (msg.type === "push") {
        const { name, args, option } = msg;

        const listens = listeners.get(name);
        if (listens) {
          listens.forEach((listener) => {
            listener(args, msg, option);
          });
        }
      } else {
        throw new Error("Unknown message type: " + JSON.stringify(msg));
      }
    });

    client.on("connect", () => {
      socketClient = client;

      // Send any messages that were queued while closed
      if (messageQueue.length > 0) {
        messageQueue.forEach((msg) => client.emit("message", msg));
        messageQueue = [];
      }

      onOpen();
    });

    client.on("disconnect", () => {
      socketClient = null;
    });
  });
}

function send(name, args) {
  return new Promise((resolve, reject) => {
    let id = window.uuid.v4();
    replyHandlers.set(id, { resolve, reject });
    if (socketClient) {
      socketClient.emit("message", JSON.stringify({ id, name, args }));
    } else {
      messageQueue.push(JSON.stringify({ id, name, args }));
    }
  });
}

function listen(name, cb) {
  if (!listeners.get(name)) {
    listeners.set(name, []);
  }
  listeners.get(name).push(cb);

  return () => {
    let arr = listeners.get(name);
    listeners.set(
      name,
      arr.filter((cb_) => cb_ !== cb)
    );
  };
}

function unlisten(name) {
  listeners.set(name, []);
}
