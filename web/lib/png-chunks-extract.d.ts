declare module 'png-chunks-extract' {
  export default function extractChunks(data: Uint8Array): Array<{ name: string; data: Uint8Array }>;
}
