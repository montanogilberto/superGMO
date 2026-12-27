import { paintPixels, type PaintKind } from './textures';

const worker = globalThis as unknown as { onmessage: (e: MessageEvent<{ kind: PaintKind; size: number }>) => void; postMessage(data: Uint8Array, transfer: Transferable[]): void };
worker.onmessage = ({ data: { kind, size } }) => { const pixels = paintPixels(kind, size); worker.postMessage(pixels, [pixels.buffer]); };
