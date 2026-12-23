// Browser only. Makes a photo small enough to send: the website runs on Vercel, which refuses
// request bodies over about 4.5 MB, so 2–5 phone photos must be shrunk before upload.
// Returns a JPEG File. If the browser cannot read the image, the original file is returned
// unchanged and the server's own checks decide.

const STEPS = [
    { maxSide: 1600, quality: 0.82 },
    { maxSide: 1280, quality: 0.72 },
    { maxSide: 1024, quality: 0.65 },
] as const;

// Aim for each photo to be at most this size, so 5 photos stay under the request limit.
export const SHRUNK_PHOTO_TARGET_BYTES = 750 * 1024;

function loadImage(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('cannot read image')); };
        img.src = url;
    });
}

function toJpeg(img: HTMLImageElement, maxSide: number, quality: number): Promise<Blob | null> {
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.resolve(null);
    ctx.fillStyle = '#ffffff'; // PNGs with transparency get a white background in JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
}

export async function shrinkPhoto(file: File): Promise<File> {
    let img: HTMLImageElement;
    try {
        img = await loadImage(file);
    } catch {
        return file;
    }
    let best: Blob | null = null;
    for (const step of STEPS) {
        const blob = await toJpeg(img, step.maxSide, step.quality);
        if (!blob) break;
        best = blob;
        if (blob.size <= SHRUNK_PHOTO_TARGET_BYTES) break;
    }
    if (!best || best.size >= file.size) return file;
    const base = (file.name || 'photo').replace(/\.[^.]+$/, '');
    return new File([best], `${base}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
}
