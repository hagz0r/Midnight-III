'use strict';

// Ink, reflected light and the four skin tones of each plate, in story order.
const passengerPalette = [
  ['#13434b', '#ffbe3c', '#ffe4ae', '#eea56b', '#bc543c', '#64293a'],
  ['#254055', '#84dfd9', '#ffedca', '#eeb898', '#b86b64', '#683652'],
  ['#103446', '#1feecc', '#ffe8af', '#edaa6c', '#ca5359', '#692b50'],
  ['#551d47', '#ff4061', '#ffe2b8', '#ffa579', '#dc4652', '#731945'],
  ['#23344e', '#92c3ec', '#f9d5a5', '#d99972', '#ab5451', '#613044'],
  ['#3b3b44', '#e5ddd3', '#fff0d3', '#ffc49e', '#bc6765', '#69374d'],
  ['#282149', '#dd68ff', '#ffe3b5', '#f3a97a', '#d8546e', '#71376a'],
  ['#2d4346', '#ffd477', '#ffe1a3', '#da8855', '#a8493e', '#56243c'],
];

function drawPassenger(canvas, guest, { mirror = false, blink = false, speaking = false } = {}) {
  const g = canvas.getContext('2d');
  const [back, rim, light, skin, blush, shade] = passengerPalette[guest] || passengerPalette[0];
  const ink = '#100f1c';
  const ivory = '#fff8d9';
  const woman = [1, 3, 5, 7].includes(guest);
  const older = [1, 4, 7].includes(guest);
  const narrow = [2, 5, 6].includes(guest);
  const singer = guest === 3;
  const mechanic = guest === 4;
  const dispatch = guest === 7;
  const random = GameMath.rng(guest + 217);

  function line(color, d, width = 2) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke(new Path2D(d));
  }
  function fill(color, d, outline = 0) {
    g.fillStyle = color;
    g.fill(new Path2D(d));
    if (outline) line(ink, d, outline);
  }
  function oval(x, y, rx, ry, color, outline = 0) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    if (outline) {
      g.strokeStyle = ink;
      g.lineWidth = outline;
      g.stroke();
    }
  }
  function glint(x, y, size) {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    fill(ivory, 'M0 -1 L.14 -.13 .7 0 .14 .13 0 1 -.14 .13 -.7 0 -.14 -.13Z');
    g.restore();
  }
  function hatch(d, color, spacing = 5) {
    g.save();
    g.clip(new Path2D(d));
    g.strokeStyle = color;
    g.lineWidth = 1.6;
    g.beginPath();
    for (let x = -60; x < 640; x += spacing) {
      g.moveTo(x, 0);
      g.lineTo(x - 260, 320);
    }
    g.stroke();
    g.restore();
  }
  function background() {
    g.fillStyle = back;
    g.fillRect(0, 0, 320, 320);
    oval(116, 113, 141, 141, rim);
    fill('#110d2055', 'M0 80 L320 134 V146 L0 94Z M0 110 L320 160 V165 L0 117Z');
    fill('#0c1429a8', 'M0 165 L96 182 V250 H244 V153 L302 131 V51 H320 V320 H0Z');
    hatch('M0 0 H320 V320 H187 L244 51Z', '#0a0a2242', 6);
    for (let i = 0; i < 16; i++) {
      const x = random() * 320;
      const y = 50 + random() * 240;
      oval(x, y, 3, 7, '#ffefbd60');
    }
  }
  function shoulders() {
    const coats = ['#ffaf1d', '#19616a', '#181a2b', '#a71636', '#203440', '#191924', '#6150b8', '#138180'];
    fill(coats[guest], 'M-8 344 L12 276 Q19 257 51 245 L110 220 H213 L293 257 Q325 272 341 362Z', 6);
    fill('#090b23a8', 'M176 239 L237 231 L292 257 Q330 277 340 350 H167 L205 290Z');
    fill(ink, 'M44 344 L46 288 L58 323 L99 340Z M289 277 L273 321 L297 342Z');
    line(rim, 'M7 302 L19 269 L68 245', 5);
    fill(shade, 'M125 188 L203 168 L224 231 L179 318 L154 339 L91 249 L120 226Z', 5);
    fill(ink, 'M125 214 L201 187 L207 206 L153 278 L116 241Z');
    fill(skin, 'M109 239 L139 260 L156 291 L163 280 L155 328 L95 253Z');
    fill(blush, 'M211 211 L217 231 L169 298 L185 250Z');

    if (guest === 0) {
      // Folded storm hood, toggle and reflective tape.
      fill('#fcaf1e', 'M43 248 L45 215 Q65 188 104 202 L139 282 L157 317 L152 350 L47 341 L12 289Z', 5);
      fill('#a34c1e', 'M44 214 L85 222 L127 272 L68 241 L44 250Z M24 268 L98 286 L52 295Z');
      line('#ffef91', 'M68 204 L46 216 L46 247 L13 282 M16 297 L87 306', 7);
      fill('#d76b20', 'M145 345 L185 271 L222 201 Q261 198 280 232 L257 253 L218 277 L202 344Z', 6);
      fill('#ffd343', 'M161 318 L195 249 L224 202 L265 214 L245 227 L249 252 L237 235Z');
      line(ink, 'M163 318 L211 254 L272 232 M103 268 L134 313', 4);
      oval(96, 263, 6, 6, ink);
      line(ivory, 'M96 262 Q90 288 110 321', 3);
    } else if (guest === 1) {
      fill('#482536', 'M102 222 L152 259 L199 225 L191 322 H113Z', 4);
      fill('#35908d', 'M40 251 L80 238 L90 211 L145 319 L52 279 L80 267Z', 4);
      fill('#1d515b', 'M160 342 L205 209 L262 244 L232 262 L253 276Z', 5);
      line('#f4bf62', 'M94 248 Q157 357 221 248', 3);
      oval(156, 302, 14, 14, '#f2b460', 3);
      oval(156, 302, 10, 10, ivory);
      line(ink, 'M154 294 L156 302 L162 305', 2);
    } else if (guest === 2) {
      fill('#19192a', 'M37 241 L51 193 L99 202 L148 337 L58 287 L82 274Z', 6);
      fill('#363650', 'M150 345 L194 248 L217 194 L279 180 L266 245 L232 272 L250 284Z', 6);
      fill('#131023', 'M215 242 L236 215 L274 188 L257 238 L173 322Z');
      line(rim, 'M49 238 L54 202 L81 205 M158 338 L221 240 L274 193', 4);
      line('#e1eeef', 'M128 319 L84 227 M170 337 L222 274', 3);
      for (const [x, y] of [[68, 220], [98, 287], [247, 217], [224, 283]]) oval(x, y, 4, 4, ivory, 1);
    } else if (singer) {
      fill(blush, 'M104 226 L165 282 L218 210 L268 246 L201 338 H130 L47 253Z', 4);
      fill(skin, 'M96 229 L140 265 L169 288 L229 229 L249 253 L195 323 L122 313 L62 247Z');
      fill(light, 'M87 249 L134 266 L157 293 L85 268 L55 247Z M173 295 L231 266 L214 281Z');
      line(ink, 'M119 240 Q162 292 211 231', 10);
      line('#ffdb95', 'M118 245 Q167 299 211 236', 3);
      glint(164, 270, 11);
      fill('#d02145', 'M26 256 L61 235 L132 334 H94Z M217 329 L278 241 L302 259 L268 350Z', 4);
      for (let i = 0; i < 24; i++) {
        const y = 255 + random() * 65;
        const x = 33 + random() * 27 + (y - 255) * 0.79;
        oval(x, y, 1.7, 1.7, '#ffdf93');
        oval(324 - x, y, 1.9, 1.9, '#ffa285');
      }
    } else if (mechanic) {
      fill('#a8612e', 'M73 221 L143 258 L215 219 L211 302 L151 338 L90 296Z', 5);
      line('#673033', 'M95 243 L156 278 L203 244 M103 267 L151 298 L185 272', 7);
      fill('#364759', 'M39 245 L40 199 L97 215 L132 338 H94 L54 276 L79 269Z', 5);
      fill('#253046', 'M158 351 L191 261 L226 204 L271 198 L256 254 L221 278 L249 282Z', 6);
      line(rim, 'M49 238 L45 205 L75 214 M232 209 L268 203 L251 223', 5);
      oval(90, 291, 7, 7, '#9e8868', 3);
    } else if (guest === 5) {
      fill('#9c1a31', 'M69 207 L115 220 L170 250 L226 205 L253 233 L230 275 L171 316 L93 280Z', 5);
      fill('#fa3c37', 'M66 233 L75 205 L122 234 L195 257 L134 272 L108 256 L135 276 L79 264Z');
      fill('#d1292c', 'M102 282 L137 271 L183 269 L251 226 L234 276 L186 287 L172 339 L110 328Z', 5);
      fill('#ff6346', 'M133 276 L196 269 L248 230 L226 260 L149 287 L114 311Z');
      line(ink, 'M111 310 Q135 290 186 287 M144 324 L168 296', 4);
      line('#323143', 'M49 246 L79 328 M267 251 L222 332', 19);
      line('#ccaa7a', 'M42 251 L69 323 M259 251 L212 332', 2);
    } else if (guest === 6) {
      fill(ink, 'M98 246 L156 258 L221 223 L225 333 H99Z');
      fill('#9672e7', 'M27 259 L39 216 L81 186 L101 207 L136 341 L92 302 L64 286 L95 282Z', 5);
      fill('#6d4bb9', 'M160 340 L214 206 L260 186 L284 239 L249 272 L265 284Z', 5);
      line('#ff65b1', 'M36 217 L99 273 M174 328 L229 252 L276 222', 6);
      line('#4fcee7', 'M50 232 L73 254 M212 292 L253 266', 3);
    } else {
      fill('#075360', 'M74 207 Q150 289 219 215 L249 258 L172 337 L128 329 L72 253Z', 5);
      fill('#199889', 'M79 217 L96 221 Q128 257 200 267 L163 290 L82 248Z');
      fill('#22b9a5', 'M224 220 Q188 278 101 281 L139 330 L226 265 L236 240Z', 4);
      line('#f9c261', 'M76 241 L142 270 M116 287 Q173 283 229 233 M139 320 L211 265', 4);
      for (let i = 0; i < 5; i++) glint(135 + i * 18, 301 - i * 10, 5);
    }
  }

  function eye(x, y, far) {
    g.save();
    g.translate(x, y);
    g.scale(far ? -0.75 : 1, narrow ? 0.79 : older ? 0.84 : 1);
    const eyeShape = narrow
      ? 'M-21 4 Q-4 -9 22 -6 Q2 9 -21 4Z'
      : 'M-21 4 Q-6 -12 7 -8 L21 -3 Q3 12 -21 4Z';
    fill(shade, 'M-26 4 L-21 -10 L-3 -18 L23 -14 L36 -4 L26 0 L17 10 L-6 10Z');
    fill(blush, 'M-18 -9 Q7 -20 27 -3 L14 -3 L4 1 L-8 -2Z');
    if (singer) fill('#8a2349', 'M-22 4 Q-15 -19 12 -16 L31 -10 L19 3Z');
    line(ink, 'M-20 -6 Q-5 -19 18 -10', 1.8);
    if (!blink) {
      fill(far ? ivory : '#ffebce', eyeShape);
      g.save();
      g.clip(new Path2D(eyeShape));
      const iris = far ? 3 : -5;
      oval(iris, -1, 8.6, 9.5, ink);
      oval(iris, 1, 6, 6, guest === 1 || guest === 4 ? '#6aa89e' : '#9a523a');
      oval(iris, -1.7, 4.8, 6.7, ink);
      oval(iris + (far ? 3 : -3), -3, 2.4, 2.35, '#fff');
      g.restore();
      fill(ink, 'M-22 6 Q-9 -15 7 -10 L26 -4 L16 -1 Q0 -11 -22 6Z');
      line(ink, 'M-19 4 Q-6 11 14 2', 1.8);
      if (woman) fill(ink, 'M-23 6 Q-5 -17 10 -11 L20 -8 L32 -13 L23 -4 L30 -6 L16 1 Q2 -13 -23 6Z');
    } else line(ink, 'M-20 1 Q0 10 24 -1', 4);
    line(shade, 'M-16 11 Q-7 16 6 13', 1.8);
    if (older) {
      line(ink, 'M-18 10 Q-10 21 9 14 M17 6 L28 8 M17 10 L27 15', 1.45);
      line(skin, 'M-8 19 L6 18', 2);
    }
    const brow = guest === 1 ? '#645064' : mechanic ? '#594552' : ink;
    if (woman) fill(brow, 'M-25 -18 L-22 -23 Q0 -36 11 -29 L32 -18 L12 -24 L-12 -20Z');
    else if (guest === 0) fill(brow, 'M-29 -22 L-11 -29 L6 -29 L29 -18 L6 -22 L-15 -18 L-25 -16Z');
    else fill(brow, 'M-29 -18 L-11 -23 L16 -31 L35 -22 L11 -22 L-20 -11Z');
    if (guest === 2 && !far) line(skin, 'M4 -32 L8 -17 M8 -33 L12 -17', 2.2);
    g.restore();
  }

  function face() {
    const contour = mechanic
      ? 'M79 127 L91 81 L166 47 L229 91 L234 166 L221 208 L170 250 L119 254 L91 225 L85 187 L79 165 L83 150Z'
      : older
        ? 'M84 115 Q86 57 160 56 Q236 58 230 147 L222 189 Q205 225 158 246 L127 246 Q105 235 95 215 L89 190 L83 165 L86 149Z'
        : woman
          ? 'M83 112 Q95 54 170 58 Q240 65 230 153 L218 190 Q200 221 146 245 L129 245 Q104 230 96 206 L88 180 L84 159 L86 144Z'
          : 'M83 108 L111 65 L183 52 L232 102 L227 165 L216 201 L157 247 L126 247 L96 218 L88 184 L82 161 L86 145Z';
    fill(shade, contour, 6);
    g.save();
    g.clip(new Path2D(contour));
    fill(blush, 'M64 49 H197 L215 105 L195 123 L160 149 L204 156 L178 185 L184 199 L164 229 L140 250 L90 238 L65 165Z');
    fill(skin, 'M52 51 H153 L179 94 L156 127 L142 135 L136 157 L145 180 L163 192 L173 208 L143 242 L102 237 L101 205 L86 188 L59 161Z');
    fill(light, 'M91 96 L140 74 L148 107 L133 123 L123 112 L100 112 L83 130Z');
    fill(light, 'M78 154 L104 157 L123 170 L103 184 L97 207 L83 182Z');
    fill(light, 'M115 188 L132 188 L143 192 L145 199 L111 204Z M119 225 L147 222 L146 236 L127 239Z');
    fill(skin, 'M155 156 L183 151 L202 154 L175 178 L163 186Z');
    fill(light, 'M159 157 L186 154 L163 165Z');
    fill(shade, 'M67 125 L97 112 L126 123 L131 139 L119 137 L102 146 L71 140Z');
    fill(blush, 'M135 130 L145 135 L149 164 L155 181 L137 189 L121 182 L132 173Z');
    fill(light, 'M132 137 L140 148 L135 169 L125 179 L116 176 L127 163Z');
    fill(shade, 'M114 177 L126 181 L136 180 L146 174 L155 179 L151 184 L132 188 L124 184Z');
    line(ink, 'M130 148 L126 164 L115 175 L119 181 M135 183 L142 180 L146 181', 2.3);
    line(ink, 'M150 175 Q157 178 151 184', 1.75);
    fill(ink, 'M209 123 L236 110 L225 186 L183 219 L211 176 L196 168 L216 148Z');
    hatch('M165 181 L205 158 L194 190 L167 200Z M162 226 L193 214 L148 245Z', '#421b3488', 4);
    line(rim, 'M87 128 L92 104 L115 86 M88 162 L95 188 L104 212', 3.4);
    if (older) {
      line(shade, 'M104 100 Q130 94 160 96 M114 106 L145 103 M137 121 L134 130 M155 182 Q172 185 178 210 M113 183 Q101 191 103 209', 2);
      line(light, 'M154 185 L165 193 L169 204 M101 195 L100 204', 2);
      line(shade, 'M108 214 L111 220 M161 220 L158 230 M109 225 L124 241', 1.7);
    }
    if (guest === 0) {
      for (let i = 0; i < 17; i++) {
        const x = (i % 2 ? 99 : 160) + random() * 25;
        oval(x, 158 + random() * 13, random() + 0.6, 1.1, '#914433');
      }
    }
    eye(110, 142, true);
    eye(180, 139, false);

    const lip = singer ? '#ad0636' : dispatch ? '#882134' : woman ? '#a33645' : shade;
    if (woman) {
      fill(lip, 'M109 203 L125 196 L132 198 L141 195 L167 200 L155 209 L141 214 L125 213Z');
      fill(singer ? '#ff3340' : '#df665a', 'M115 204 L128 205 L158 202 L142 213 L126 211Z');
      line('#ffceb2', 'M129 209 L137 209', 2);
    } else fill(blush, 'M109 203 L127 199 L161 201 L146 211 L127 212Z');
    if (speaking) {
      fill(ink, 'M109 203 Q129 194 165 201 Q137 221 109 203Z');
      fill(ivory, 'M116 202 Q128 198 157 201 L145 204 H124Z');
    } else if (guest === 0 || singer || dispatch || guest === 6) {
      line(ink, 'M111 202 Q134 210 166 198', 2.8);
      line(shade, 'M164 195 L169 200', 1.8);
    } else line(ink, 'M110 205 L127 202 L140 203 L162 202 L165 205', 2.8);
    fill(shade, 'M124 216 L148 215 L138 220Z');
    if (singer) oval(191, 170, 2.6, 2.6, ink);
    if (guest === 2) {
      fill('#f4d0a4', 'M175 178 L199 165 L204 174 L180 186Z', 1.5);
      line('#aa6544', 'M183 175 L187 181 M193 169 L197 176', 1.4);
    }
    g.restore();
    fill(blush, 'M217 146 Q241 122 248 145 L242 168 Q233 188 214 183 L210 177Z', 3.5);
    fill(shade, 'M220 152 L231 141 Q246 135 238 154 L234 149 L226 154 L231 161 L222 174 L216 172Z');
    line(ink, 'M220 152 L232 142 L238 144 M229 158 L224 166', 2.6);
    line(skin, 'M237 166 L228 177 L220 177', 3);
  }

  function curls() {
    // Uneven coils and a few wet strands catching the streetlights.
    const mass = 'M81 148 Q45 141 61 113 Q42 92 65 79 Q49 54 88 47 Q77 23 116 29 Q133 3 165 27 Q188 5 212 36 Q239 28 241 55 Q270 56 258 94 Q276 115 243 144 L233 136 L222 144 L212 164 L205 126 Q183 122 184 96 L172 82 Q163 106 151 100 Q140 127 119 111 Q135 110 129 94 Q85 122 101 129 Q86 134 88 109Z';
    fill(ink, mass, 4);
    fill('#583033', 'M62 88 Q60 69 84 70 Q73 51 98 50 Q93 22 123 38 Q108 44 112 56 Q85 54 96 79 Q74 67 62 88Z');
    fill('#482332', 'M118 75 Q105 41 140 38 Q160 17 173 51 Q149 38 144 54 Q120 47 118 75 M147 86 Q167 51 185 70 Q209 77 191 99 Q196 76 172 82 Q167 91 147 86Z');
    fill('#462936', 'M188 55 Q190 33 209 48 Q228 31 237 64 Q260 70 245 97 Q246 77 226 80 Q227 57 202 63Z');
    line('#b3623f', 'M68 90 Q75 74 87 84 M89 57 Q96 49 103 58 M116 40 Q128 19 145 38 M147 57 Q167 44 176 64 M183 35 Q201 22 209 48', 3.2);
    line(rim, 'M61 81 Q56 50 89 47 M84 45 Q85 20 115 31 M125 25 Q141 11 157 23 M67 72 Q77 62 80 66', 4);
    line(ink, 'M128 86 Q137 105 109 118 M91 86 Q69 125 82 141 M191 76 Q193 112 165 108 M220 58 Q254 45 259 71', 3);
    line('#f4ae4f', 'M248 109 L234 140', 6);
    line('#ffede0', 'M249 105 L247 114', 5);
  }
  function watchmaker() {
    fill('#7c8294', 'M87 129 Q58 113 68 78 Q68 31 142 30 Q204 4 238 74 Q257 109 239 138 L224 145 L214 168 L200 109 L179 77 Q147 103 110 99 L92 95Z', 5);
    fill('#d7d1ca', 'M77 106 Q54 55 105 37 Q118 22 183 30 Q225 32 240 86 L216 77 L222 87 L189 58 Q174 91 113 95 L124 78 L87 100 L90 89Z');
    fill(ivory, 'M78 83 Q76 44 125 40 L106 53 Q151 26 191 42 Q149 40 122 68 L137 50Z M161 70 L191 44 L179 69 L147 85Z');
    fill('#a6b0bd', 'M203 74 L234 95 L228 86 L242 101 L232 129 L209 95 L225 128Z');
    line('#524961', 'M79 119 Q84 88 127 63 M139 91 Q185 76 189 53 M190 65 Q196 92 221 103 M211 93 L228 120', 2.4);
    line(rim, 'M74 97 Q54 42 129 32 M145 30 L174 26', 4);
    line(ink, 'M85 71 Q86 24 168 17 M213 46 Q249 56 247 97', 2);
    for (const [x, y, radius] of [[109, 146, 23], [181, 143, 28]]) {
      oval(x, y, radius, 27, '#65bec62f', 5);
      line('#c4b989', 'M' + (x - radius + 1) + ' ' + (y + 6) + 'q5 24 29 19', 1.8);
      line('#effff488', 'M' + (x - 3) + ' ' + (y - 24) + 'l-15 25', 4);
    }
    line(ink, 'M132 142 Q141 134 153 141 M207 136 L237 132', 5);
    oval(221, 182, 5, 6, '#ffd970', 2);
    glint(162, 124, 9);
  }
  function courier() {
    fill(ink, 'M78 128 L74 87 L112 63 L196 42 Q264 41 245 134 L228 137 L211 165 L201 105 L174 86 L129 111 L138 84 L91 120Z', 4);
    fill('#452942', 'M213 81 L248 82 L239 129 L224 135 L215 126Z');
    line('#a17182', 'M222 107 L251 95 M225 113 L251 101', 2.1);
    fill('#aaa5bc', 'M57 130 L68 106 L53 115 Q77 54 153 30 L137 27 Q195 8 220 40 L239 35 L231 45 Q262 32 262 73 L237 56 L244 75 L220 65 L215 99 L204 85 L192 120 L189 82 Q169 105 126 116 L143 93 Q113 118 71 125 L88 105Z', 5);
    fill('#fff1da', 'M63 105 Q100 39 166 32 L152 27 Q187 17 211 40 Q197 62 167 78 L179 62 L118 105 L129 89 L79 116 L91 93Z M212 42 Q251 31 257 62 L232 49 L236 62Z');
    fill('#d5fff2', 'M91 76 L147 44 L135 58 L193 33 L162 55 L103 88 L115 74Z');
    fill('#666181', 'M139 112 L187 68 L175 87Z M199 89 L211 51 L216 74 L209 78 L205 67Z');
    line(ink, 'M70 123 Q100 80 159 56 M161 99 L186 75 M188 91 L200 66', 2.1);
    line(rim, 'M56 115 Q91 50 138 38 M174 24 L189 25', 3);
    oval(224, 185, 7, 10, ink, 2);
    line(rim, 'M222 178 Q234 181 225 193', 3);
  }
  function cabaret() {
    fill(ink, 'M73 144 Q36 117 67 74 Q69 23 133 36 Q179 -8 238 49 Q277 65 245 143 L226 159 L216 139 L217 104 L191 71 Q161 110 103 94 Q75 100 89 134Z', 5);
    fill('#5a1b36', 'M72 106 Q59 61 124 61 Q151 8 214 36 L174 35 Q132 75 110 71 Q85 71 72 106 M191 54 Q229 32 252 80 L227 64 Q243 91 230 115 Q230 83 191 54');
    fill('#9c2040', 'M91 83 Q142 94 181 52 Q157 100 91 83 M86 49 Q110 36 124 45 L102 52Z');
    line('#fc6654', 'M65 100 Q67 66 100 59 M130 52 Q149 18 201 29 M140 83 Q153 79 168 65', 3.5);
    fill(ink, 'M204 79 C198 129 247 109 207 161 Q254 131 224 104Z M80 128 Q58 148 76 184 Q51 164 80 128');
    line('#81314e', 'M251 132 Q236 161 254 180 Q271 206 246 230 M72 154 Q51 187 73 207 Q85 219 67 232', 4);
    for (let i = 0; i < 7; i++) oval(224 + i * 2.5, 70 + i * 7, 4, 4, '#ffd575', 1);
    glint(230, 82, 15);
    glint(240, 110, 8);
    oval(222, 179, 6, 6, '#ffe888', 2);
    line('#ffce74', 'M223 183 L225 198', 3);
    fill('#ff6e69', 'M225 193 L235 211 L225 224 L215 212Z', 3);
    glint(222, 206, 12);
    glint(71, 278, 9);
    glint(260, 302, 11);
  }
  function radioTech() {
    fill('#736170', 'M71 99 L78 150 L88 137 L97 101Z M186 92 L213 169 L230 135 L245 140 L249 88Z', 4);
    line('#d5b9ab', 'M210 114 L216 141 M220 117 L222 129 M80 107 L83 135', 3);
    fill('#7b2c3b', 'M67 93 Q45 14 140 19 Q223 -5 241 51 L251 90Z', 5);
    fill('#b5413e', 'M65 78 Q63 30 134 24 L115 39 L186 26 L174 42 L217 31 L207 48 L230 52 L184 62Z');
    line('#441d37', 'M78 72 L101 36 M133 71 L164 27 M199 75 L223 44', 4);
    fill('#8f3040', 'M59 74 Q136 45 249 71 L256 103 Q170 89 67 111Z', 5);
    for (let x = 70; x < 249; x += 8) {
      const curve = ((x - 159) / 88) ** 2;
      const y = 63 + 11 * curve;
      const depth = 26 - (x - 159) * 0.05;
      line(x < 145 ? '#e15a48' : '#532139', 'M' + x + ' ' + y + 'l4 ' + depth, 3.3);
    }
    line(rim, 'M66 74 Q49 29 126 20 M62 79 L69 108 L98 100', 4);
    fill('#c4b1a5', 'M131 191 Q143 183 159 187 Q173 190 185 218 L164 213 L168 219 L131 204 L106 217 L108 212 L92 217 Q99 187 119 188Z', 4);
    fill('#694f60', 'M132 200 L161 204 L144 195 L171 205 L165 193 L183 218 L168 213 L156 214Z');
    line('#fff0ce', 'M103 205 L115 193 M113 204 L124 193 M143 190 L151 197', 3);
    fill('#9f8990', 'M104 224 L118 237 L127 232 L135 236 L151 230 L157 235 L203 202 L194 229 L161 251 L116 254Z');
    hatch('M99 219 L121 230 L167 227 L199 212 L187 240 L153 252 H115Z', '#2a1d37', 5);
  }
  function filmmaker() {
    fill(ink, 'M51 235 L54 123 Q46 35 135 26 Q243 5 251 109 L268 229 L208 235 L202 225 L215 148 L208 99 L177 104 L173 78 L169 105 L118 106 L124 80 L110 106 L87 110 L87 166 L101 225 L78 237Z', 5);
    fill('#3f3549', 'M58 144 Q41 42 128 35 Q87 49 75 113 L69 101Z M95 96 Q96 53 130 44 L103 96Z M117 93 L135 41 L128 94 L136 72 L135 94Z');
    fill('#453348', 'M152 38 Q210 28 234 95 L218 78 L222 130 L207 72 L204 94 L191 60 L190 83Z M229 143 L245 112 L256 218 L249 185 L250 224 L234 190 L235 211Z');
    line('#7e6a80', 'M75 76 L114 63 M123 62 L157 60 M170 60 L195 63 M229 97 L245 106 M64 174 L69 202', 3);
    line(rim, 'M52 175 L54 115 Q50 48 103 35 M118 32 L143 28', 3.6);
    line(ink, 'M99 75 L90 138 M217 128 Q207 204 199 233 M244 107 Q249 170 277 226', 2);
  }
  function turntablist() {
    fill(ink, 'M73 117 L66 84 L172 34 Q256 24 243 132 L222 145 L212 171 L201 93 Q143 81 110 90Z', 5);
    fill('#ca255c', 'M60 129 L66 91 L42 96 L89 62 L58 63 L116 33 L99 25 L158 20 L186 3 L179 19 L223 9 L208 27 L263 36 L233 47 L266 73 L242 68 L253 121 L222 85 L212 103 L190 75 L175 120 L168 87 L139 117 L145 83 L99 124 L108 88Z', 5);
    fill('#ff565d', 'M52 90 L105 54 L76 59 L147 27 L133 24 L182 14 L172 35 L213 20 L188 38 L233 36 L221 48 L247 69 L207 54 L217 85 L193 57 L180 96 L178 60 L146 108 L156 69 L110 108 L125 68Z');
    fill('#ffc370', 'M82 81 L155 32 L133 54 L169 31 L156 53 L169 49 L137 77 L150 54 L105 92 L119 65Z M190 49 L213 39 L205 45 L220 56Z');
    line('#ff9dd2', 'M63 58 L122 35 M125 27 L175 9 M68 122 L76 91', 4);
    line(ink, 'M80 113 L56 137 M95 115 L75 126 M181 108 L187 128 M203 27 L245 16', 2);
    line(ink, 'M65 146 Q37 23 158 24 Q278 17 258 153', 18);
    line('#9a92b1', 'M59 135 Q48 26 156 20 Q257 8 265 134', 4);
    oval(68, 153, 17, 35, '#2b2640', 5);
    line('#ed65ec', 'M57 134 L56 163 L64 177', 4);
    oval(239, 154, 30, 43, '#1b1b2c', 5);
    oval(248, 154, 27, 38, '#67588a', 5);
    oval(250, 154, 20, 29, '#27223f', 3);
    oval(250, 154, 14, 21, '#64e2ed');
    oval(250, 154, 10, 17, '#2a2847');
    line('#ec77f6', 'M241 191 Q224 256 260 271 L264 326', 4);
    line('#ffb3da', 'M246 126 Q273 138 262 165', 3);
  }
  function operator() {
    fill(ink, 'M71 147 Q34 55 116 33 Q153 4 199 31 Q267 39 249 140 L230 133 L214 158 Q224 105 162 74 L128 60 Q112 106 83 112Z', 5);
    fill('#48243b', 'M69 118 Q55 65 113 43 Q96 53 88 87 L114 60 Q102 96 76 104Z M126 41 Q177 5 216 55 L194 47 Q229 61 241 101 Q208 70 171 66Z');
    fill('#6d3d4c', 'M130 42 Q186 38 211 69 Q176 55 130 42 M85 92 L106 52 L97 81Z');
    line('#b3897c', 'M135 50 Q191 56 220 98 M127 56 Q147 70 186 78 M112 38 Q90 47 80 68', 2.4);
    line(rim, 'M67 122 Q45 62 112 33 M140 25 Q169 13 193 28', 3.5);
    for (const [x, y] of [[82, 184], [225, 180]]) {
      oval(x, y, 6, 6, '#fbca61', 2.5);
      fill('#ffbd5b', 'M' + x + ' ' + y + 'l13 24 -13 21 -13 -21Z', 3);
      oval(x, y + 24, 8, 12, '#098783', 1.6);
      oval(x - 2, y + 22, 4, 7, '#63ffdd');
      glint(x - 4, y + 18, 5);
    }
  }

  g.save();
  g.setTransform(canvas.width / 320, 0, 0, canvas.height / 320, 0, 0);
  g.clearRect(0, 0, 320, 320);
  g.lineJoin = g.lineCap = 'round';
  if (!mirror) background();
  if (woman && !mirror) {
    g.translate(320, 0);
    g.scale(-1, 1);
  }
  if (singer) {
    fill(ink, 'M64 87 Q31 143 54 163 Q8 190 39 231 Q4 261 78 271 L254 271 Q316 256 266 215 Q286 189 249 151 L235 81Z');
    fill('#771e3f', 'M47 186 Q21 229 68 241 Q49 228 47 186 M250 145 Q293 190 253 217 Q278 190 250 145');
  }
  if (dispatch) oval(217, 79, 56, 55, ink);
  shoulders();
  g.translate(157, 157);
  g.rotate([-0.07, 0.07, -0.035, -0.1, 0.045, 0.04, -0.045, 0.065][guest] || 0);
  g.scale(older ? 1.06 : narrow ? 0.96 : 1, 1);
  g.translate(-157, -157);
  face();
  const hair = [curls, watchmaker, courier, cabaret, radioTech, filmmaker, turntablist, operator];
  (hair[guest] || curls)();
  g.restore();
}
