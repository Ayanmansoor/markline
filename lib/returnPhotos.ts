// Photo rules for return requests. Pure functions only: the browser checks count, size and
// type before upload; the server checks the same and also reads the file's first bytes.

export const RETURN_PHOTOS_MIN = 2;
export const RETURN_PHOTOS_MAX = 5;
export const RETURN_PHOTO_MAX_BYTES = 5 * 1024 * 1024; // 5 MB each
export const RETURN_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
// The whole multipart request may not be larger than this. Vercel refuses request bodies over
// about 4.5 MB, so the browser shrinks photos (lib/shrinkPhoto.ts) to fit under 4 MB in total.
export const RETURN_REQUEST_MAX_BYTES = 4 * 1024 * 1024;

export type ReturnPhotoType = (typeof RETURN_PHOTO_TYPES)[number];

export interface PhotoMeta {
    name?: string;
    type: string;
    size: number;
}

export interface PhotoCheck {
    ok: boolean;
    errors: string[];
}

function label(file: PhotoMeta, index: number): string {
    return file.name ? `"${file.name}"` : `Photo ${index + 1}`;
}

export function isAllowedPhotoType(type: unknown): type is ReturnPhotoType {
    return (RETURN_PHOTO_TYPES as readonly string[]).includes(String(type || '').toLowerCase());
}

// Problem with one file (type or size), or null when it is fine.
export function checkPhotoFile(file: PhotoMeta, index = 0): string | null {
    if (!isAllowedPhotoType(file.type)) {
        return `${label(file, index)} is not a JPG, PNG or WEBP image.`;
    }
    if (!Number.isFinite(file.size) || file.size <= 0) {
        return `${label(file, index)} is empty.`;
    }
    if (file.size > RETURN_PHOTO_MAX_BYTES) {
        return `${label(file, index)} is larger than 5 MB.`;
    }
    return null;
}

// Count, type and size rules for the full list of photos.
export function checkPhotoList(files: PhotoMeta[]): PhotoCheck {
    const errors: string[] = [];
    if (files.length < RETURN_PHOTOS_MIN) {
        errors.push(`Please add at least ${RETURN_PHOTOS_MIN} photos.`);
    }
    if (files.length > RETURN_PHOTOS_MAX) {
        errors.push(`Please add no more than ${RETURN_PHOTOS_MAX} photos.`);
    }
    files.forEach((file, i) => {
        const problem = checkPhotoFile(file, i);
        if (problem) errors.push(problem);
    });
    return { ok: errors.length === 0, errors };
}

// The image type from the file's first bytes, or null when it is none of the allowed types.
export function sniffImageType(bytes: Uint8Array): ReturnPhotoType | null {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return 'image/jpeg';
    }
    if (
        bytes.length >= 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
    ) {
        return 'image/png';
    }
    if (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 // WEBP
    ) {
        return 'image/webp';
    }
    return null;
}

export interface ServerPhoto extends PhotoMeta {
    bytes: Uint8Array;
}

// Server check: the list rules, then each file's real content must match its declared type.
export function validateServerPhotos(files: ServerPhoto[]): PhotoCheck {
    const listCheck = checkPhotoList(files);
    if (!listCheck.ok) return listCheck;

    const errors: string[] = [];
    files.forEach((file, i) => {
        const actual = sniffImageType(file.bytes);
        if (!actual) {
            errors.push(`${label(file, i)} is not a valid JPG, PNG or WEBP image.`);
        } else if (actual !== String(file.type).toLowerCase()) {
            errors.push(`${label(file, i)} does not match its file type.`);
        } else if (file.bytes.length !== file.size) {
            errors.push(`${label(file, i)} could not be read completely.`);
        }
    });
    return { ok: errors.length === 0, errors };
}
