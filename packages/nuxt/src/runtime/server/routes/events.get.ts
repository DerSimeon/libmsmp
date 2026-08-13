import { createEventStream, defineEventHandler } from "h3";
import { getMsmpClient } from "../utils/client.js";

/**
 * Server-Sent Events stream mirroring the reactive store to the browser. Emits
 * an initial snapshot, then the full state on every change. EventSource on the
 * client reconnects automatically.
 */
export default defineEventHandler((event) => {
  const client = getMsmpClient();
  const stream = createEventStream(event);

  void stream.push(
    JSON.stringify({ type: "snapshot", state: client.store.state }),
  );

  const off = client.store.subscribe((state) => {
    void stream.push(JSON.stringify({ type: "state", state }));
  });

  stream.onClosed(() => off());
  return stream.send();
});
