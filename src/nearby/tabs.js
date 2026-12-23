const NAME = "pocket8-nearby";
const newId = () => Math.random().toString(36).slice(2, 10);

/** Same interface as the real devices in transport.js, between browser tabs. */
export function createTabs(open = () => new BroadcastChannel(NAME)) {
  function connect(handle) {
    const channel = open();
    const id = newId();
    let isOpen = true;
    channel.onmessage = ({ data }) => (!data.to || data.to === id) && handle(data);
    return {
      id,
      post: (type, more) => isOpen && channel.postMessage({ type, from: id, ...more }),
      close() {
        isOpen = false;
        channel.close();
      },
    };
  }

  return {
    async host(name, { onJoin, onLeave, onMessage }) {
      const line = connect(({ type, from, bytes }) => {
        if (type === "search") line.post("here", { to: from, name });
        if (type === "join") {
          line.post("welcome", { to: from });
          onJoin(from);
        }
        if (type === "leave") onLeave(from);
        if (type === "message") onMessage(from, bytes);
      });
      line.post("here", { name });
      const close = () => {
        line.post("gone");
        line.close();
        removeEventListener("pagehide", close);
      };
      addEventListener("pagehide", close);
      return { send: (to, bytes) => line.post("message", { to, bytes }), close };
    },

    async browse(onFound) {
      const hosts = new Map();
      const line = connect(({ type, from, name }) => {
        if (type === "here") hosts.set(from, { id: from, name });
        else if (type === "gone") hosts.delete(from);
        else return;
        onFound([...hosts.values()]);
      });
      line.post("search");
      return { close: line.close };
    },

    join(host, { onMessage, onClose }) {
      return new Promise((resolve, reject) => {
        const line = connect(({ type, from, bytes }) => {
          if (from !== host) return;
          if (type === "welcome") {
            clearTimeout(timer);
            resolve({
              send: (bytes) => line.post("message", { to: host, bytes }),
              close,
            });
          }
          if (type === "message") onMessage(bytes);
          if (type === "gone") {
            line.close();
            onClose();
          }
        });
        const close = () => {
          line.post("leave", { to: host });
          line.close();
          removeEventListener("pagehide", close);
        };
        addEventListener("pagehide", close);
        const timer = setTimeout(() => (line.close(), reject(new Error("no answer"))), 5000);
        line.post("join", { to: host });
      });
    },
  };
}
