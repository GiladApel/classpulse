import sharp from 'sharp';

export interface ImageProcessor {
  /** Applies EXIF orientation and downsizes, so stored photos and LLM box coordinates share one frame. */
  normalize(img: Buffer): Promise<Buffer>;
}

export class SharpImageProcessor implements ImageProcessor {
  async normalize(img: Buffer): Promise<Buffer> {
    return sharp(img).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  }
}
