import { transfer } from "kg-worker-rpc";
import { exposeApi } from "kg-worker-rpc/worker";

import { encodePageImage } from "./page-image";
import type { PageImageColor, PageImageFormat } from "./page-image";

const api = {
  encode: async (
    pixels: ArrayBuffer,
    size: Readonly<{ width: number; height: number }>,
    encoding: Readonly<{ format: PageImageFormat; color: PageImageColor }>,
  ): Promise<Uint8Array<ArrayBuffer>> => {
    const bytes = await encodePageImage({ ...size, data: new Uint8ClampedArray(pixels) }, encoding);
    return transfer(bytes, [bytes.buffer]);
  },
};

export type PageEncoderApi = typeof api;

exposeApi(api);
