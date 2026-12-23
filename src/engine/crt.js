/*
 * A small CRT look: curved glass, scanlines, a shadow mask and a little glow.
 * Draws the engine's canvas on another one with WebGL.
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
uniform float curve, scanlines, mask, glow;
const float LINES = 128.0;

vec2 bend(vec2 p) {
  vec2 c = p * 2.0 - 1.0;
  c *= 1.0 + curve * (c.yx * c.yx);
  return c * 0.5 + 0.5;
}

vec3 pixelAt(vec2 p) {
  return texture2D(picture, (floor(p * LINES) + 0.5) / LINES).rgb;
}

void main() {
  vec2 p = bend(uv);
  vec2 inside = smoothstep(vec2(0.0), vec2(0.004), p) * smoothstep(vec2(0.0), vec2(0.004), 1.0 - p);
  vec3 color = pixelAt(p);

  vec2 step = vec2(1.0 / LINES);
  vec3 around = (pixelAt(p + vec2(step.x, 0.0)) + pixelAt(p - vec2(step.x, 0.0)) +
                 pixelAt(p + vec2(0.0, step.y)) + pixelAt(p - vec2(0.0, step.y))) * 0.25;
  color += around * around * glow;

  float line = 0.5 + 0.5 * cos((fract(p.y * LINES) - 0.5) * 6.28318);
  // bright lines are wider, like on glass
  float light = max(max(color.r, color.g), color.b);
  color *= 1.0 - scanlines * (1.0 - line) * (1.0 - 0.5 * light);

  float third = mod(gl_FragCoord.x, 3.0);
  vec3 stripe = third < 1.0 ? vec3(1.0, 0.0, 0.0) : third < 2.0 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  color *= mix(vec3(1.0), stripe * 1.5 + 0.5, mask);

  // what the lines and the mask took away
  color *= 1.0 + scanlines * 0.35;
  vec2 v = uv * (1.0 - uv);
  if (curve > 0.0) color *= clamp(pow(v.x * v.y * 18.0, 0.22), 0.0, 1.0);
  gl_FragColor = vec4(color * inside.x * inside.y, 1.0);
}`;

const LOOKS = {
  soft: { curve: 0, scanlines: 0.35, mask: 0, glow: 0.08 },
  crt: { curve: 0.035, scanlines: 0.55, mask: 0.22, glow: 0.22 },
};

/** @returns {{ draw(source: HTMLCanvasElement), destroy() } | null} null without WebGL */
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
  const size = gl.getUniformLocation(program, "size");

  return {
    draw(source) {
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      if (!width || !source || gl.isContextLost()) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(size, width, height);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
