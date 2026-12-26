const MAX_SIDE = 1600;

// Phone photos are often 5 to 10 MB. A smaller copy goes through on a weak network.
export async function shrinkPhoto(file) {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const small = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    return small ? new File([small], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file; // the server checks it and says what is wrong
  }
}
