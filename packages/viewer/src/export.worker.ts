import { transfer } from "kg-worker-rpc";
import { exposeApi } from "kg-worker-rpc/worker";

import { monochromePng } from "./monochrome-png";

const api = {
  encode: async (
    pixels: ArrayBuffer,
    width: number,
    height: number,
  ): Promise<Uint8Array<ArrayBuffer>> => {
    const png = await monochromePng({ width, height, data: new Uint8ClampedArray(pixels) });
    return transfer(png, [png.buffer]);
  },
};

export type PageEncoderApi = typeof api;

exposeApi(api);
