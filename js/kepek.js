// Képek tömörítése a böngészőben, feltöltés előtt
// nagy: kb. 800 px a hosszabbik oldal ; bélyegkép: kb. 160 px

function betolt(fajl) {
  return new Promise((ok, hiba) => {
    const url = URL.createObjectURL(fajl);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); hiba(new Error('A képet nem sikerült beolvasni.')); };
    img.src = url;
  });
}

function atmeretez(img, max, minoseg) {
  const arany = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * arany));
  const h = Math.max(1, Math.round(img.naturalHeight * arany));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // átlátszó PNG -> fehér háttér
  ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', minoseg);
}

// Visszaad: { nagy, belyeg } – mindkettő data:image/jpeg;base64,... szöveg
export async function tomorit(fajl) {
  const img = await betolt(fajl);
  let nagy = atmeretez(img, 800, 0.72);
  if (nagy.length > 850000) nagy = atmeretez(img, 800, 0.5); // biztonsági tartalék a 1 MiB határ alatt
  let belyeg = atmeretez(img, 160, 0.6);
  if (belyeg.length > 55000) belyeg = atmeretez(img, 120, 0.5);
  return { nagy, belyeg };
}
