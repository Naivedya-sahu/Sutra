'use strict';
/**
 * sutra/artifact.cjs — G9 artifact fingerprinting.
 *
 * Pure CJS. Exports { fingerprint }.
 *
 * async fingerprint(file):
 *   - accepts ONLY the web File surface: file.name (string), file.size
 *     (number), file.stream() (async-iterable ReadableStream).
 *   - NEVER opens paths, never uses fs, never touches the network.
 *   - hashes content with require('crypto').createHash('sha256'),
 *     streaming chunk-by-chunk inside `for await` so memory stays
 *     bounded (only the hash state and a byte counter are retained).
 *   - returns { name, size, sha256, kind }.
 *
 * kind is derived from the file extension, matched case-insensitively:
 *   kicad_pcb, kicad_sch -> 'KiCad'
 *   asc, raw, net        -> 'LTspice'
 *   bin, hex, elf        -> 'Firmware'
 *   csv, tsv, log        -> 'Measurement'
 *   step, stp            -> 'CAD'
 *
 * Rejections (each error carries a `code`):
 *   ARTIFACT_INVALID_FILE        — input is not an object / stream() missing
 *                                  (TypeError)
 *   ARTIFACT_NAME_INVALID        — empty name, path separators (/ or \),
 *                                  or control characters (U+0000–U+001F, U+007F)
 *                                  (TypeError)
 *   ARTIFACT_SIZE_INVALID        — size not a number / negative / non-integer
 *                                  (TypeError for non-number, RangeError
 *                                  otherwise)
 *   ARTIFACT_EMPTY               — zero-length artifact
 *   ARTIFACT_KIND_UNSUPPORTED    — extension not in the map above
 *   ARTIFACT_STREAM_CHUNK_INVALID— stream produced a non-Uint8Array chunk
 *                                  (TypeError)
 *   ARTIFACT_TRUNCATED           — stream ended with fewer bytes than size
 *   ARTIFACT_TOO_LONG            — stream produced more bytes than size
 *   (stream errors are propagated unchanged, unwrapped)
 */

const { createHash } = require('crypto');

const KIND_BY_EXTENSION = Object.freeze({
  kicad_pcb: 'KiCad',
  kicad_sch: 'KiCad',
  asc: 'LTspice',
  raw: 'LTspice',
  net: 'LTspice',
  bin: 'Firmware',
  hex: 'Firmware',
  elf: 'Firmware',
  csv: 'Measurement',
  tsv: 'Measurement',
  log: 'Measurement',
  step: 'CAD',
  stp: 'CAD',
});

const NAME_SEPARATOR_RE = /[/\\]/;
const NAME_CONTROL_RE = /[\u0000-\u001F\u007F]/;

function fail(code, message, ErrorType = Error) {
  const err = new ErrorType(message);
  err.code = code;
  return err;
}

function validateName(name) {
  if (typeof name !== 'string') {
    throw fail(
      'ARTIFACT_NAME_INVALID',
      `artifact name must be a string, got ${typeof name}`,
      TypeError,
    );
  }
  if (name.length === 0) {
    throw fail('ARTIFACT_NAME_INVALID', 'artifact name must not be empty', TypeError);
  }
  if (NAME_SEPARATOR_RE.test(name)) {
    throw fail(
      'ARTIFACT_NAME_INVALID',
      `artifact name must not contain path separators: ${JSON.stringify(name)}`,
      TypeError,
    );
  }
  if (NAME_CONTROL_RE.test(name)) {
    throw fail(
      'ARTIFACT_NAME_INVALID',
      `artifact name must not contain control characters: ${JSON.stringify(name)}`,
      TypeError,
    );
  }
}

function validateSize(size) {
  if (typeof size !== 'number') {
    throw fail(
      'ARTIFACT_SIZE_INVALID',
      `artifact size must be a number, got ${typeof size}`,
      TypeError,
    );
  }
  if (!Number.isSafeInteger(size) || size < 0) {
    throw fail(
      'ARTIFACT_SIZE_INVALID',
      `artifact size must be a non-negative safe integer, got ${size}`,
      RangeError,
    );
  }
  if (size === 0) {
    throw fail('ARTIFACT_EMPTY', 'artifact is empty (size 0)');
  }
}

function kindFor(name) {
  const dot = name.lastIndexOf('.');
  const ext = dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
  const kind = Object.prototype.hasOwnProperty.call(KIND_BY_EXTENSION, ext)
    ? KIND_BY_EXTENSION[ext]
    : null;
  if (kind === null) {
    throw fail(
      'ARTIFACT_KIND_UNSUPPORTED',
      `unsupported extension for artifact ${JSON.stringify(name)}; supported: ${Object.keys(
        KIND_BY_EXTENSION,
      ).join(', ')}`,
    );
  }
  return kind;
}

/**
 * @param {{ name: string, size: number, stream: () => AsyncIterable<Uint8Array> }} file
 * @returns {Promise<{ name: string, size: number, sha256: string, kind: string }>}
 */
async function fingerprint(file) {
  if (file === null || typeof file !== 'object') {
    throw fail(
      'ARTIFACT_INVALID_FILE',
      `fingerprint expects a File-like object, got ${file === null ? 'null' : typeof file}`,
      TypeError,
    );
  }

  validateName(file.name);
  validateSize(file.size);
  const kind = kindFor(file.name);

  if (typeof file.stream !== 'function') {
    throw fail(
      'ARTIFACT_INVALID_FILE',
      'file.stream must be a function',
      TypeError,
    );
  }

  const hash = createHash('sha256');
  let seen = 0;

  // Bounded memory: consume the stream chunk-by-chunk and fold each chunk
  // straight into the hash. Nothing is ever buffered or concatenated, and
  // the file is never read via any path or fs API.
  for await (const chunk of file.stream()) {
    if (!(chunk instanceof Uint8Array)) {
      throw fail(
        'ARTIFACT_STREAM_CHUNK_INVALID',
        `stream chunk must be a Uint8Array, got ${chunk === null ? 'null' : typeof chunk}`,
        TypeError,
      );
    }
    seen += chunk.byteLength;
    if (seen > file.size) {
      throw fail(
        'ARTIFACT_TOO_LONG',
        `stream produced more than declared size ${file.size} (saw ${seen} bytes)`,
      );
    }
    hash.update(chunk);
  }

  if (seen < file.size) {
    throw fail(
      'ARTIFACT_TRUNCATED',
      `stream ended early: declared size ${file.size} but only ${seen} bytes arrived`,
    );
  }

  return {
    name: file.name,
    size: file.size,
    sha256: hash.digest('hex'),
    kind,
  };
}

module.exports = { fingerprint };
