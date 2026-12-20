// True AR mode (WebXR immersive-ar, i.e. ARCore on Android Chrome).
// The camera image is read through the WebXR Raw Camera Access API ("camera-access"),
// so the same colour hit detection works. If the phone does not grant camera access,
// the game falls back to the normal camera mode.

export async function xrSupported() {
  try {
    return !!(window.isSecureContext && navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar')));
  } catch {
    return false;
  }
}

const VS = `attribute vec2 p; varying vec2 uv; uniform float frac;
void main(){ uv = 0.5 + p * 0.5 * frac; gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision mediump float; varying vec2 uv; uniform sampler2D tex;
void main(){ gl_FragColor = texture2D(tex, uv); }`;

/** Draws the centre of the XR camera texture into a tiny framebuffer and reads it back. */
class XRSampler {
  constructor(gl, size = 40) {
    this.gl = gl; this.size = size;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    this.prog = prog;
    this.locP = gl.getAttribLocation(prog, 'p');
    this.locFrac = gl.getUniformLocation(prog, 'frac');
    this.locTex = gl.getUniformLocation(prog, 'tex');
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    this.out = new Uint8Array(size * size * 4);
  }
  sample(camTex, frac = 0.14) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.size, this.size);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(this.locP);
    gl.vertexAttribPointer(this.locP, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, camTex);
    gl.uniform1i(this.locTex, 0);
    gl.uniform1f(this.locFrac, frac);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.readPixels(0, 0, this.size, this.size, gl.RGBA, gl.UNSIGNED_BYTE, this.out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.out;
  }
}

/**
 * Starts an immersive-ar session. onSample(pixels) is called each frame with the
 * crosshair area of the camera. Resolves { session, hasCamera() }.
 */
export async function startXR(fx, overlayRoot, onSample, onEnd) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    optionalFeatures: ['dom-overlay', 'camera-access', 'local'],
    domOverlay: { root: overlayRoot },
  });
  const r = fx.renderer;
  r.xr.enabled = true;
  r.xr.setReferenceSpaceType('local');
  await r.xr.setSession(session);
  const gl = r.getContext();
  let binding = null;
  try { binding = new XRWebGLBinding(session, gl); } catch { binding = null; }
  const sampler = new XRSampler(gl);
  let camSeen = false, frames = 0;
  fx.xrFrameHook = frame => {
    frames++;
    if (!binding) return;
    const ref = r.xr.getReferenceSpace();
    const pose = ref && frame.getViewerPose(ref);
    const view = pose && pose.views[0];
    if (!view || !view.camera) return;
    try {
      const tex = binding.getCameraImage(view.camera);
      if (tex) {
        camSeen = true;
        const px = sampler.sample(tex);
        r.resetState();
        onSample(px);
      }
    } catch { r.resetState(); }
  };
  // The overlay buttons should not also count as an AR "select" tap.
  overlayRoot.addEventListener('beforexrselect', e => e.preventDefault());
  session.addEventListener('end', () => {
    fx.xrFrameHook = null;
    r.xr.enabled = false;
    fx.resize();
    onEnd && onEnd();
  });
  return { session, hasCamera: () => camSeen, frames: () => frames };
}
