import { customAlphabet } from "nanoid";

export interface CodeGenerator {
  generate(): string;
}

const DEFAULT_ALPHABET =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DEFAULT_LENGTH = 7;

export function createCodeGenerator(opts?: {
  alphabet?: string;
  length?: number;
}): CodeGenerator {
  const alphabet = opts?.alphabet ?? DEFAULT_ALPHABET;
  const length = opts?.length ?? DEFAULT_LENGTH;
  const nanoid = customAlphabet(alphabet, length);
  return { generate: () => nanoid() };
}
