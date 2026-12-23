import { titleSize, type Camera } from "./camera.ts";
import type { Vec3 } from "./orbits.ts";
import { fragmentSource, SAND, vertexSource } from "./shader.ts";
import { SHAPES, type Shape } from "./shapes.ts";

export interface Frame {
  camera: Camera;
  time: number; // seconds
  day: number; // 0 night, 1 day
  size: number;
  orbits: number[];
  planets: { p: Vec3; hot: number }[];
}

export interface Renderer {
  canvas: HTMLCanvasElement;
  /** Size in real pixels. */
  resize(width: number, height: number, portrait: boolean): void;
  marks(source: HTMLCanvasElement): void;
  draw(frame: Frame): void;
  dispose(): void;
}

const TITLE = "Playground";
const TITLE_FONT = '"Playground Title"';
const TITLE_PIXELS = 2048;

/** Returns null when the device can't draw the scene. */
export async function createRenderer(
  canvas: HTMLCanvasElement,
  shapes: string[],
): Promise<Renderer | null> {
  if (!shapes.every((shape): shape is Shape => shape in SHAPES)) return null;
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!gl) return null;

  const program = await compile(gl, vertexSource, fragmentSource(shapes));
  if (!program) return null;
  await document.fonts.load(`100px ${TITLE_FONT}`, TITLE);
  // Phones take graphics away from pages that go to the background.
  if (gl.isContextLost()) return null;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  // One triangle that covers the screen.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const at = new Map<string, WebGLUniformLocation | null>();
  const uniform = (name: string) => {
    if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name));
    return at.get(name)!;
  };

  const textures = [gl.createTexture(), gl.createTexture()];
  const widths = [0, 0];
  const upload = (slot: 0 | 1, source: HTMLCanvasElement) => {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, textures[slot]!);
    if (widths[slot] === source.width) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      widths[slot] = source.width;
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // The title is read at several blurs to round its edges.
    const blurred = slot === 0;
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      blurred ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    if (blurred) gl.generateMipmap(gl.TEXTURE_2D);
  };
  gl.uniform1i(uniform("title"), 0);
  gl.uniform1i(uniform("drawing"), 1);
  const blank = document.createElement("canvas");
  blank.width = blank.height = 1;
  upload(1, blank);

  let titled: boolean | null = null;

  return {
    canvas,
    resize(width, height, portrait) {
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      if (titled !== portrait) upload(0, drawTitle(portrait));
      titled = portrait;
    },
    marks: (source) => upload(1, source),
    draw({ camera, time, day, size, orbits, planets }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniform("resolution"), canvas.width, canvas.height);
      gl.uniform3fv(uniform("camPos"), camera.pos);
      gl.uniform3fv(uniform("camRight"), camera.right);
      gl.uniform3fv(uniform("camUp"), camera.up);
      gl.uniform3fv(uniform("camForward"), camera.forward);
      gl.uniform1f(uniform("fov"), camera.fov);
      gl.uniform1f(uniform("shiftY"), camera.shiftY);
      gl.uniform1f(uniform("time"), time + 20);
      gl.uniform1f(uniform("day"), day);
      gl.uniform1f(uniform("size"), size);
      gl.uniform1fv(uniform("orbits"), orbits);
      gl.uniform3fv(
        uniform("planets"),
        planets.flatMap((planet) => planet.p),
      );
      gl.uniform1fv(
        uniform("hot"),
        planets.map((planet) => planet.hot),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}

async function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ].map(([type, source]) => {
    const shader = gl.createShader(type as number)!;
    gl.shaderSource(shader, source as string);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);

  // Asking for the result too early would freeze the page while it compiles.
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  while (
    parallel &&
    !gl.isContextLost() &&
    !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)
  ) {
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  const logs = shaders.map((shader) => gl.getShaderInfoLog(shader));
  console.warn("The live scene can't start.", ...logs, gl.getProgramInfoLog(program));
  return null;
}

/** The title along the front of the outermost ring, seen from above. */
function drawTitle(portrait: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TITLE_PIXELS;
  const pen = canvas.getContext("2d")!;
  const unit = TITLE_PIXELS / SAND;
  const { radius, size } = titleSize(portrait);
  pen.font = `${size * unit}px ${TITLE_FONT}`;
  pen.fillStyle = "#fff";
  pen.textAlign = "center";
  const letters = [...TITLE].map((letter) => ({
    letter,
    angle: (pen.measureText(letter).width / unit + 0.05) / radius,
  }));
  let angle = letters.reduce((sum, l) => sum + l.angle, 0) / 2;
  pen.translate(TITLE_PIXELS / 2, TITLE_PIXELS / 2);
  for (const l of letters) {
    angle -= l.angle / 2;
    pen.save();
    pen.rotate(angle);
    pen.fillText(l.letter, 0, (radius + size * 0.33) * unit);
    pen.restore();
    angle -= l.angle / 2;
  }
  return canvas;
}
