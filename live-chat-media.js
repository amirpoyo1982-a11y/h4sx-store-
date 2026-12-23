/* Shared, size-limited image preparation for H4SX live chat. */
(() => {
  if (window.H4SXLiveChatMedia) return;

  async function compressImage(file) {
    if (!file || !/^image\/(png|jpe?g|webp|gif)$/i.test(file.type || '')) {
      throw new Error('Pilih fail gambar JPG, PNG, WebP atau GIF.');
    }
    if (file.size > 8 * 1024 * 1024) throw new Error('Gambar asal terlalu besar. Had 8 MB.');

    let image;
    let objectUrl = '';
    try {
      if ('createImageBitmap' in window) {
        image = await createImageBitmap(file);
      } else {
        objectUrl = URL.createObjectURL(file);
        image = await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('Gambar tak dapat dibuka.'));
          img.src = objectUrl;
        });
      }

      const scale = Math.min(1, 960 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Browser tak dapat memproses gambar ini.');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

      let result = canvas.toDataURL('image/jpeg', 0.68);
      if (result.length > 420000) result = canvas.toDataURL('image/jpeg', 0.5);
      if (result.length > 520000) throw new Error('Gambar masih terlalu besar selepas dikecilkan. Cuba gambar lain.');
      return result;
    } finally {
      image?.close?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  window.H4SXLiveChatMedia = { compressImage };
})();
