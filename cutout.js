export const MAX_PHOTO_SIDE = 1200;

export async function decodePhoto(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function removeBackground(original, tolerance = 54) {
  const { width, height, data } = original;
  const pixels = width * height;
  const output = new ImageData(new Uint8ClampedArray(data), width, height);
  const queue = new Int32Array(pixels);
  const seen = new Uint8Array(pixels);
  const colors = [];
  const channelMedian = (list, offset) => list.map(index => data[index * 4 + offset]).sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const step = Math.max(1, Math.round(Math.min(width, height) / 100));
  const edges = [[], [], [], []];
  for (let x = 0; x < width; x += step) {
    edges[0].push(x);
    edges[1].push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += step) {
    edges[2].push(y * width);
    edges[3].push(y * width + width - 1);
  }
  for (const edge of edges) colors.push([0, 1, 2].map(channel => channelMedian(edge, channel)));
  let head = 0;
  let tail = 0;
  const limit = tolerance * tolerance;
  function enqueue(index) {
    if (seen[index]) return;
    seen[index] = 1;
    const p = index * 4;
    const matches = data[p + 3] < 12 || colors.some(([red, green, blue]) => {
      const r = data[p] - red;
      const g = data[p + 1] - green;
      const b = data[p + 2] - blue;
      return r * r + g * g + b * b <= limit;
    });
    if (matches) queue[tail++] = index;
  }
  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  while (head < tail) {
    const index = queue[head++];
    output.data[index * 4 + 3] = 0;
    const x = index % width;
    if (x > 0) enqueue(index - 1);
    if (x + 1 < width) enqueue(index + 1);
    if (index >= width) enqueue(index - width);
    if (index + width < pixels) enqueue(index + width);
  }
  if (!tail || !output.data.some((value, index) => index % 4 === 3 && value > 32)) {
    throw new Error("Couldn’t separate the product. Try a photo against a plain, contrasting background or use the Erase brush.");
  }
  return output;
}

export function encodePhoto(image, type) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").putImageData(image, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error("The photo couldn’t be saved."));
  }, type, .9));
}

export function brush(image, original, x, y, radius, restore) {
  for (let row = Math.max(0, y - radius); row <= Math.min(image.height - 1, y + radius); row++) {
    for (let column = Math.max(0, x - radius); column <= Math.min(image.width - 1, x + radius); column++) {
      if ((row - y) ** 2 + (column - x) ** 2 > radius ** 2) continue;
      const p = (row * image.width + column) * 4;
      if (restore) image.data.set(original.data.subarray(p, p + 4), p);
      else image.data[p + 3] = 0;
    }
  }
}
