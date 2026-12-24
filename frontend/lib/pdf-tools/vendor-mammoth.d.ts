declare module 'mammoth' {
  type ConvertFn = (
    input: { arrayBuffer: ArrayBuffer } | { buffer: Uint8Array },
  ) => Promise<{ value: string; messages: Array<{ type: string; message: string }> }>;
  export const convertToHtml: ConvertFn | undefined;
  const _default: {
    convertToHtml: ConvertFn;
  };
  export default _default;
}
