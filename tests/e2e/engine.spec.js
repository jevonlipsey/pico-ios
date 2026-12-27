import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/e2e/lab.html");
  await page.waitForFunction(() => window.lab);
});

const play = (page, carts, id, options) =>
  page.evaluate(
    async ([carts, id, options]) => {
      await lab.add(carts);
      return lab.play(id || Object.keys(carts)[0], options);
    },
    [carts, id, options],
  );

const printed = (page) => page.evaluate(() => lab.printed());
const events = (page, name) =>
  page.evaluate((name) => lab.events.filter((e) => e[0] === name).map((e) => e[1]), name);

test("runs a cart and frees it", async ({ page }) => {
  await play(page, { "a.p8.png": 'printh("> hello "..stat(6)..".")' }, null, { param: "xyz" });
  await expect.poll(() => printed(page)).toEqual(["hello xyz."]);
  await page.evaluate(() => lab.session.close());
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.evaluate(() => lab.play("a.p8.png"));
  await expect.poll(() => printed(page)).toEqual(["hello ."]);
});

test("multicart games load each other", async ({ page }) => {
  await play(page, {
    "main.p8.png": `
      if stat(6)=="" then load("levels/one.p8","back","from main")
      else printh("> main again "..stat(6)) end`,
    "other.p8.png": 'load("main.p8.png","","from other")',
    "one.p8.png": "x=1",
  });
  // import has no folders for single files, so put this one in place by hand
  await page.evaluate(async () => {
    await lab.storage.writeBytes(
      "Carts/levels/one.p8.png",
      lab.makeCart('printh("> one "..stat(6)) load("other")'),
    );
    await lab.library.scan();
    await lab.play("main.p8.png");
  });
  await expect
    .poll(() => printed(page), { timeout: 20_000 })
    .toEqual(["one from main", "main again from other"]);
});

test("more than 16 carts", async ({ page }) => {
  const carts = { "main.p8.png": 'n=20 load("part_"..n..".p8")' };
  for (let i = 1; i <= 20; i++) carts[`part_${i}.p8.png`] = `printh("> part ${i}")`;
  await play(page, carts);
  await expect.poll(() => printed(page)).toEqual(["part 20"]);
});

test("BBS carts load others by id", async ({ page }) => {
  const mode = await play(
    page,
    {
      "snek-3.p8.png": 'printh("> "..tostr(stat(101))) load("#snek_extra","back","p")',
      "snek_extra-1.p8.png": 'printh("> old")',
      "snek_extra-2.p8.png": 'printh("> extra "..stat(6))',
    },
    null,
    { fetch: true },
  );
  expect(mode).toBe("bbs");
  await expect.poll(() => printed(page)).toEqual(["snek-3", "extra p"]);
});

test("buttons, pause bit and eight players", async ({ page }) => {
  await play(page, {
    "a.p8.png": `function _update60()
      for p=0,7 do for b=0,5 do if btnp(b,p) then printh("> "..p.." "..b) end end end
    end function _draw() cls(1) end`,
  });
  const press = (masks) =>
    page.evaluate(async (masks) => {
      lab.session.setButtons(masks);
      await new Promise((r) => setTimeout(r, 120));
      lab.session.setButtons([]);
      await new Promise((r) => setTimeout(r, 120));
    }, masks);
  await press([1]);
  await press([0, 32]);
  await press([0, 0, 0, 0, 0, 0, 0, 4]);
  await expect.poll(() => printed(page)).toEqual(["0 0", "1 5", "7 2"]);
});

test("mouse, keyboard and clipboard", async ({ page }) => {
  await play(page, {
    "a.p8.png": `poke(0x5f2d,1) function _update()
      if stat(34)==1 and not m then m=true printh("> mouse "..stat(32).." "..stat(33)) end
      if stat(30) then k=stat(31) printh("> key "..k) if k=="c" then printh("copied","@clip") end end
      if stat(4)~=c then c=stat(4) printh("> paste "..c) end
    end`,
  });
  await page.evaluate(() => {
    lab.session.setMouse(12, 34, 1);
    lab.session.key("keydown", { key: "c", code: "KeyC", keyCode: 67 });
    setTimeout(() => lab.session.key("keyup", { key: "c", code: "KeyC", keyCode: 67 }), 60);
  });
  await expect.poll(() => printed(page)).toEqual(expect.arrayContaining(["mouse 12 34", "key c"]));
  await expect.poll(() => events(page, "copy")).toContain("copied");
  await page.evaluate(() => lab.session.paste("level code"));
  await expect.poll(() => printed(page)).toContain("paste level code");
});

test("save states bring back the moment", async ({ page }) => {
  await play(page, {
    "a.p8.png": `n=0 function _update60() n+=1 if(n%30==0) printh("> "..n)
      if btnp(4) then n=0 end end function _draw() cls(n\\60%16) end`,
  });
  await expect.poll(() => printed(page)).toContain("60");
  const at = await page.evaluate(async () => {
    lab.session.pause("menu");
    const { file } = await lab.states.save("a.p8.png", lab.session.snapshot());
    lab.session.resume("menu");
    lab.file = file;
    return lab.printed().length * 30;
  });
  await page.waitForTimeout(1500);
  // in a new session, like after the app was closed
  const after = await page.evaluate(async () => {
    await lab.play("a.p8.png");
    lab.session.pause("menu");
    const state = await lab.states.load(lab.file);
    lab.session.restore(state);
    lab.session.log.length = 0;
    lab.session.resume("menu");
    await new Promise((r) => setTimeout(r, 1200));
    return { printed: lab.printed(), size: state.heap.length, shot: state.screenshot.slice(0, 14) };
  });
  expect(Number(after.printed[0])).toBe(at + 30);
  expect(after.printed.length).toBeGreaterThan(1);
  expect(after.printed.length).toBeLessThan(5);
  expect(after.shot).toBe("data:image/png");
  expect(after.size).toBeLessThan(40e6);

  const list = await page.evaluate(async () => {
    await lab.states.save("a.p8.png", lab.session.snapshot());
    await lab.states.save("a.p8.png", lab.session.snapshot(), { auto: true });
    await lab.states.save("a.p8.png", lab.session.snapshot(), { auto: true });
    return (await lab.states.of("a.p8.png")).map((s) => s.file).sort();
  });
  expect(list).toEqual(["a_auto.state", "a_manual_1.state", "a_manual_2.state"]);
});

test("cartdata is copied out and back in", async ({ page }) => {
  const cart = `cartdata("lab_test") printh("> "..dget(0)) dset(0,dget(0)+1)`;
  await play(page, { "a.p8.png": cart });
  const file = "Saves/cartdata/lab_test.p8d.txt";
  await expect
    .poll(() => page.evaluate((f) => lab.storage.readText(f).catch(() => ""), file))
    .toMatch(/^00010000/);
  // as if IndexedDB was cleared and the file came from another device
  await page.evaluate(async (file) => {
    lab.session.close();
    const text = await lab.storage.readText(file);
    await lab.storage.writeText(file, text.replace("00010000", "00070000"));
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase("/user_data");
      request.onsuccess = resolve;
      request.onerror = request.onblocked = reject;
    });
    await lab.play("a.p8.png");
  }, file);
  await expect.poll(() => printed(page)).toEqual(["7"]);
});

test("fast forward, pausing and time", async ({ page }) => {
  await play(page, {
    "a.p8.png": "n=0 function _update60() n+=1 poke(0x5f80,n&255) poke(0x5f81,n>>8) end function _draw() cls() end",
  });
  const frames = async (ms, speed, paused) =>
    page.evaluate(
      async ([ms, speed, paused]) => {
        const count = () => lab.session.window.pico8_gpio[0] + lab.session.window.pico8_gpio[1] * 256;
        lab.session.setSpeed(speed);
        if (paused) lab.session.pause("test");
        const before = count();
        await new Promise((r) => setTimeout(r, ms));
        const after = count();
        if (paused) lab.session.resume("test");
        return after - before;
      },
      [ms, speed, paused],
    );
  await page.waitForTimeout(300);
  const normal = await frames(1000, 1);
  expect(normal).toBeGreaterThan(50);
  expect(normal).toBeLessThan(70);
  expect(await frames(1000, 3)).toBeGreaterThan(normal * 2.5);
  const slow = await frames(1000, 0.5);
  expect(slow).toBeGreaterThan(normal * 0.35);
  expect(slow).toBeLessThan(normal * 0.7);
  expect(await frames(1000, 1, true)).toBeLessThan(3);
  // it does not try to catch up
  const later = await frames(1000, 1);
  expect(later).toBeLessThan(75);
  expect(later).toBeGreaterThan(50);
});

test("reports errors and exports", async ({ page }) => {
  await play(page, { "bad.p8.png": "function _update() if(btn(4)) x=nil+1 end function _draw() cls(3) end" });
  await page.evaluate(() => lab.session.saveGif());
  await expect.poll(() => events(page, "image").then((e) => e[0]?.slice(0, 14))).toBe("data:image/gif");
  await page.evaluate(() => lab.session.setButtons([16]));
  await expect
    .poll(() => events(page, "messages").then((e) => JSON.stringify(e)))
    .toMatch(/attempt to perform arithmetic/);
});

test("a cart that cannot be loaded is an error, not a black screen", async ({ page }) => {
  const message = await page.evaluate(async () => {
    const { EngineSession } = await import("/src/engine/EngineSession.js");
    const session = new EngineSession({ bbsId: "nope-1", fetch: async () => null });
    return session.start(document.getElementById("stage")).catch((e) => e.message);
  });
  expect(message).toBe("This cart could not be loaded.");
});

test("several first writes to a new folder all arrive", async ({ page }) => {
  const names = await page.evaluate(async () => {
    const all = ["a", "b", "c", "d"];
    await Promise.all(all.map((n) => lab.storage.writeText(`Saves/cartdata/${n}.txt`, n)));
    return (await lab.storage.list("Saves/cartdata")).map((f) => f.name).sort();
  });
  expect(names).toEqual(["a.txt", "b.txt", "c.txt", "d.txt"]);
});

test("quick taps reach a 30 fps cart, where they were made", async ({ page }) => {
  await play(page, {
    "a.p8.png": `poke(0x5f2d,1) b=0 function _update()
      local now=stat(34)
      if now~=b then if now==0 then printh("> up "..b) else printh("> down "..now.." "..stat(32).." "..stat(33)) end b=now end
    end function _draw() cls() end`,
  });
  await page.evaluate(async () => {
    const { TapMouse } = await import("/src/input/TapMouse.js");
    const mouse = new TapMouse((x, y, buttons) => lab.session.setMouse(x, y, buttons));
    const tap = (x, button) => {
      mouse.down(1, x, x, button);
      mouse.up(1);
    };
    // not even a frame long, and one right after the other
    tap(10, 2);
    tap(90, 1);
    await new Promise((r) => setTimeout(r, 800));
    tap(40, 2);
  });
  await expect
    .poll(() => printed(page))
    .toEqual(["down 2 10 10", "up 2", "down 1 90 90", "up 1", "down 2 40 40", "up 2"]);
});

test("volume and mute, also when set before the sound starts", async ({ page }) => {
  await play(page, { "a.p8.png": "x=1" });
  const gain = await page.evaluate(async () => {
    const { EngineSession } = await import("/src/engine/EngineSession.js");
    const { prepareLaunch } = await import("/src/engine/launch.js");
    lab.session.close();
    lab.session = new EngineSession(await prepareLaunch(lab.library, "a.p8.png"));
    await lab.session.start(document.getElementById("stage"), { setup: (s) => s.setVolume(0.5) });
    const { p8 } = lab.session;
    // the value of a gain node is a float
    const read = () => Math.round(p8.volume.gain.value * 10) / 10;
    const values = [read()];
    lab.session.setMuted(true);
    values.push(read());
    lab.session.setVolume(0.3);
    values.push(read());
    lab.session.setMuted(false);
    values.push(read());
    return values;
  });
  expect(gain).toEqual([0.5, 0, 0, 0.3]);
});

test("League style: only right click is asked for", async ({ page }) => {
  const mouse = await page.evaluate(async () => {
    await lab.add({ "a.p8.png": "poke(0x5f2d,1) function _update() if(stat(34)==2) x=1 end" });
    const { prepareLaunch } = await import("/src/engine/launch.js");
    return (await prepareLaunch(lab.library, "a.p8.png")).mouse;
  });
  expect(mouse).toBe("right");
});
