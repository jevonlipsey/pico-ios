/*
 * Runs inside engine/index.html, an iframe that lives exactly as long as one
 * game session. Removing the iframe is what frees the engine's memory, so the
 * app itself never has to reload.
 *
 * The app drives this through `P8` and passes a `host` object with callbacks
 * (see src/engine/EngineSession.js). Nothing here knows about Vue or
 * Capacitor.
 *
 * pico8.js looks up several bare globals, which is why they are declared with
 * `var` at the top level.
 */

// one bitmask per player: left 1, right 2, up 4, down 8, O 16, X 32, pause 64
var pico8_buttons = [0, 0, 0, 0, 0, 0, 0, 0];
// x, y, buttons (1 = left, 2 = right)
var pico8_mouse = [];
var pico8_gamepads = { count: 1 };
// filled in by the engine every frame: is_paused, sound_volume, ...
var pico8_state = {};
var pico8_gpio = new Array(128);
var pico8_audio_context;
var p8_touch_detected = false;
var codo_key_buffer = [];

var Module = {};
// 32 KB ROMs back to back, and their file names. left undefined for BBS carts,
// which the engine requests through pocket8Fetch instead
var _cartname;
var _cartdat;

// text and wav exports. images go through pocket8OnImage
function download_browser_file(filename, contents) {
  P8.call("onFile", filename, contents);
}

var P8 = {
  host: {},
  volume: null, // the gain node, there once the game has started
  level: 1,
  muted: false,
  paused: false,
  running: false,
  speed: 1, // where it should be
  rate: 1, // and is, on the way there
  extra: 0, // parts of a frame that are left
  bootSpeed: 1,

  call: function (name) {
    if (!P8.host[name]) return undefined;
    return P8.host[name].apply(P8.host, [].slice.call(arguments, 1));
  },

  /**
   * @param {object} options
   * @param {{name: string, rom: Uint8Array}[]} [options.carts] carts to embed,
   *   the first one is started
   * @param {string} [options.bbsId] start this BBS cart instead
   * @param {string} [options.param] the cart sees this as stat(6)
   * @param {number} [options.bootSpeed] speed of the boot animation
   */
  start: function (options, host) {
    P8.host = host || {};
    P8.bootSpeed = options.bootSpeed || 1;
    P8.createAudio();

    var args = [];
    if (options.bbsId) {
      args.push("-run", options.bbsId + ".p8.png");
    } else {
      _cartname = options.carts.map(function (cart) {
        return cart.name;
      });
      _cartdat = new Uint8Array(0x8000 * options.carts.length);
      options.carts.forEach(function (cart, i) {
        _cartdat.set(cart.rom.subarray(0, 0x8000), i * 0x8000);
      });
    }
    if (options.param) args.push("-p", options.param);

    Module = {
      canvas: document.getElementById("canvas"),
      arguments: args,
      pocket8Hostname: options.bbsId ? "www.lexaloffle.com" : "",
      pocket8ClockOffset: 0,
      onRuntimeInitialized: P8.installClock,
      pocket8Fetch: function (url, onload, onerror) {
        Promise.resolve(P8.call("fetch", url))
          .catch(function () {
            return null;
          })
          .then(function (bytes) {
            if (bytes) onload(bytes);
            else onerror();
          });
      },
      pocket8OnMount: function (done) {
        Promise.resolve(P8.call("onMount", FS))
          .catch(function (e) {
            console.warn("[engine] restoring saves failed", e);
          })
          .then(done);
      },
      pocket8OnFlush: function () {
        P8.call("onFlush", FS);
      },
      pocket8OnImage: function (dataUrl) {
        P8.call("onImage", dataUrl);
      },
      quit: function () {
        P8.call("onQuit");
      },
      onAbort: function (what) {
        P8.call("onCrash", String(what));
      },
      print: P8.onPrint,
      printErr: function () {},
    };

    var script = document.createElement("script");
    script.src = "pico8.js";
    script.onerror = function () {
      P8.call("onCrash", "engine script failed to load");
    };
    document.body.appendChild(script);
  },

  // engine log lines and the cart's own printh() arrive here
  onPrint: function (text) {
    if (!P8.running && text.indexOf("run_cart()") >= 0) {
      P8.running = true;
      P8.call("onStart");
    }
    P8.call("onPrint", text);
  },

  /*
   * The engine paces itself with a clock and draws at most one frame per
   * callback. To run faster, step the clock by a frame and call it again.
   * Changes of the speed take a moment, like with a tape.
   */
  installClock: function () {
    var FRAME = 1000 / 60;
    var RAMP = 9; // frames
    var runIter = Browser.mainLoop.runIter;
    Browser.mainLoop.runIter = function (func) {
      // last moment to read gamepads before the cart does
      P8.call("onFrame");
      runIter(func);
      if (P8.running) {
        P8.rate += (P8.speed - P8.rate) / RAMP;
        if (Math.abs(P8.speed - P8.rate) < 0.05) P8.rate = P8.speed;
        P8.extra += P8.rate - 1;
      } else P8.extra = P8.bootSpeed - 1;
      for (; P8.extra >= 1 && !P8.paused; P8.extra--) {
        Module.pocket8ClockOffset += FRAME;
        runIter(func);
      }
      P8.checkMessages();
      P8.call("onDraw");
    };
  },

  // runtime errors stop a cart. the engine reports them here
  checkMessages: function () {
    var messages = pico8_state.system_messages;
    if (!messages || !messages.length) return;
    pico8_state.system_messages = undefined;
    P8.call("onMessages", messages);
  },

  /*
   * audio goes through our own gain node, so muting does not change the
   * volume the cart sees
   */
  createAudio: function () {
    var AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    var context = new AudioContext();
    var output = context.destination;
    P8.volume = context.createGain();
    P8.volume.connect(output);
    P8.applyVolume();
    Object.defineProperty(context, "destination", {
      get: function () {
        return P8.volume;
      },
    });
    pico8_audio_context = context;
  },

  // both may be set before there is anything to set them on
  setMuted: function (muted) {
    P8.muted = muted;
    P8.applyVolume();
  },

  /** @param {number} level 0 to 1 */
  setVolume: function (level) {
    P8.level = level;
    P8.applyVolume();
  },

  applyVolume: function () {
    if (P8.volume) P8.volume.gain.value = P8.muted ? 0 : P8.level;
  },

  // "ambient" plays along with music from other apps, "playback" replaces it
  setAudioMode: function (mode) {
    if (navigator.audioSession) navigator.audioSession.type = mode;
  },

  // browsers may start audio suspended until the user touches something
  unlockAudio: function () {
    if (P8.paused || !pico8_audio_context) return;
    if (pico8_audio_context.state !== "running") {
      pico8_audio_context.resume().catch(function () {});
    }
  },

  pause: function () {
    if (P8.paused) return;
    P8.paused = true;
    P8.pausedAt = Date.now();
    if (window.Browser && Browser.mainLoop.func) Browser.mainLoop.pause();
    if (pico8_audio_context) pico8_audio_context.suspend().catch(function () {});
  },

  resume: function () {
    if (!P8.paused) return;
    P8.paused = false;
    // hide the time that passed, so the cart does not try to catch up
    Module.pocket8ClockOffset -= Date.now() - P8.pausedAt;
    if (window.Browser && Browser.mainLoop.func) Browser.mainLoop.resume();
    P8.unlockAudio();
  },

  ticks: function () {
    return Date.now() - SDL.startTime + Module.pocket8ClockOffset;
  },

  /** How much of the heap is in use. The rest was never allocated. */
  used: function () {
    return HEAP32[DYNAMICTOP_PTR >> 2];
  },

  /** Everything the engine knows lives in its heap, so that is the save state. */
  snapshot: function () {
    return { heap: HEAPU8.slice(0, P8.used()), ticks: P8.ticks() };
  },

  /** The same into memory that is there already, at least `used()` bytes. */
  copyInto: function (bytes) {
    var used = P8.used();
    bytes.set(HEAPU8.subarray(0, used));
    bytes.fill(0, used);
    return { used: used, ticks: P8.ticks() };
  },

  /** What is on screen as 128 x 128 pixels, without asking the canvas for it. */
  pixels: function () {
    var surface = window.SDL && SDL.surfaces[SDL.screen];
    var image = surface && surface.image;
    if (!image || image.width !== 128 || image.height !== 128) return null;
    if (P8.image !== image) {
      P8.image = image;
      P8.words = new Uint32Array(image.data.buffer);
    }
    return P8.words;
  },

  /** Shows what was written to `pixels`, until the next frame. */
  showPixels: function () {
    SDL.surfaces[SDL.screen].ctx.putImageData(P8.image, 0, 0);
  },

  restore: function (heap, ticks) {
    // states of older versions have the whole heap, mostly zeros
    var view = new DataView(heap.buffer, heap.byteOffset, heap.byteLength);
    var used = view.getUint32(DYNAMICTOP_PTR, true);
    if (!used || used > heap.length || used > HEAPU8.length) {
      throw new Error("not a save state of this engine");
    }
    var before = HEAP32[DYNAMICTOP_PTR >> 2];
    HEAPU8.set(heap.subarray(0, used));
    if (before > used) HEAPU8.fill(0, used, before);
    // continue from the time the state was made, or the engine waits for it
    if (ticks !== undefined) Module.pocket8ClockOffset += ticks - P8.ticks();
    if (P8.paused) P8.pausedAt = Date.now();
  },

  key: function (type, init) {
    var event = new KeyboardEvent(type, {
      key: init.key,
      code: init.code,
      ctrlKey: !!init.ctrlKey,
      shiftKey: !!init.shiftKey,
      altKey: !!init.altKey,
      metaKey: !!init.metaKey,
      repeat: !!init.repeat,
      bubbles: true,
      cancelable: true,
    });
    // the engine still reads the old fields
    ["keyCode", "which"].forEach(function (name) {
      Object.defineProperty(event, name, {
        get: function () {
          return init.keyCode;
        },
      });
    });
    Module.canvas.dispatchEvent(event);
  },

  shortcut: function (key, code, keyCode) {
    var control = { key: "Control", code: "ControlLeft", keyCode: 17 };
    P8.key("keydown", Object.assign({ ctrlKey: true }, control));
    P8.key("keydown", { key: key, code: code, keyCode: keyCode, ctrlKey: true });
    setTimeout(function () {
      P8.key("keyup", { key: key, code: code, keyCode: keyCode, ctrlKey: true });
      P8.key("keyup", control);
    }, 60);
  },

  // the last few seconds, which the engine always records
  saveGif: function () {
    P8.shortcut("9", "Digit9", 57);
  },

  destroy: function () {
    P8.host = {};
    P8.pause();
    if (pico8_audio_context) pico8_audio_context.close().catch(function () {});
    Module = {};
  },
};

// text the cart copies ends up in this element
(function () {
  var el = document.getElementById("codo_textarea");
  var value = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value"
  );
  P8.setClipboardText = function (text) {
    value.set.call(el, text);
  };
  Object.defineProperty(el, "value", {
    get: function () {
      return value.get.call(el);
    },
    set: function (text) {
      value.set.call(el, text);
      P8.call("onCopy", text);
    },
  });
  P8.paste = function (text) {
    P8.setClipboardText(text);
    P8.shortcut("v", "KeyV", 86);
  };
})();
