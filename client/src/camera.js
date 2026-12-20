// Fallback camera mode: the phone's back camera (or a PC webcam) as the game background.

export async function startCamera(video) {
  if (!window.isSecureContext) {
    const e = new Error('insecure');
    e.code = 'insecure';
    throw e;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    const e = new Error('unsupported');
    e.code = 'unsupported';
    throw e;
  }
  const tries = [
    { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
    { video: true, audio: false },
  ];
  let lastErr;
  for (const c of tries) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(c);
      video.srcObject = stream;
      await video.play().catch(() => {});
      return stream;
    } catch (e) {
      lastErr = e;
      if (e.name === 'NotAllowedError') break;
    }
  }
  const e = new Error(lastErr?.message || 'camera');
  e.code = lastErr?.name === 'NotAllowedError' ? 'denied' : 'nocam';
  throw e;
}

export function stopCamera(video) {
  const s = video.srcObject;
  if (s) s.getTracks().forEach(t => t.stop());
  video.srcObject = null;
}
