import { useEffect, useRef, useState } from 'react';

const vertexSource = `
  attribute vec2 aPosition;
  void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }
`;

// Adapted from the supplied plasma shader: fewer strands, a transparent base,
// and ice-blue strands over anthracite that keep text and cards readable.
const fragmentSource = (lines: number) => `
  precision mediump float;
  uniform vec2 iResolution;
  uniform float iTime;

  float wave(float t) {
    return (cos(t) + cos(t * 1.3 + 1.3) + cos(t * 1.4 + 1.4)) / 3.0;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / iResolution;
    vec2 p = (gl_FragCoord.xy - iResolution * 0.5) / iResolution.x * 9.0;
    float fade = sin(uv.x * 3.14159);
    float time = iTime * 0.12;
    p.y += wave(p.x * 0.45 + time * 0.2) * (0.4 + fade);
    float glow = 0.0;
    for (int l = 0; l < ${lines}; l++) {
      float index = float(l);
      float offset = wave(index * 0.7 + time * 0.33) * 1.5;
      float y = wave(p.x * 0.24 + time + index * 0.08) * fade + offset;
      float distanceToLine = abs(p.y - y);
      float width = 0.012 + 0.018 * (0.5 + 0.5 * sin(index + time));
      float core = 1.0 - smoothstep(0.0, width, distanceToLine);
      float halo = 1.0 - smoothstep(0.0, width * 6.0, distanceToLine);
      glow += core * 0.2 + halo * 0.045;
    }
    float edgeFade = smoothstep(0.0, 0.18, uv.y) * (1.0 - smoothstep(0.65, 1.0, uv.y));
    vec3 color = mix(vec3(0.569, 0.678, 0.878), vec3(0.36, 0.48, 0.69), uv.x);
    gl_FragColor = vec4(color, min(glow * fade * edgeFade, 0.48));
  }
`;

export function getShaderBudget(width: number, height: number) {
  const compact = width < 768;
  const maxPixels = compact ? 100_000 : 240_000;
  const scale = Math.min(0.65, 1000 / Math.max(width, 1), Math.sqrt(maxPixels / Math.max(width * height, 1)));
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    fps: compact ? 15 : 20,
    lines: compact ? 6 : 8
  };
}

// Sleep between drawings rather than waking on every display refresh (60–240 Hz).
// A single RAF aligns each actual draw with painting; stop cancels both queues.
export function createShaderLoop(draw: (now: number) => void, fps: () => number,
  scheduler: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame' | 'setTimeout' | 'clearTimeout'> = window) {
  let running = false;
  let frame = 0;
  let timer = 0;
  const render = (now: number) => {
    frame = 0;
    if (!running) return;
    draw(now);
    if (running) timer = scheduler.setTimeout(() => {
      timer = 0;
      if (running) frame = scheduler.requestAnimationFrame(render);
    }, 1000 / fps());
  };
  return {
    resume() {
      if (running) return;
      running = true;
      frame = scheduler.requestAnimationFrame(render);
    },
    stop() {
      running = false;
      scheduler.cancelAnimationFrame(frame);
      scheduler.clearTimeout(timer);
      frame = timer = 0;
    }
  };
}

const ShaderBackground = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & {
      connection?: EventTarget & { saveData?: boolean };
    }).connection;
    let timer = 0;
    const update = () => {
      window.clearTimeout(timer);
      if (motion.matches || connection?.saveData || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)) {
        setEnabled(false);
      } else {
        // Let the content render before creating a GPU context.
        timer = window.setTimeout(() => setEnabled(true), 180);
      }
    };
    update();
    motion.addEventListener('change', update);
    connection?.addEventListener('change', update);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', update);
      connection?.removeEventListener('change', update);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) return;
    const gl = canvas.getContext('webgl', {
      alpha: true, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power'
    });
    if (!gl) return; // The CSS atmosphere remains visible without WebGL.

    const shaders: WebGLShader[] = [];
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    const releaseResources = () => {
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      shaders.forEach(shader => gl.deleteShader(shader));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('Unable to allocate background shader');
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Background shader unavailable');
      return shader;
    };

    let resizeTimer = 0;
    let scrollTimer = 0;
    let scrolling = false;
    let contextLost = false;
    let disposed = false;
    let lastTick = 0;
    let elapsed = 0;
    let budget = getShaderBudget(window.innerWidth, window.innerHeight);

    try {
      program = gl.createProgram();
      if (!program) throw new Error('Unable to allocate background program');
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource(budget.lines)));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Background program unavailable');
      buffer = gl.createBuffer();
      if (!buffer) throw new Error('Unable to allocate background buffer');
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    } catch {
      releaseResources();
      return;
    }

    gl.useProgram(program);
    const position = gl.getAttribLocation(program, 'aPosition');
    const resolution = gl.getUniformLocation(program, 'iResolution');
    const time = gl.getUniformLocation(program, 'iTime');
    if (position < 0 || resolution === null || time === null) {
      releaseResources();
      return;
    }
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const resize = () => {
      budget = getShaderBudget(window.innerWidth, window.innerHeight);
      canvas.width = budget.width;
      canvas.height = budget.height;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(resolution, canvas.width, canvas.height);
    };
    const loop = createShaderLoop(now => {
      elapsed += lastTick ? Math.min(now - lastTick, 100) : 0;
      lastTick = now;
      gl.uniform1f(time, elapsed / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }, () => budget.fps);
    const stop = () => {
      loop.stop();
      lastTick = 0;
    };
    const resume = () => {
      if (!disposed && !contextLost && !document.hidden && !scrolling) loop.resume();
    };
    const onVisibility = () => { if (document.hidden) stop(); else resume(); };
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => { if (!contextLost) resize(); }, 120);
    };
    const onScroll = () => {
      scrolling = true;
      stop();
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => { scrolling = false; resume(); }, 180);
    };
    const onContextLost = () => { contextLost = true; stop(); };
    resize();
    resume();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    canvas.addEventListener('webglcontextlost', onContextLost);

    return () => {
      disposed = true;
      stop();
      window.clearTimeout(resizeTimer);
      window.clearTimeout(scrollTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      releaseResources();
    };
  }, [enabled]);

  return <div aria-hidden="true" className="shader-background">
    {enabled && <canvas ref={canvasRef} className="shader-background__canvas" />}
  </div>;
};

export default ShaderBackground;
