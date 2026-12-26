import { describe, expect, it } from "vitest";
import { deflateSync } from "fflate";
import { CODE_END, CODE_START, readCode, writeCode } from "../../src/cart/code";
import { inspectCart, readCart } from "../../src/cart/inspect";
import { decodeP8scii, encodeP8scii } from "../../src/cart/p8scii";
import { decodePng, encodePng } from "../../src/cart/png";
import { ROM_SIZE } from "../../src/cart/rom";
import { makeCart, makeP8 } from "../helpers/carts";

const sourceOf = (bytes) => decodeP8scii(readCode(readCart(bytes).rom));

function noise(length, seed = 1) {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    out[i] = (seed >> 16) & 255;
  }
  return out;
}

describe("code compression", () => {
  const roundTrip = (source) => {
    const rom = new Uint8Array(ROM_SIZE);
    writeCode(rom, source);
    return readCode(rom);
  };

  it("keeps short code as it is", () => {
    const rom = new Uint8Array(ROM_SIZE);
    writeCode(rom, encodeP8scii("print(1)"));
    expect(rom[CODE_START]).toBe("p".charCodeAt(0));
    expect(decodeP8scii(readCode(rom))).toBe("print(1)");
  });

  it("round-trips repetitive code that needs compression", () => {
    const line = "function f_NN() return sin(t()/NN)*NN end\n";
    const text = Array.from({ length: 1400 }, (_, i) => line.replaceAll("NN", i)).join("");
    const source = encodeP8scii(text.slice(0, 60000));
    expect(roundTrip(source)).toEqual(source);
  });

  it("round-trips bytes that do not compress, including zeros", () => {
    const source = new Uint8Array(17000);
    source.set(noise(14000), 0);
    source.set(noise(14000).subarray(0, 3000), 14000);
    expect(roundTrip(source)).toEqual(source);
  });

  it("refuses code that cannot fit", () => {
    expect(() => roundTrip(noise(30000))).toThrow(/too much code/);
    expect(() => roundTrip(new Uint8Array(70000).fill(65))).toThrow(/too much code/);
  });

  it("does not hang or crash on damaged data", () => {
    for (let seed = 1; seed < 40; seed++) {
      for (const magic of [[0, 0x70, 0x78, 0x61], [0x3a, 0x63, 0x3a, 0]]) {
        const rom = new Uint8Array(ROM_SIZE);
        rom.set(noise(CODE_END - CODE_START, seed), CODE_START);
        rom.set(magic, CODE_START);
        try {
          expect(readCode(rom).length).toBeLessThan(0x10000);
        } catch (e) {
          expect(e).toBeInstanceOf(Error);
        }
      }
    }
  });
});

describe("P8SCII", () => {
  it("round-trips every byte", () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(encodeP8scii(decodeP8scii(all))).toEqual(all);
  });
});

describe("png", () => {
  it("round-trips pictures", () => {
    const rgba = noise(7 * 5 * 4);
    const image = decodePng(encodePng({ width: 7, height: 5, rgba }));
    expect(image).toMatchObject({ width: 7, height: 5 });
    expect(Uint8Array.from(image.rgba)).toEqual(rgba);
  });

  it("refuses broken files", () => {
    const png = encodePng({ width: 7, height: 5, rgba: noise(140) });
    expect(() => decodePng(png.slice(0, 50))).toThrow();
    expect(() => decodePng(deflateSync(png))).toThrow();
  });
});

describe("reading carts", () => {
  it("reads carts from pictures", () => {
    expect(sourceOf(makeCart("x=1 -- ok"))).toBe("x=1 -- ok");
  });

  it("reads .p8 text with its sections", () => {
    const gfx = `0123456789abcdef${"0".repeat(112)}`;
    const cart = readCart(makeP8("print(1)", `__gfx__\n${gfx}\n`));
    expect(decodeP8scii(readCode(cart.rom)).trim()).toBe("print(1)");
    // the left pixel is the low half of the byte
    expect([...cart.rom.subarray(0, 8)]).toEqual([0x10, 0x32, 0x54, 0x76, 0x98, 0xba, 0xdc, 0xfe]);
  });

  it("explains what is wrong with other files", () => {
    const image = encodePng({ width: 4, height: 4, rgba: noise(64) });
    expect(() => readCart(image)).toThrow(/isn't a PICO-8 cart/);
    expect(() => readCart(new Uint8Array([1, 2, 3]))).toThrow(/isn't a PICO-8 cart/);
    expect(() => readCart(new Uint8Array(0))).toThrow(/isn't a PICO-8 cart/);
    expect(() => readCart(makeP8("#include lib.lua"))).toThrow(/include/);
  });
});

describe("inspectCart", () => {
  const inspect = (source) => inspectCart(readCart(makeCart(source)));

  it("finds title and author", () => {
    expect(inspect("-- my game --\n-- by somebody\nx=1")).toMatchObject({
      title: "my game",
      author: "somebody",
      usesLoad: false,
    });
    expect(inspect("x=1")).toMatchObject({ title: "", author: "" });
  });

  it("finds the carts a cart loads", () => {
    const info = inspect('load("level2.p8")\nload("#other_game-3")\nload("stage_"..n..".p8")');
    expect(info.usesLoad).toBe(true);
    expect(info.refs).toEqual(expect.arrayContaining(["level2.p8", "#other_game-3"]));
    expect(info.prefixes).toContain("stage_");
  });
});

describe("which mouse button a cart wants", () => {
  const mouse = (source) => inspectCart(readCart(makeCart(source))).mouse;

  it("none without stat(34)", () => {
    expect(mouse("poke(0x5f2d,1) x=stat(32)")).toBe(null);
    expect(mouse("-- stat(34)==2\nprint('stat(34)==2')")).toBe(null);
  });

  it("right, however it is asked", () => {
    for (const source of [
      "if stat(34)==2 then end",
      "if (2 == stat( 34 )) x=1",
      "if(stat(34)&2>0) x=1",
      "if(band(stat(34),2)>0) x=1",
      "mb=stat(34) function _update() if mb==2 then end end",
      "function _update() local b=stat(34) if band(b,2)>0 then end end",
      "m={} mx,my,m.b=stat(32),stat(33),stat(34) if(m.b&2>0) x=1",
      "m={b=stat(34)} if(m.b==2) x=1",
    ]) {
      expect(mouse(source), source).toBe("right");
    }
  });

  it("left when it asks for that too, or when unsure", () => {
    for (const source of [
      "if stat(34)==1 then end if stat(34)==2 then end",
      "if stat(34)==1 then end",
      "if stat(34)>0 then end",
      "b=stat(34) if b==3 then end if b==20 then end",
      "if(stat(34)!=0) x=1",
    ]) {
      expect(mouse(source), source).toBe("left");
    }
  });

  it("comments and functions that nobody calls do not count", () => {
    const league = `
      -- if is_left() then end
      --[[ is_left() ]]
      function is_left()
        for i=1,2 do if (i>1) x=i end
        if stat(34)==1 then return "end" end
        return false
      end
      function is_right()
        while (x>9) x-=1
        if(stat(34)==2) then return true end
      end
      function _update() if is_right() then print("is_left()") end end`;
    expect(mouse(league)).toBe("right");
    expect(mouse(league.replace("-- if is_left() then end", "y=is_left()"))).toBe("left");
    expect(mouse("local function unused() return stat(34) end")).toBe(null);
    expect(mouse("t.click=function() return stat(34)==1 end if(stat(34)==2) x=1")).toBe("right");
  });
});
