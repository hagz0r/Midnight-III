'use strict';

function uploadTextures(gl) {
  const { rng } = GameMath;
  function texSetup(id, w, h, data) {
    gl.activeTexture(gl.TEXTURE0 + id);
    let texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (data instanceof Uint8Array)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  let random = rng(821);
  texSetup(
    0,
    256,
    256,
    Uint8Array.from({ length: 256 * 256 * 4 }, () => random() * 256),
  );
  function spruce() {
    const pic = document.createElement('canvas');
    pic.width = 512;
    pic.height = 1024;
    let ctx = pic.getContext('2d'),
      r = rng(7374);
    function line(x, y, u, v, w, c) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    line(256, 1019, 256, 85, 16, '#352f32');
    for (let k = 0; k < 49; k++) {
      let a = 1 - k / 50,
        y = a * 838 + 26,
        w = (a * 0.87 + 0.13) * 211;
      for (let j = 0; j < 7; j++) {
        let dx = w * (j % 2 ? -1 : 1) * (0.2 + r() * 0.845),
          dy = w * 0.56 * (r() * 0.7 + 0.57);
        let c = 35 + r() * 48;
        for (let i = 0; i < 23; i++) {
          let t = i / 23,
            X = 256 + t * dx,
            Y = y + dy * (t * 1.6 - t * t * 0.74),
            h = (1 - t * 0.76) * w * 0.24;
          line(X, Y, X + dx * 0.11, Y + dy * 0.035, h * 0.6 + 2, '#18262b');
          for (let q = 0; q < 6; q++) {
            let v = X + (r() - 0.5) * h * 1.28,
              u = Y + r() * h;
            line(X, Y, v, u, 1 + r() * 5, '#24373c');
          }
          let v = c + 80 + r() * 57;
          line(
            X,
            Y - h * 0.14,
            X + dx * 0.13,
            Y - h * (0.28 + r() * 0.4),
            3 + r() * h * 0.53,
            'rgb(' + [v * 0.88, v * 0.95, v] + ')',
          );
        }
      }
    }
    texSetup(1, 512, 1024, pic);
    for (let axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  }
  spruce();
  function alphabet() {
    let bytes = atob(signAtlasRLE),
      data = new Uint8Array(4096 * 1024),
      p = 0;
    for (let i = 0; i < bytes.length; i += 2) {
      let n = bytes.charCodeAt(i + 1);
      data.fill(bytes.charCodeAt(i), p, p + n);
      p += n;
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 4096, 1024, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }
  alphabet();
}
