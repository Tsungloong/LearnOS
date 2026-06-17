const MAX_META_LITERAL_CHARS = 16 * 1024;
const MAX_META_LITERAL_DEPTH = 40;
const MAX_META_LITERAL_NODES = 1000;
const FORBIDDEN_META_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const HAS_OWN = Object.prototype.hasOwnProperty;

/**
 * Extract and validate the leading `export const meta = {...}` literal.
 *
 * The meta block is parsed as data, not evaluated as JavaScript. This keeps
 * workflow metadata deterministic and prevents user-supplied expressions from
 * running before the workflow sandbox starts.
 *
 * @param {string} script
 * @returns {{ meta: { name: string, description: string, phases?: any[] }, body: string }}
 */
export function extractMeta(script) {
  if (typeof script !== "string" || !script.trim()) {
    throw new Error("workflow script 不能为空");
  }

  const declarationStart = skipWhitespaceOnly(script, 0);
  const declaration = /export\s+const\s+meta\b/y;
  declaration.lastIndex = declarationStart;
  const marker = declaration.exec(script);
  if (!marker) {
    throw new Error("workflow script 必须以 export const meta = {...} 开头");
  }

  const equalsIndex = skipWhitespaceOnly(script, declaration.lastIndex);
  if (script[equalsIndex] !== "=") {
    throw new Error("workflow script 必须以 export const meta = {...} 开头");
  }

  const literalStart = skipWhitespaceOnly(script, equalsIndex + 1);
  if (script[literalStart] !== "{") {
    throw new Error("workflow meta 必须是对象字面量");
  }

  const literalEnd = matchBrace(script, literalStart);
  if (literalEnd === -1) {
    throw new Error("workflow meta 对象字面量未闭合");
  }
  ensureMetaLiteralTerminated(script, literalEnd + 1);

  const literal = script.slice(literalStart, literalEnd + 1);
  let meta;
  try {
    meta = parseStaticLiteral(literal);
  } catch (err) {
    throw new Error("workflow meta 不是合法对象字面量: " + err.message);
  }

  if (
    !meta ||
    typeof meta !== "object" ||
    !HAS_OWN.call(meta, "name") ||
    !HAS_OWN.call(meta, "description") ||
    typeof meta.name !== "string" ||
    typeof meta.description !== "string"
  ) {
    throw new Error("workflow meta 必须含 name 和 description 字符串");
  }

  const strippedMeta =
    script.slice(0, declarationStart) +
    "const meta" +
    script.slice(declaration.lastIndex);
  return { meta, body: normalizeExports(strippedMeta) };
}

function parseStaticLiteral(source) {
  if (source.length > MAX_META_LITERAL_CHARS) {
    throw new Error("meta literal is too large");
  }

  const parser = {
    source,
    index: 0,
    depth: 0,
    nodes: 0,
    skip() {
      while (this.index < this.source.length) {
        const ch = this.source[this.index];
        if (/\s/.test(ch)) {
          this.index++;
          continue;
        }
        if (ch === "/" && this.source[this.index + 1] === "/") {
          this.index += 2;
          while (this.index < this.source.length && !/[\r\n]/.test(this.source[this.index])) this.index++;
          continue;
        }
        if (ch === "/" && this.source[this.index + 1] === "*") {
          const end = this.source.indexOf("*/", this.index + 2);
          if (end === -1) throw new Error("meta comment is not closed");
          this.index = end + 2;
          continue;
        }
        break;
      }
    },
    peek() {
      this.skip();
      return this.source[this.index];
    },
    consume(expected) {
      this.skip();
      if (this.source[this.index] !== expected) {
        throw new Error(`meta expected "${expected}"`);
      }
      this.index++;
    },
    enterContainer() {
      this.depth++;
      if (this.depth > MAX_META_LITERAL_DEPTH) {
        throw new Error("meta literal is too deep");
      }
    },
    leaveContainer() {
      this.depth--;
    },
    countNode() {
      this.nodes++;
      if (this.nodes > MAX_META_LITERAL_NODES) {
        throw new Error("meta literal has too many nodes");
      }
    },
    readIdentifier() {
      this.skip();
      const match = /[A-Za-z_$][A-Za-z0-9_$]*/y;
      match.lastIndex = this.index;
      const result = match.exec(this.source);
      if (!result) throw new Error("meta expected identifier");
      this.index = match.lastIndex;
      return result[0];
    },
    readString() {
      this.skip();
      const quote = this.source[this.index++];
      let out = "";
      while (this.index < this.source.length) {
        const ch = this.source[this.index++];
        if (ch === quote) return out;
        if (quote === "`" && ch === "$" && this.source[this.index] === "{") {
          throw new Error("meta template interpolation is not allowed");
        }
        if (ch !== "\\") {
          out += ch;
          continue;
        }
        if (this.index >= this.source.length) throw new Error("meta string escape is not closed");
        const esc = this.source[this.index++];
        if (esc === "\r" && this.source[this.index] === "\n") {
          this.index++;
          continue;
        }
        if (esc === "\n" || esc === "\r") continue;
        if (esc === "b") out += "\b";
        else if (esc === "f") out += "\f";
        else if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else if (esc === "v") out += "\v";
        else if (esc === "0") out += "\0";
        else if (esc === "x") {
          const hex = this.source.slice(this.index, this.index + 2);
          if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new Error("meta string escape is invalid");
          out += String.fromCharCode(parseInt(hex, 16));
          this.index += 2;
        } else if (esc === "u") {
          if (this.source[this.index] === "{") {
            const end = this.source.indexOf("}", this.index + 1);
            if (end === -1) throw new Error("meta string escape is invalid");
            const hex = this.source.slice(this.index + 1, end);
            if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) throw new Error("meta string escape is invalid");
            out += String.fromCodePoint(parseInt(hex, 16));
            this.index = end + 1;
          } else {
            const hex = this.source.slice(this.index, this.index + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error("meta string escape is invalid");
            out += String.fromCharCode(parseInt(hex, 16));
            this.index += 4;
          }
        } else {
          out += esc;
        }
      }
      throw new Error("meta string is not closed");
    },
    readNumber() {
      this.skip();
      const match = /-?(?:(?:\d+\.\d*)|(?:\.\d+)|(?:\d+))(?:[eE][+-]?\d+)?/y;
      match.lastIndex = this.index;
      const result = match.exec(this.source);
      if (!result) throw new Error("meta number is invalid");
      this.index = match.lastIndex;
      return Number(result[0]);
    },
    readArray() {
      this.enterContainer();
      try {
        this.consume("[");
        const values = [];
        while (this.peek() !== "]") {
          values.push(this.readValue());
          if (this.peek() === ",") {
            this.index++;
            if (this.peek() === "]") break;
            continue;
          }
          break;
        }
        this.consume("]");
        return values;
      } finally {
        this.leaveContainer();
      }
    },
    readObject() {
      this.enterContainer();
      try {
        this.consume("{");
        const value = Object.create(null);
        while (this.peek() !== "}") {
          const key = isStringStart(this.peek()) ? this.readString() : this.readIdentifier();
          if (FORBIDDEN_META_KEYS.has(key)) {
            throw new Error(`meta key "${key}" is not allowed`);
          }
          this.consume(":");
          value[key] = this.readValue();
          if (this.peek() === ",") {
            this.index++;
            if (this.peek() === "}") break;
            continue;
          }
          break;
        }
        this.consume("}");
        return value;
      } finally {
        this.leaveContainer();
      }
    },
    readValue() {
      this.countNode();
      const ch = this.peek();
      if (ch === "{") return this.readObject();
      if (ch === "[") return this.readArray();
      if (isStringStart(ch)) return this.readString();
      if (ch === "-" || ch === "." || /\d/.test(ch)) return this.readNumber();
      const ident = this.readIdentifier();
      if (ident === "true") return true;
      if (ident === "false") return false;
      if (ident === "null") return null;
      throw new Error("meta only supports static literals");
    },
  };

  const value = parser.readValue();
  parser.skip();
  if (parser.index !== parser.source.length) {
    throw new Error("meta only supports static literals");
  }
  return value;
}

function normalizeExports(body) {
  let hasDefault = false;
  let out = "";
  let index = 0;

  while (index < body.length) {
    const atomEnd = scanStringCommentOrRegexEnd(body, index);
    if (atomEnd > index) {
      out += body.slice(index, atomEnd);
      index = atomEnd;
      continue;
    }

    if (isWordAt(body, index, "export")) {
      const afterExport = skipWhitespaceOnly(body, index + "export".length);
      if (isWordAt(body, afterExport, "default")) {
        hasDefault = true;
        out += "const __wf_default =";
        index = afterExport + "default".length;
        continue;
      }
      if (["const", "let", "var", "function", "class", "async"].some((word) => isWordAt(body, afterExport, word))) {
        index += "export".length;
        continue;
      }
    }

    out += body[index++];
  }

  if (hasDefault) {
    out += "\n;return await (typeof __wf_default === 'function' ? __wf_default(__wf_api) : __wf_default);";
  }
  return out;
}

function ensureMetaLiteralTerminated(script, index) {
  let i = skipHorizontalWhitespace(script, index);
  if (i >= script.length || script[i] === "\n" || script[i] === "\r" || script[i] === ";") return;
  if (script[i] === "/" && script[i + 1] === "/") return;
  if (script[i] === "/" && script[i + 1] === "*") {
    const end = script.indexOf("*/", i + 2);
    if (end === -1) throw new Error("workflow meta 注释未闭合");
    i = skipHorizontalWhitespace(script, end + 2);
    if (i >= script.length || script[i] === "\n" || script[i] === "\r" || script[i] === ";") return;
  }
  throw new Error("workflow meta 必须是对象字面量");
}

function matchBrace(source, start) {
  let depth = 0;
  let inString = null;
  for (let index = start; index < source.length; index++) {
    const ch = source[index];
    if (inString) {
      if (ch === "\\") {
        index++;
        continue;
      }
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === "\"" || ch === "'" || ch === "`") {
      inString = ch;
      continue;
    }
    if (ch === "/" && source[index + 1] === "/") {
      index += 2;
      while (index < source.length && !/[\r\n]/.test(source[index])) index++;
      continue;
    }
    if (ch === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end === -1) return -1;
      index = end + 1;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function scanStringCommentOrRegexEnd(source, index) {
  const stringOrCommentEnd = scanStringOrCommentEnd(source, index);
  if (stringOrCommentEnd > index) return stringOrCommentEnd;
  return scanRegexLiteralEnd(source, index);
}

function scanStringOrCommentEnd(source, index) {
  const ch = source[index];
  if (ch === "/" && source[index + 1] === "/") {
    let end = index + 2;
    while (end < source.length && !/[\r\n]/.test(source[end])) end++;
    return end;
  }
  if (ch === "/" && source[index + 1] === "*") {
    const end = source.indexOf("*/", index + 2);
    return end === -1 ? source.length : end + 2;
  }
  if (!isStringStart(ch)) return index;

  let cursor = index + 1;
  while (cursor < source.length) {
    const current = source[cursor++];
    if (current === "\\") {
      cursor++;
      continue;
    }
    if (current === ch) return cursor;
  }
  return source.length;
}

function scanRegexLiteralEnd(source, index) {
  if (source[index] !== "/" || source[index + 1] === "/" || source[index + 1] === "*" || source[index + 1] === "=") {
    return index;
  }
  if (!canStartRegexLiteral(source, index)) return index;

  let cursor = index + 1;
  let inClass = false;
  while (cursor < source.length) {
    const ch = source[cursor++];
    if (ch === "\\") {
      cursor++;
      continue;
    }
    if (ch === "\n" || ch === "\r") return index;
    if (inClass) {
      if (ch === "]") inClass = false;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      continue;
    }
    if (ch === "/") {
      while (/[A-Za-z]/.test(source[cursor] || "")) cursor++;
      return cursor;
    }
  }
  return index;
}

function canStartRegexLiteral(source, index) {
  const previousIndex = previousSignificantIndex(source, index);
  if (previousIndex === -1) return true;

  const ch = source[previousIndex];
  if ("([{=,:;!?&|+-*%^~<>".includes(ch)) return true;

  const word = readWordEndingAt(source, previousIndex);
  return [
    "await",
    "case",
    "delete",
    "do",
    "else",
    "in",
    "instanceof",
    "of",
    "return",
    "throw",
    "typeof",
    "void",
    "yield",
  ].includes(word);
}

function previousSignificantIndex(source, index) {
  let cursor = index - 1;
  while (cursor >= 0) {
    while (cursor >= 0 && /\s/.test(source[cursor])) cursor--;
    const lineStart = Math.max(source.lastIndexOf("\n", cursor), source.lastIndexOf("\r", cursor)) + 1;
    const lineCommentStart = source.lastIndexOf("//", cursor);
    if (lineCommentStart >= lineStart) {
      cursor = lineCommentStart - 1;
      continue;
    }
    if (source[cursor] === "/" && source[cursor - 1] === "*") {
      const start = source.lastIndexOf("/*", cursor - 2);
      if (start === -1) return cursor;
      cursor = start - 1;
      continue;
    }
    return cursor;
  }
  return -1;
}

function readWordEndingAt(source, index) {
  if (!isIdentifierChar(source[index])) return "";
  let start = index;
  while (start > 0 && isIdentifierChar(source[start - 1])) start--;
  return source.slice(start, index + 1);
}

function skipWhitespaceOnly(source, index) {
  let cursor = index;
  while (cursor < source.length && /\s/.test(source[cursor])) cursor++;
  return cursor;
}

function skipHorizontalWhitespace(source, index) {
  let cursor = index;
  while (cursor < source.length && (source[cursor] === " " || source[cursor] === "\t")) cursor++;
  return cursor;
}

function isWordAt(source, index, word) {
  return (
    source.startsWith(word, index) &&
    !isIdentifierChar(source[index - 1]) &&
    !isIdentifierChar(source[index + word.length])
  );
}

function isIdentifierChar(ch) {
  return typeof ch === "string" && /[A-Za-z0-9_$]/.test(ch);
}

function isStringStart(ch) {
  return ch === "\"" || ch === "'" || ch === "`";
}
