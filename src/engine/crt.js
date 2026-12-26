/*
 * A small CRT look: curved glass, scanlines, a shadow mask and a little glow.
 * Draws the engine's canvas on another one with WebGL. With every look, and
 * also without one, the picture can be a tape that is wound, see Tape.js.
 */
const VERTEX = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
varying vec2 uv;
uniform sampler2D picture;
uniform vec2 size;      // of the output in pixels
uniform float curve, scanlines, mask, glow, edge;
uniform float tape;     // how much of it, 0 to 1
uniform float moves;    // 0 keeps everything about it still
uniform float time;     // in seconds
const float LINES = 128.0;

vec2 bend(vec2 p) {
  vec2 c = p * 2.0 - 1.0;
  c *= 1.0 + curve * (c.yx * c.yx);
  return c * 0.5 + 0.5;
}

vec3 pixelAt(vec2 p) {
  return texture2D(picture, (floor(p * LINES) + 0.5) / LINES).rgb;
}

float noise(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// lines of bad tracking that roll through, 1 in their middle
float tracking(float y) {
  float a = fract(y + time * 0.45) - 0.5;
  float b = fract(y * 1.3 + time * 0.8 + 0.4) - 0.5;
  return max(smoothstep(0.045, 0.0, abs(a)), 0.7 * smoothstep(0.022, 0.0, abs(b)));
}

void main() {
  vec2 p = bend(uv);
  vec2 inside = smoothstep(vec2(0.0), vec2(0.004), p) * smoothstep(vec2(0.0), vec2(0.004), 1.0 - p);
  inside = mix(vec2(1.0), inside, edge);
  float bad = 0.0;
  if (tape > 0.0) {
    float row = floor(p.y * LINES);
    float tick = floor(time * 24.0);
    bad = tracking(p.y) * tape * moves;
    // every line a little off, and torn where the tracking is bad
    p.x += (noise(vec2(row, tick)) - 0.5) * 0.005 * tape * moves;
    p.x += bad * (0.016 + 0.028 * noise(vec2(floor(row / 2.0), tick)));
  }
  vec3 color = pixelAt(p);
  if (tape > 0.0) {
    // colors come late, brightness does not
    float late = 0.008 * tape + 0.016 * bad;
    vec3 bleed = vec3(pixelAt(p - vec2(late, 0.0)).r, color.g, pixelAt(p + vec2(late, 0.0)).b);
    color = mix(color, bleed, 0.6);
    float grey = dot(color, vec3(0.3, 0.6, 0.1));
    color = mix(color, vec3(grey), 0.22 * tape);
  }

  vec2 one = vec2(1.0 / LINES);
  vec3 around = (pixelAt(p + vec2(one.x, 0.0)) + pixelAt(p - vec2(one.x, 0.0)) +
                 pixelAt(p + vec2(0.0, one.y)) + pixelAt(p - vec2(0.0, one.y))) * 0.25;
  color += around * around * glow;

  float line = 0.5 + 0.5 * cos((fract(p.y * LINES) - 0.5) * 6.28318);
  // bright lines are wider, like on glass
  float light = max(max(color.r, color.g), color.b);
  color *= 1.0 - scanlines * (1.0 - line) * (1.0 - 0.5 * light);

  float third = mod(gl_FragCoord.x, 3.0);
  vec3 stripe = third < 1.0 ? vec3(1.0, 0.0, 0.0) : third < 2.0 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  color *= mix(vec3(1.0), stripe * 1.5 + 0.5, mask);

  if (tape > 0.0) {
    float roll = 0.5 + 0.5 * cos((p.y * 96.0 + time * 5.0 * moves) * 6.28318);
    color *= 1.0 - 0.26 * tape * roll;
    // specks, only in the bad lines
    float speck = step(0.72, noise(vec2(floor(p.x * 48.0), floor(p.y * LINES) + floor(time * 24.0) * 3.0)));
    color = mix(color, vec3(0.78), bad * (0.1 + 0.4 * speck));
  }

  // what the lines and the mask took away
  color *= 1.0 + scanlines * 0.35;
  vec2 v = uv * (1.0 - uv);
  if (curve > 0.0) color *= clamp(pow(v.x * v.y * 18.0, 0.22), 0.0, 1.0);
  gl_FragColor = vec4(color * inside.x * inside.y, 1.0);
}`;

const LOOKS = {
  off: { curve: 0, scanlines: 0, mask: 0, glow: 0, edge: 0 },
  soft: { curve: 0, scanlines: 0.35, mask: 0, glow: 0.08, edge: 1 },
  crt: { curve: 0.035, scanlines: 0.55, mask: 0.22, glow: 0.22, edge: 1 },
};

/**
 * @returns {{ draw(source: HTMLCanvasElement, tape?: import("./Tape").Tape), rest(), destroy() } | null}
 *   null without WebGL
 */
export function createCrt(canvas, look) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
  if (!gl) return null;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
    gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
  }
  for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
    gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  }
  for (const [name, value] of Object.entries(LOOKS[look])) {
    gl.uniform1f(gl.getUniformLocation(program, name), value);
  }
  const [size, tapeAmount, moves, time] = ["size", "tape", "moves", "time"].map((name) =>
    gl.getUniformLocation(program, name),
  );

  return {
    draw(source, tape) {
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      if (!width || !source || gl.isContextLost()) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(size, width, height);
      }
      gl.uniform1f(tapeAmount, tape?.amount ?? 0);
      gl.uniform1f(moves, tape?.isCalm ? 0 : 1);
      gl.uniform1f(time, tape?.time ?? 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** Not needed for a while: gives its memory back. */
    rest() {
      if (canvas.width > 1) canvas.width = canvas.height = 1;
    },
    destroy() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
