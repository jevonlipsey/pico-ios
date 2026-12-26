import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createListImport, findLinks, isNetworkError } from "../../src/services/linkList";

// what parseLink answers once it knows web pages
function parseLink(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol === "pocket8:") return { bbsId: url.searchParams.get("id") };
  if (url.protocol !== "https:") return null;
  const pid = url.searchParams.get("pid");
  if (/lexaloffle\.com$/.test(url.hostname) && /[a-z_].*-\d+$/i.test(pid)) return { bbsId: pid };
  return { web: link };
}
const find = (text) => findLinks(text, parseLink);
const BBS = "https://www.lexaloffle.com/bbs/";

describe("findLinks", () => {
  it("takes the name and the author next to a link", () => {
    expect(find("Age of Empires - PC\n\nPeak of Empires by taxicomics https://taxicomics.itch.io/age-of-pico")).toEqual([
      { url: "https://taxicomics.itch.io/age-of-pico", title: "Peak of Empires", hint: "by taxicomics" },
    ]);
    expect(find(`PICOHOT by pirx_vr (official) ${BBS}?tid=37236`)[0]).toMatchObject({ title: "PICOHOT", hint: "by pirx_vr (official)" });
    expect(find(`Stand by Me by bob ${BBS}?tid=1`)[0]).toMatchObject({ title: "Stand by Me", hint: "by bob" });
  });

  it("reads markdown, bullets and numbered lines", () => {
    const links = find(
      [
        "- [Low Knight](https://krajzeg.itch.io/low-knight) by Jakub",
        "* **Q*Bert** by pahammond: <https://pahammond.itch.io/qbert>",
        `2) Amidar - ${BBS}?pid=138994.`,
        `| Terra | ${BBS}?tid=44606 |`,
        `https://a.itch.io/one - The First One`,
      ].join("\n"),
    );
    expect(links.map((l) => [l.title, l.hint])).toEqual([
      ["Low Knight", "by Jakub"],
      ["Q*Bert", "by pahammond"],
      ["Amidar", ""],
      ["Terra", ""],
      ["The First One", ""],
    ]);
    expect(links[2].url).toBe(`${BBS}?pid=138994`);
  });

  it("keeps the order and lists every page once", () => {
    const links = find(
      `two ${BBS}?tid=2\none http://lexaloffle.com/bbs/?tid=1,\nagain (www.lexaloffle.com/bbs/?tid=1)\n` +
        `again https://www.lexaloffle.com/bbs?tid=2#p and ${BBS}?pid=snek-8 #snek-8`,
    );
    expect(links.map((l) => l.url)).toEqual([`${BBS}?tid=2`, "https://lexaloffle.com/bbs/?tid=1", `${BBS}?pid=snek-8`]);
  });

  it("finds ids written like in PICO-8, but no other hashtags", () => {
    expect(find("Snekburd #snekburd-8\n#gaming issue #12 and https://a.itch.io/x#y-1")).toEqual([
      { url: "pocket8://play?id=snekburd-8", title: "Snekburd", hint: "" },
      expect.objectContaining({ url: "https://a.itch.io/x#y-1" }),
    ]);
  });

  it("takes no address or id out of a longer word", () => {
    expect(find("me@lexaloffle.com/x, a.b.itch.io/x, page#snek-8")).toEqual([]);
    expect(find("www.lexaloffle.com/bbs/?tid=3")).toHaveLength(1);
  });

  it("names a link that stands alone", () => {
    const links = find(`Low Knight\nhttps://krajzeg.itch.io/low-knight\n\n${BBS}?tid=31736\n\nhttps://a.itch.io/virtua-racing`);
    expect(links.map((l) => l.title)).toEqual(["Low Knight", "BBS thread 31736", "virtua racing"]);
  });

  it("leaves out what parseLink does not take, and files", () => {
    expect(findLinks("x https://example.com/a", () => null)).toEqual([]);
    expect(findLinks("x pocket8://play?cart=a.p8", () => ({ cart: "a.p8" }))).toEqual([]);
    expect(find("no links here, file:///etc/passwd")).toEqual([]);
  });

  it("stops at 300", () => {
    const text = Array.from({ length: 400 }, (_, i) => `${BBS}?tid=${i}`).join("\n");
    expect(find(text)).toHaveLength(300);
  });

  // a real list, kept out of the repository
  const real = process.env.LINK_LIST;
  it.runIf(real && existsSync(real))("reads a real list", () => {
    const links = find(readFileSync(real, "utf8"));
    console.log(links.length, "\n" + links.map((l) => `${l.title} | ${l.hint} | ${l.url}`).join("\n"));
  });
});

describe("createListImport", () => {
  const links = ["a", "b", "c", "d", "e"].map((title) => ({ url: `https://x.io/${title}`, title, hint: "" }));
  const offline = () => Promise.reject(new TypeError("Failed to fetch"));

  /** fails: title -> error */
  function make(fails = {}, list = links) {
    const log = [];
    let busy = 0;
    const addLink = async (url, link) => {
      expect(++busy).toBe(1);
      await Promise.resolve();
      busy--;
      log.push(link.title);
      if (fails[link.title]) throw fails[link.title];
    };
    const wait = vi.fn(async (ms) => void log.push(ms));
    return { log, job: createListImport({ links: list, addLink, wait }) };
  }

  it("adds one after the other with a pause between", async () => {
    const { log, job } = make();
    await job.start();
    expect(log).toEqual(["a", 1000, "b", 1000, "c", 1000, "d", 1000, "e"]);
    expect(job.state).toMatchObject({ status: "done", added: 5, done: 5, total: 5, failed: [] });
  });

  it("goes on after errors and tries only those again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fails = { b: new Error("no such cart"), d: new Error("HTTP 500") };
    const { log, job } = make(fails);
    await job.start();
    expect(job.state.failed.map((f) => [f.link.title, f.reason])).toEqual([
      ["b", "This game does not exist"],
      ["d", "The site answered with an error (500)"],
    ]);
    delete fails.b;
    log.length = 0;
    await job.retry();
    expect(log).toEqual(["b", 1000, "d"]);
    expect(job.state).toMatchObject({ added: 4, total: 2 });
    vi.restoreAllMocks();
  });

  it("stops after three network errors in a row, and retries the rest too", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const gone = new TypeError("Load failed");
    const fails = { a: gone, b: gone, c: gone };
    const { log, job } = make(fails);
    await job.start();
    expect(job.state).toMatchObject({ status: "offline", done: 3, untried: 2 });
    for (const key in fails) delete fails[key];
    log.length = 0;
    await job.retry();
    expect(log.filter((l) => typeof l === "string")).toEqual(["a", "b", "c", "d", "e"]);
    expect(job.state).toMatchObject({ status: "done", added: 5 });
    vi.restoreAllMocks();
  });

  it("does not stop when something works in between", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const gone = new TypeError("Failed to fetch");
    const { job } = make({ a: gone, b: gone, d: gone, e: gone });
    await job.start();
    expect(job.state).toMatchObject({ status: "done", done: 5, added: 1 });
    vi.restoreAllMocks();
  });

  it("cancels during a download, and starts no second run meanwhile", async () => {
    let finish;
    const addLink = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    const job = createListImport({ links, addLink, wait: async () => {} });
    const running = job.start();
    job.cancel();
    expect(job.retry()).toBe(running);
    finish();
    await running;
    expect(addLink).toHaveBeenCalledTimes(1);
    expect(job.state).toMatchObject({ status: "cancelled", added: 1, untried: 4 });
  });

  it("cancels at once during the pause", async () => {
    const addLink = vi.fn(async () => {});
    const job = createListImport({ links, addLink, wait: () => new Promise(() => {}) });
    const running = job.start();
    await vi.waitFor(() => expect(job.state.done).toBe(1));
    job.cancel();
    await running;
    expect(job.state.status).toBe("cancelled");
    expect(addLink).toHaveBeenCalledTimes(1);
  });

  it("tells network errors from others", async () => {
    await offline().catch((e) => expect(isNetworkError(e)).toBe(true));
    expect(isNetworkError({ code: "NSURLErrorDomain", message: "Keine Verbindung" })).toBe(true);
    expect(isNetworkError(new DOMException("x", "TimeoutError"))).toBe(true);
    expect(isNetworkError(new Error("HTTP 404"))).toBe(false);
  });
});
