import { RewindHistory } from "./rewindHistory";

/* Runs the history away from the game, see Rewind.js. */
let history = null;

onmessage = ({ data }) => {
  if (data.type === "start") history = new RewindHistory(data.limit);
  if (data.type === "add") {
    const buffer = history.add(data.moment);
    postMessage({ type: "added", buffer }, buffer ? [buffer] : []);
  }
  if (data.type === "back") {
    const moment = history.goBack(data.count, data.buffer);
    postMessage({ type: "moment", moment }, [moment.buffer]);
  }
};
