export { decodeBuffer, type DecodeResult, type RawInput } from './decode.ts';
export { inspectRawFile, type InspectOptions } from './detect.ts';
export {
  decodeBufferToText,
  readScientificBuffer,
  readScientificFile,
  SCIENTIFIC_FILE_ACCEPT,
  type DetectedFileFormat,
  type ScientificFileReadResult,
} from './fileReader.ts';
export {
  isJcampContent,
  parseJcampData,
  type JcampMetadata,
} from './jcamp.ts';
export {
  normalizeXYSeries,
  type NormalizedXYSeries,
  type NormalizeXYOptions,
} from './normalize.ts';
export { parseTabularData, type ParseOptions } from './parse.ts';
