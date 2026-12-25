// ME2110 Logic Sandbox: compiler for the Arduino/Teensy C++ subset used in ME2110.
// Source -> tokens -> AST -> JavaScript generator functions with timing hooks.
'use strict';

class CompileError extends Error {
  constructor(msg, line) { super(msg); this.line = line; }
}

// ---------------------------------------------------------------- preprocessor
const SUPPORTED_INCLUDES = new Set([
  'me2110.h', 'Arduino.h', 'Wire.h', 'VL53L0X.h', 'IntervalTimer.h', 'elapsedMillis.h', 'math.h', 'stdint.h',
]);

function stripComments(src) {
  let out = '', i = 0, n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') out += '\n'; i++; }
      i += 2; out += ' '; continue;
    }
    if (c === '"' || c === "'") {
      const q = c; out += c; i++;
      while (i < n && src[i] !== q && src[i] !== '\n') { if (src[i] === '\\') { out += src[i++]; } out += src[i++]; }
      if (i < n && src[i] === q) out += src[i++];
      continue;
    }
    out += c; i++;
  }
  return out;
}

function preprocess(src) {
  const text = stripComments(src.replace(/\r\n?/g, '\n'));
  const lines = text.split('\n');
  const macros = new Map();
  const includes = [];
  const stack = []; // conditional stack of booleans (active)
  const active = () => stack.every(Boolean);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(line);
    if (!m) { if (!active()) lines[i] = ''; continue; }
    const dir = m[1], rest = m[2].trim();
    lines[i] = '';
    if (dir === 'ifdef') { stack.push(macros.has(rest.split(/\s/)[0])); continue; }
    if (dir === 'ifndef') { stack.push(!macros.has(rest.split(/\s/)[0])); continue; }
    if (dir === 'if') {
      const v = rest.replace(/defined\s*\(?\s*(\w+)\s*\)?/g, (_, n) => (macros.has(n) ? '1' : '0'));
      stack.push(/^\s*0\s*$/.test(v) ? false : true); continue;
    }
    if (dir === 'else') { if (stack.length) stack[stack.length - 1] = !stack[stack.length - 1]; continue; }
    if (dir === 'endif') { stack.pop(); continue; }
    if (!active()) continue;
    if (dir === 'include') {
      const name = rest.replace(/^[<"]|[>"]$/g, '');
      includes.push({ name, line: i + 1 });
      if (!SUPPORTED_INCLUDES.has(name)) {
        throw new CompileError(`Library "${name}" is not available in the Logic Sandbox. The sandbox simulates the standard ME2110 kit through me2110.h.`, i + 1);
      }
      continue;
    }
    if (dir === 'define') {
      let body = rest;
      while (body.endsWith('\\') && i + 1 < lines.length) { body = body.slice(0, -1) + ' ' + lines[i + 1]; lines[++i] = ''; }
      const dm = /^(\w+)(\([^)]*\))?\s*(.*)$/.exec(body);
      if (!dm) throw new CompileError('Malformed #define', i + 1);
      if (dm[2]) {
        const params = dm[2].slice(1, -1).split(',').map(s => s.trim()).filter(Boolean);
        macros.set(dm[1], { params, body: dm[3], line: i + 1 });
      } else macros.set(dm[1], { params: null, body: dm[3], line: i + 1 });
      continue;
    }
    if (dir === 'undef') { macros.delete(rest); continue; }
    if (dir === 'pragma' || dir === 'warning' || dir === 'error' || dir === 'line') continue;
  }
  return { text: lines.join('\n'), macros, includes };
}

// ---------------------------------------------------------------- lexer
const PUNCT = ['<<=', '>>=', '...', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=',
  '*=', '/=', '%=', '&=', '|=', '^=', '::', '{', '}', '(', ')', '[', ']', ';', ',', '.', '?', ':', '+', '-', '*',
  '/', '%', '&', '|', '^', '!', '~', '<', '>', '='];

function lexRaw(text, startLine) {
  const toks = [];
  let i = 0, line = startLine || 1;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1; while (j < n && /\w/.test(text[j])) j++;
      toks.push({ t: 'id', v: text.slice(i, j), line }); i = j; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(text[i + 1]))) {
      let j = i, isFloat = false, val;
      if (c === '0' && /[xX]/.test(text[i + 1])) { j += 2; while (/[0-9a-fA-F]/.test(text[j])) j++; val = parseInt(text.slice(i + 2, j), 16); }
      else if (c === '0' && /[bB]/.test(text[i + 1])) { j += 2; while (/[01]/.test(text[j])) j++; val = parseInt(text.slice(i + 2, j), 2); }
      else {
        while (/[0-9]/.test(text[j])) j++;
        if (text[j] === '.') { isFloat = true; j++; while (/[0-9]/.test(text[j])) j++; }
        if (/[eE]/.test(text[j]) && /[-+0-9]/.test(text[j + 1])) { isFloat = true; j++; if (/[-+]/.test(text[j])) j++; while (/[0-9]/.test(text[j])) j++; }
        const s = text.slice(i, j);
        val = isFloat ? parseFloat(s) : (/^0[0-7]+$/.test(s) ? parseInt(s, 8) : parseInt(s, 10));
      }
      let suf = '';
      while (j < n && /[uUlLfF]/.test(text[j])) { suf += text[j]; j++; }
      if (/[fF]/.test(suf)) isFloat = true;
      toks.push({ t: 'num', v: val, isFloat, uns: /[uU]/.test(suf), line }); i = j; continue;
    }
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < n && text[j] !== '"') {
        if (text[j] === '\n') throw new CompileError(`Missing closing " on line ${line}. Text in quotes must end on the same line.`, line);
        if (text[j] === '\\') { s += unescape1(text[j + 1]); j += 2; } else s += text[j++];
      }
      toks.push({ t: 'str', v: s, line }); i = j + 1; continue;
    }
    if (c === "'") {
      let j = i + 1, s;
      if (text[j] === '\\') { s = unescape1(text[j + 1]); j += 2; } else s = text[j++];
      toks.push({ t: 'chr', v: s.charCodeAt(0), line }); i = j + 1; continue;
    }
    const p = PUNCT.find(pp => text.startsWith(pp, i));
    if (!p) throw new CompileError(`Unexpected character '${c}'`, line);
    toks.push({ t: 'op', v: p, line }); i += p.length;
  }
  return toks;
}
function unescape1(ch) { return ({ n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'" })[ch] ?? ch; }

function lex(pp) {
  const raw = lexRaw(pp.text, 1);
  const out = [];
  const expand = (toks, guard) => {
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      const mac = tk.t === 'id' && !guard.has(tk.v) && pp.macros.get(tk.v);
      if (!mac) { out.push(tk); continue; }
      const g2 = new Set(guard); g2.add(tk.v);
      if (mac.params === null) {
        const body = lexRaw(mac.body, tk.line).map(b => ({ ...b, line: tk.line }));
        expand(body, g2); continue;
      }
      // function-like macro
      if (!(toks[k + 1] && toks[k + 1].v === '(')) { out.push(tk); continue; }
      let depth = 0, j = k + 1, args = [[]];
      for (; j < toks.length; j++) {
        const v = toks[j].v;
        if (toks[j].t === 'op' && v === '(') { depth++; if (depth === 1) continue; }
        if (toks[j].t === 'op' && v === ')') { depth--; if (depth === 0) break; }
        if (toks[j].t === 'op' && v === ',' && depth === 1) { args.push([]); continue; }
        args[args.length - 1].push(toks[j]);
      }
      const body = lexRaw(mac.body, tk.line).map(b => ({ ...b, line: tk.line }));
      const sub = [];
      for (const b of body) {
        const pi = b.t === 'id' ? mac.params.indexOf(b.v) : -1;
        if (pi >= 0) { sub.push({ t: 'op', v: '(', line: tk.line }); sub.push(...(args[pi] || [])); sub.push({ t: 'op', v: ')', line: tk.line }); }
        else sub.push(b);
      }
      expand(sub, g2); k = j;
    }
  };
  expand(raw, new Set());
  out.push({ t: 'eof', v: '', line: raw.length ? raw[raw.length - 1].line : 1 });
  return out;
}

// ---------------------------------------------------------------- types
const T = {
  void: { k: 'void' }, bool: { k: 'bool' },
  i8: { k: 'int', bits: 8, uns: false, name: 'char' }, u8: { k: 'int', bits: 8, uns: true, name: 'byte' },
  i16: { k: 'int', bits: 16, uns: false, name: 'short' }, u16: { k: 'int', bits: 16, uns: true, name: 'unsigned short' },
  i32: { k: 'int', bits: 32, uns: false, name: 'int' }, u32: { k: 'int', bits: 32, uns: true, name: 'unsigned long' },
  i64: { k: 'int', bits: 64, uns: false, name: 'long long' }, u64: { k: 'int', bits: 64, uns: true, name: 'unsigned long long' },
  f: { k: 'float' }, str: { k: 'String' }, cstr: { k: 'cstr' },
};
const isInt = t => t && (t.k === 'int' || t.k === 'bool');
const isNum = t => t && (t.k === 'int' || t.k === 'bool' || t.k === 'float');
const CLASSES = new Set(['me2110', 'IntervalTimer', 'elapsedMillis', 'elapsedMicros', 'VL53L0X']);

function wrapCode(code, t) {
  if (t.k === 'bool') return `((${code})?1:0)`;
  if (t.k !== 'int') return code;
  switch (t.bits) {
    case 8: return t.uns ? `((${code})&255)` : `(((${code})<<24)>>24)`;
    case 16: return t.uns ? `((${code})&65535)` : `(((${code})<<16)>>16)`;
    case 32: return t.uns ? `((${code})>>>0)` : `((${code})|0)`;
    default: return `Math.trunc(${code})`;
  }
}
// convert value code of type `from` to type `to`
function conv(code, from, to, line) {
  if (!to || to.k === 'void') return code;
  if (to.k === 'String') {
    if (from.k === 'String' || from.k === 'cstr') return code;
    return `rt.toStr(${code},${JSON.stringify(typeTag(from))})`;
  }
  if (to.k === 'cstr') {
    if (from.k === 'cstr' || from.k === 'String') return code;
    throw new CompileError('Cannot use a number where text is expected', line);
  }
  if (to.k === 'float') {
    if (from.k === 'String' || from.k === 'cstr') throw new CompileError('Cannot convert text to a number here (use .toFloat())', line);
    return code;
  }
  if (to.k === 'int' || to.k === 'bool') {
    if (from.k === 'String' || from.k === 'cstr') throw new CompileError('Cannot convert text to a number here (use .toInt())', line);
    if (from.k === 'obj' && (from.cls === 'elapsedMillis' || from.cls === 'elapsedMicros')) return wrapCode(code, to);
    if (from.k === 'float') return wrapCode(`Math.trunc(${code})`, to);
    if (to.k === 'bool') return `((${code})?1:0)`;
    if (from.k === 'int' && from.bits <= to.bits && (from.uns === to.uns || (from.uns && from.bits < to.bits))) return code;
    return wrapCode(code, to);
  }
  if (to.k === 'enum') return code;
  if (to.k === 'obj' || to.k === 'array') return code;
  return code;
}
function typeTag(t) {
  if (t.k === 'float') return 'f';
  if (t.k === 'bool') return 'b';
  if (t.k === 'int' && t.bits === 8 && !t.uns && t.name === 'char') return 'c';
  if (t.k === 'int') return 'i';
  if (t.k === 'String' || t.k === 'cstr') return 's';
  return 'i';
}
function promote(t) {
  if (t.k === 'bool') return T.i32;
  if (t.k === 'int' && t.bits < 32) return T.i32;
  return t;
}
function common(a, b) {
  if (a.k === 'float' || b.k === 'float') return T.f;
  a = promote(a); b = promote(b);
  if (a.bits === 64 || b.bits === 64) return (a.uns && a.bits === 64) || (b.uns && b.bits === 64) ? T.u64 : T.i64;
  if (a.uns || b.uns) return T.u32;
  return T.i32;
}
function sizeOfType(t) {
  if (t.k === 'array') return t.dims.reduce((p, d) => p * d, 1) * sizeOfType(t.of);
  if (t.k === 'bool') return 1;
  if (t.k === 'int') return t.bits / 8;
  if (t.k === 'float') return t.dbl ? 8 : 4;
  return 4;
}

// ---------------------------------------------------------------- parser
class Parser {
  constructor(toks) { this.toks = toks; this.p = 0; this.enumNames = new Set(); }
  get tk() { return this.toks[this.p]; }
  peek(o = 1) { return this.toks[this.p + o]; }
  is(v, o = 0) { const t = this.toks[this.p + o]; return t && (t.t === 'op' || t.t === 'id') && t.v === v; }
  eat(v) { if (this.is(v)) { this.p++; return true; } return false; }
  expect(v) {
    if (!this.is(v)) {
      const prev = this.toks[this.p - 1];
      if (v === ';' && prev && this.tk.line > prev.line)
        throw new CompileError(`Missing ; at the end of line ${prev.line}. Every statement ends with a semicolon.`, prev.line);
      if (v === ';') throw new CompileError(`Expected ; before '${this.tk.v || 'end of file'}' on line ${this.tk.line}. Two statements may be joined without a semicolon between them.`, this.tk.line);
      throw new CompileError(`Expected '${v}' before '${this.tk.v || 'end of file'}'`, this.tk.line);
    }
    return this.toks[this.p++];
  }
  ident() {
    if (this.tk.t !== 'id') throw new CompileError(`Expected a name before '${this.tk.v}'`, this.tk.line);
    return this.toks[this.p++].v;
  }
  isTypeStart(o = 0) {
    const t = this.toks[this.p + o];
    if (!t || t.t !== 'id') return false;
    return TYPE_WORDS.has(t.v) || this.enumNames.has(t.v) || CLASSES.has(t.v) || QUALS.has(t.v) || t.v === 'enum' || t.v === 'struct' || t.v === 'typedef';
  }
  // returns {type, isConst, isStatic, isVolatile}
  typeSpec() {
    const line = this.tk.line;
    let isConst = false, isStatic = false, isVolatile = false, uns = null, longs = 0, short = false, base = null;
    for (;;) {
      const v = this.tk.t === 'id' ? this.tk.v : null;
      if (!v) break;
      if (v === 'const' || v === 'constexpr') { isConst = true; this.p++; continue; }
      if (v === 'static') { isStatic = true; this.p++; continue; }
      if (v === 'volatile') { isVolatile = true; this.p++; continue; }
      if (v === 'inline' || v === 'extern' || v === 'register') { this.p++; continue; }
      if (v === 'unsigned') { uns = true; this.p++; continue; }
      if (v === 'signed') { uns = false; this.p++; continue; }
      if (v === 'long') { longs++; this.p++; continue; }
      if (v === 'short') { short = true; this.p++; continue; }
      if (base === null && (TYPE_WORDS.has(v) || this.enumNames.has(v) || CLASSES.has(v))) { base = v; this.p++; continue; }
      break;
    }
    let type;
    const b = base;
    if (b && this.enumNames.has(b)) type = { k: 'int', bits: 32, uns: false, name: b, enumName: b };
    else if (b && CLASSES.has(b)) type = { k: 'obj', cls: b };
    else if (b === 'void') type = T.void;
    else if (b === 'bool' || b === 'boolean') type = T.bool;
    else if (b === 'float') type = T.f;
    else if (b === 'double') type = { k: 'float', dbl: true };
    else if (b === 'String') type = T.str;
    else if (b === 'char') type = uns ? T.u8 : T.i8;
    else if (b === 'byte' || b === 'uint8_t') type = T.u8;
    else if (b === 'int8_t') type = T.i8;
    else if (b === 'int16_t') type = T.i16;
    else if (b === 'uint16_t' || b === 'word') type = T.u16;
    else if (b === 'int32_t') type = T.i32;
    else if (b === 'uint32_t' || b === 'size_t') type = T.u32;
    else if (b === 'int64_t') type = T.i64;
    else if (b === 'uint64_t') type = T.u64;
    else if (b === 'int' || b === null) {
      if (b === null && uns === null && longs === 0 && !short) throw new CompileError('Expected a type', line);
      if (short) type = uns ? T.u16 : T.i16;
      else if (longs >= 2) type = uns ? T.u64 : T.i64;
      else type = uns ? T.u32 : T.i32;
    } else throw new CompileError(`Unknown type '${b}'`, line);
    if (type.k === 'int' && type.bits === 32 && !type.enumName) type = { ...type, name: uns ? (longs ? 'unsigned long' : 'unsigned int') : (longs ? 'long' : 'int') };
    return { type, isConst, isStatic, isVolatile };
  }

  program() {
    const decls = [];
    while (this.tk.t !== 'eof') {
      if (this.eat(';')) continue;
      decls.push(...this.topDecl());
    }
    return decls;
  }
  enumDef() {
    const line = this.tk.line;
    this.expect('enum');
    this.eat('class');
    let name = null;
    if (this.tk.t === 'id' && !this.is('{')) name = this.ident();
    if (this.eat(':')) this.typeSpec();
    const items = [];
    if (this.eat('{')) {
      let next = 0;
      while (!this.eat('}')) {
        const iline = this.tk.line;
        const n = this.ident();
        let valueExpr = null;
        if (this.eat('=')) valueExpr = this.assign();
        items.push({ name: n, valueExpr, line: iline });
        if (!this.eat(',')) { this.expect('}'); break; }
      }
    }
    if (name) this.enumNames.add(name);
    return { kind: 'enum', name, items, line };
  }
  topDecl() {
    const line = this.tk.line;
    if (this.is('struct') || this.is('class') || this.is('union')) throw new CompileError('struct and class definitions are not supported in the Logic Sandbox yet', line);
    if (this.is('typedef')) {
      this.p++;
      if (this.is('enum')) {
        const e = this.enumDef(); const alias = this.ident(); this.expect(';');
        this.enumNames.add(alias); if (!e.name) e.name = alias; e.alias = alias; return [e];
      }
      throw new CompileError('typedef is only supported for enums in the Logic Sandbox', line);
    }
    if (this.is('enum')) {
      const save = this.p;
      const e = this.enumDef();
      if (this.eat(';')) return [e];
      // enum Name {...} var;  -> treat remaining as declarators of that type
      const spec = { type: { k: 'int', bits: 32, uns: false, name: e.name, enumName: e.name }, isConst: false, isStatic: false };
      return [e, ...this.declarators(spec, line, true)];
    }
    if (this.is('template') || this.is('namespace') || this.is('using')) throw new CompileError(`'${this.tk.v}' is not supported in the Logic Sandbox`, line);
    const spec = this.typeSpec();
    // function?
    if (this.tk.t === 'id' && this.is('(', 1) && !(spec.type.k === 'obj' && !this.looksLikeParamList(this.p + 1))) {
      const name = this.ident();
      this.expect('(');
      const params = this.params();
      if (this.eat(';')) return [{ kind: 'proto', name, ret: spec.type, params, line }];
      const body = this.block();
      return [{ kind: 'func', name, ret: spec.type, params, body, line }];
    }
    return this.declarators(spec, line, true);
  }
  looksLikeParamList(i) {
    // after '(' : ')' or a type word means params; otherwise constructor args
    const t = this.toks[i + 1];
    if (!t) return false;
    if (t.t === 'op' && t.v === ')') return true;
    return t.t === 'id' && (TYPE_WORDS.has(t.v) || QUALS.has(t.v) || this.enumNames.has(t.v) || CLASSES.has(t.v));
  }
  params() {
    const ps = [];
    if (this.eat(')')) return ps;
    if (this.is('void') && this.is(')', 1)) { this.p += 2; return ps; }
    for (;;) {
      const line = this.tk.line;
      const spec = this.typeSpec();
      let type = spec.type;
      if (this.is('&')) throw new CompileError('Reference parameters (type &name) are not supported in the Logic Sandbox yet. Use a global variable or return a value instead.', line);
      if (this.eat('*')) {
        if (type.k === 'int' && type.bits === 8) type = T.cstr;
        else throw new CompileError('Pointer parameters are not supported in the Logic Sandbox. Arrays can be passed as name[].', line);
      }
      let name = this.tk.t === 'id' ? this.ident() : `_p${ps.length}`;
      const dims = [];
      while (this.eat('[')) { if (!this.is(']')) this.assign(); this.expect(']'); dims.push(0); }
      if (dims.length) type = { k: 'array', of: type, dims, param: true };
      if (this.eat('=')) this.assign();
      ps.push({ name, type, line });
      if (this.eat(')')) break;
      this.expect(',');
    }
    return ps;
  }
  declarators(spec, line, top) {
    const out = [];
    do {
      const dline = this.tk.line;
      let type = spec.type;
      if (this.eat('*')) {
        if (type.k === 'int' && type.bits === 8) type = T.cstr;
        else throw new CompileError('Pointers are not supported in the Logic Sandbox', dline);
      }
      if (this.is('&')) throw new CompileError('References are not supported in the Logic Sandbox', dline);
      const name = this.ident();
      const dimExprs = [];
      while (this.eat('[')) { dimExprs.push(this.is(']') ? null : this.assign()); this.expect(']'); }
      if (this.is('==')) throw new CompileError(`Line ${dline} creates '${name}' with ==, which compares instead of assigning. To give a new variable its starting value, use a single =: ${describeType(type)} ${name} = …;`, dline);
      if (this.tk.t === 'op' && ['+=', '-=', '*=', '/=', '!='].includes(this.tk.v)) throw new CompileError(`Line ${dline} creates '${name}' with ${this.tk.v}. A new variable has no value yet to update. Use a single = for its starting value.`, dline);
      let init = null, ctorArgs = null;
      if (this.eat('=')) init = this.is('{') ? this.initList() : this.assign();
      else if (this.is('(')) { this.p++; ctorArgs = []; if (!this.eat(')')) { do ctorArgs.push(this.assign()); while (this.eat(',')); this.expect(')'); } }
      else if (this.is('{') && type.k !== 'array' && !dimExprs.length) { const l = this.initList(); init = l.items[0] || null; }
      out.push({ kind: 'var', name, type, dimExprs, init, ctorArgs, isConst: spec.isConst, isStatic: spec.isStatic, isVolatile: spec.isVolatile, line: dline });
    } while (this.eat(','));
    this.expect(';');
    return out;
  }
  initList() {
    const line = this.tk.line;
    this.expect('{');
    const items = [];
    while (!this.eat('}')) {
      items.push(this.is('{') ? this.initList() : this.assign());
      if (!this.eat(',')) { this.expect('}'); break; }
    }
    return { kind: 'initlist', items, line };
  }
  block() {
    const line = this.tk.line;
    this.expect('{');
    const body = [];
    while (!this.eat('}')) {
      if (this.tk.t === 'eof') throw new CompileError("Expected '}' at end of input", this.tk.line);
      body.push(this.stmt());
    }
    return { kind: 'block', body, line };
  }
  stmt() {
    const line = this.tk.line;
    const v = this.tk.t === 'id' ? this.tk.v : (this.tk.t === 'op' ? this.tk.v : null);
    if (v === '{') return this.block();
    if (v === ';') { this.p++; return { kind: 'empty', line }; }
    if (this.tk.t === 'id') {
      switch (v) {
        case 'if': {
          this.p++; this.expect('('); const test = this.expr(); this.expect(')');
          const then = this.stmt(); const els = this.eat('else') ? this.stmt() : null;
          return { kind: 'if', test, then, els, line };
        }
        case 'while': { this.p++; this.expect('('); const test = this.expr(); this.expect(')'); return { kind: 'while', test, body: this.stmt(), line }; }
        case 'do': {
          this.p++; const body = this.stmt(); this.expect('while'); this.expect('('); const test = this.expr(); this.expect(')'); this.expect(';');
          return { kind: 'do', test, body, line };
        }
        case 'for': {
          this.p++; this.expect('(');
          let init = null;
          if (!this.eat(';')) {
            if (this.isTypeStart()) { const spec = this.typeSpec(); init = { kind: 'decl', vars: this.declarators(spec, line, false), line }; }
            else { init = { kind: 'expr', expr: this.expr(), line }; this.expect(';'); }
          }
          const test = this.is(';') ? null : this.expr(); this.expect(';');
          const update = this.is(')') ? null : this.expr(); this.expect(')');
          return { kind: 'for', init, test, update, body: this.stmt(), line };
        }
        case 'switch': {
          this.p++; this.expect('('); const disc = this.expr(); this.expect(')');
          return { kind: 'switch', disc, body: this.block(), line };
        }
        case 'case': { this.p++; const test = this.cond(); this.expect(':'); return { kind: 'case', test, line }; }
        case 'default': { this.p++; this.expect(':'); return { kind: 'case', test: null, line }; }
        case 'break': this.p++; this.expect(';'); return { kind: 'break', line };
        case 'continue': this.p++; this.expect(';'); return { kind: 'continue', line };
        case 'return': { this.p++; const e = this.is(';') ? null : this.expr(); this.expect(';'); return { kind: 'return', expr: e, line }; }
        case 'goto': throw new CompileError('goto is not supported', line);
        case 'enum': { const e = this.enumDef(); this.expect(';'); return { kind: 'localenum', e, line }; }
      }
      if (this.isTypeStart() && !(TYPE_WORDS.has(v) && this.is('(', 1))) {
        const spec = this.typeSpec();
        return { kind: 'decl', vars: this.declarators(spec, line, false), line };
      }
    }
    const e = this.expr(); this.expect(';');
    return { kind: 'expr', expr: e, line };
  }
  // expressions
  expr() {
    let e = this.assign();
    while (this.is(',')) { const line = this.tk.line; this.p++; e = { kind: 'comma', a: e, b: this.assign(), line }; }
    return e;
  }
  assign() {
    const lhs = this.cond();
    const t = this.tk;
    if (t.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(t.v)) {
      this.p++;
      const rhs = this.is('{') ? this.initList() : this.assign();
      return { kind: 'assign', op: t.v, lhs, rhs, line: t.line };
    }
    return lhs;
  }
  cond() {
    const test = this.bin(0);
    if (this.is('?')) {
      const line = this.tk.line; this.p++;
      const a = this.assign(); this.expect(':'); const b = this.assign();
      return { kind: 'cond', test, a, b, line };
    }
    return test;
  }
  bin(minPrec) {
    let lhs = this.unary();
    for (;;) {
      const t = this.tk;
      if (t.t !== 'op') break;
      const prec = BINPREC[t.v];
      if (prec === undefined || prec < minPrec) break;
      this.p++;
      const rhs = this.bin(prec + 1);
      lhs = { kind: 'bin', op: t.v, a: lhs, b: rhs, line: t.line };
    }
    return lhs;
  }
  unary() {
    const t = this.tk;
    if (t.t === 'op') {
      if (['-', '+', '!', '~'].includes(t.v)) { this.p++; return { kind: 'unary', op: t.v, a: this.unary(), line: t.line }; }
      if (t.v === '++' || t.v === '--') { this.p++; return { kind: 'preinc', op: t.v, a: this.unary(), line: t.line }; }
      if (t.v === '&' || t.v === '*') throw new CompileError('Pointers (& and * operators) are not supported in the Logic Sandbox', t.line);
      if (t.v === '(' && this.isTypeStart(1)) {
        // cast
        const save = this.p; this.p++;
        const spec = this.typeSpec();
        let type = spec.type;
        if (this.eat('*')) type = T.cstr;
        if (this.eat(')')) return { kind: 'cast', type, a: this.unary(), line: t.line };
        this.p = save;
      }
    }
    if (t.t === 'id' && t.v === 'sizeof') {
      this.p++;
      if (this.is('(') && this.isTypeStart(1)) { this.p++; const s = this.typeSpec(); this.expect(')'); return { kind: 'sizeoftype', type: s.type, line: t.line }; }
      return { kind: 'sizeof', a: this.unary(), line: t.line };
    }
    return this.postfix();
  }
  postfix() {
    let e = this.primary();
    for (;;) {
      const t = this.tk;
      if (t.t !== 'op') break;
      if (t.v === '(') {
        this.p++; const args = [];
        if (!this.eat(')')) { do args.push(this.assign()); while (this.eat(',')); this.expect(')'); }
        e = { kind: 'call', callee: e, args, line: t.line }; continue;
      }
      if (t.v === '[') { this.p++; const idx = this.expr(); this.expect(']'); e = { kind: 'index', a: e, idx, line: t.line }; continue; }
      if (t.v === '.' || t.v === '->') { this.p++; const name = this.ident(); e = { kind: 'member', a: e, name, line: t.line }; continue; }
      if (t.v === '++' || t.v === '--') { this.p++; e = { kind: 'postinc', op: t.v, a: e, line: t.line }; continue; }
      if (t.v === '::') { this.p++; const name = this.ident(); e = { kind: 'scoped', scope: e, name, line: t.line }; continue; }
      break;
    }
    return e;
  }
  primary() {
    const t = this.tk;
    if (t.t === 'num') { this.p++; return { kind: 'num', v: t.v, isFloat: t.isFloat, uns: t.uns, line: t.line }; }
    if (t.t === 'str') {
      this.p++; let s = t.v;
      while (this.tk.t === 'str') s += this.toks[this.p++].v; // adjacent literal concat
      return { kind: 'str', v: s, line: t.line };
    }
    if (t.t === 'chr') { this.p++; return { kind: 'chr', v: t.v, line: t.line }; }
    if (t.t === 'id') {
      // function-style casts: int(x), String(x), float(x)
      if (this.is('(', 1) && (TYPE_WORDS.has(t.v) && t.v !== 'void')) {
        this.p++; const spec = { 'int': T.i32, 'long': T.i32, 'float': T.f, 'double': T.f, 'byte': T.u8, 'char': T.i8, 'bool': T.bool, 'boolean': T.bool, 'String': T.str, 'unsigned': T.u32, 'word': T.u16 }[t.v] || T.i32;
        this.expect('(');
        const args = []; if (!this.eat(')')) { do args.push(this.assign()); while (this.eat(',')); this.expect(')'); }
        if (spec.k === 'String') return { kind: 'strctor', args, line: t.line };
        return { kind: 'cast', type: spec, a: args[0], line: t.line };
      }
      this.p++; return { kind: 'id', name: t.v, line: t.line };
    }
    if (t.t === 'op' && t.v === '(') { this.p++; const e = this.expr(); this.expect(')'); return e; }
    throw new CompileError(`Expected an expression before '${t.v || 'end of file'}'`, t.line);
  }
}
const QUALS = new Set(['const', 'constexpr', 'static', 'volatile', 'unsigned', 'signed', 'long', 'short', 'inline', 'extern', 'register']);
const TYPE_WORDS = new Set(['void', 'bool', 'boolean', 'char', 'int', 'float', 'double', 'byte', 'word', 'String',
  'uint8_t', 'int8_t', 'uint16_t', 'int16_t', 'uint32_t', 'int32_t', 'uint64_t', 'int64_t', 'size_t', 'unsigned', 'signed', 'long', 'short']);
const BINPREC = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };

// ---------------------------------------------------------------- code generation
const CONSTS = {
  HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 3, OUTPUT_OPENDRAIN: 4,
  CHANGE: 4, RISING: 3, FALLING: 2, true: 1, false: 0, LED_BUILTIN: 13, HEX: 16, DEC: 10, BIN: 2, OCT: 8, NULL: 0,
  A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, A6: 20, A7: 21, A8: 22, A9: 23, A10: 24, A11: 25, A12: 26, A13: 27,
  A14: 38, A15: 39, A16: 40, A17: 41,
};
const FCONSTS = { PI: Math.PI, TWO_PI: 2 * Math.PI, HALF_PI: Math.PI / 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI, EULER: Math.E };

// ---------------------------------------------------------------- names a sketch cannot declare
// The simulator would accept these, but the Arduino IDE's compiler does not, usually with a
// message that does not mention the real cause ("expected unqualified-id before numeric constant").
// Only names that are certain to fail on the Teensy 4.1 core are listed.
//   ANYWHERE: C++ keywords and object-like macros. They break as any variable, parameter or function name.
//   GLOBAL:   functions, objects and constants the core declares. A global with the same name is a
//             redeclaration. A local variable with the name is legal C++ (it hides the core's), so it is allowed.
const NAMES_ANYWHERE = new Set(('alignas alignof and and_eq asm auto bitand bitor break case catch char16_t char32_t class compl const_cast continue ' +
  'decltype default delete do dynamic_cast else explicit export friend goto mutable namespace new noexcept not not_eq nullptr operator or or_eq ' +
  'private protected public reinterpret_cast sizeof static_assert static_cast struct switch template this thread_local throw try typedef typeid ' +
  'typename union using virtual wchar_t xor xor_eq ' +
  'HIGH LOW INPUT OUTPUT INPUT_PULLUP INPUT_PULLDOWN OUTPUT_OPENDRAIN INPUT_DISABLE LED_BUILTIN CHANGE RISING FALLING DEC HEX OCT BIN LSBFIRST MSBFIRST ' +
  'PI HALF_PI TWO_PI DEG_TO_RAD RAD_TO_DEG EULER NULL').split(' '));
const NAMES_GLOBAL = new Set((
  // Arduino core
  'millis micros delay delayMicroseconds pinMode digitalWrite digitalRead analogRead analogWrite analogReadResolution analogWriteResolution ' +
  'analogWriteFrequency tone noTone pulseIn shiftOut shiftIn map random randomSeed attachInterrupt detachInterrupt interrupts noInterrupts yield main ' +
  'min max abs round constrain sq radians degrees bit bitRead bitSet bitClear bitWrite lowByte highByte word makeWord ' +
  'Serial Serial1 Serial2 Serial3 Serial4 Serial5 Serial6 Serial7 Serial8 Wire Wire1 Wire2 SPI SPI1 SPI2 String Print Stream ' +
  'IntervalTimer elapsedMillis elapsedMicros SS MOSI MISO SCK SDA SCL byte boolean ' +
  // math.h
  'sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh exp exp2 expm1 log log10 log2 log1p pow sqrt cbrt hypot ceil floor trunc ' +
  'fabs fmod fmin fmax fdim fma remainder remquo copysign nan nearbyint rint lrint lround llround frexp ldexp modf scalbn ilogb logb ' +
  'erf erfc gamma lgamma tgamma j0 j1 jn y0 y1 yn isnan isinf signbit ' +
  // string.h, strings.h, stdlib.h
  'memcpy memmove memset memcmp memchr strlen strcpy strncpy strcat strncat strcmp strncmp strchr strrchr strstr strtok strdup strerror ' +
  'index rindex bcopy bzero bcmp ffs strcasecmp strncasecmp ' +
  'atoi atol atof strtol strtoul strtod rand srand malloc calloc realloc free abort exit atexit div ldiv labs qsort bsearch itoa utoa ltoa ultoa dtostrf'
).split(' '));
// Why a sketch cannot declare this name, or '' when it can. isGlobal: declared outside every function.
function reservedName(name, isGlobal) {
  if (NAMES_ANYWHERE.has(name) || /^B[01]{1,8}$/.test(name)) return `'${name}' already means something to the Arduino compiler, so it cannot be used as a name here. The Arduino IDE would stop with a confusing error. Rename it, for example my${name[0].toUpperCase()}${name.slice(1)}.`;
  if (isGlobal && (NAMES_GLOBAL.has(name) || /^A\d{1,2}$/.test(name))) return `'${name}' is already used by the Arduino core, so the Arduino IDE will not compile a global with that name. Rename it, for example my${name[0].toUpperCase()}${name.slice(1)}.`;
  return '';
}

class Codegen {
  constructor(ast, src) {
    this.ast = ast; this.src = src;
    this.globals = new Map(); this.funcs = new Map(); this.enums = new Map();
    this.scopes = []; this.tmp = 0; this.fnTemps = null;
    this.out = []; this.initCode = [];
    this.info = { funcs: {}, globals: {}, calls: [], stateVars: [], libCalls: [], setupReads: [], lineFn: {}, writes: [] };
    this.curFn = null; this.me2110Count = 0;
    this.info.warnings = [];
  }
  err(m, line) { throw new CompileError(m, line); }
  warn(id, line, title, msg) {
    if (this.info.warnings.some(w => w.id === id && w.line === line)) return;
    this.info.warnings.push({ id, line, title, msg });
  }
  isCmp(e) { return e && e.kind === 'bin' && ['==', '!=', '<', '>', '<=', '>='].includes(e.op); }
  checkCond(e, kw, line) {
    if (e && e.kind === 'assign' && e.op === '=')
      this.warn('assigncond', e.line, `${kw} (… = …) sets a value instead of comparing`, `The condition on line ${e.line} uses a single =, which stores a value; the condition is then true whenever that value is not 0. To compare, use ==.`);
  }
  lookup(name) {
    for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(name)) return this.scopes[i].get(name);
    return this.globals.get(name);
  }
  declareLocal(name, sym) { this.checkName(name, false, sym && sym.line); this.scopes[this.scopes.length - 1].set(name, sym); }
  checkName(name, isGlobal, line) { const why = reservedName(name, isGlobal); if (why) this.err(why, line); }
  newTemp() { const n = `_t${this.tmp++}`; this.fnTemps.push(n); return n; }

  constEval(e) {
    switch (e.kind) {
      case 'num': return e.v;
      case 'chr': return e.v;
      case 'id': {
        if (e.name in CONSTS) return CONSTS[e.name];
        const s = this.lookup(e.name) || this.enums.get(e.name);
        if (s && s.constVal !== undefined) return s.constVal;
        return undefined;
      }
      case 'unary': { const a = this.constEval(e.a); if (a === undefined) return; return e.op === '-' ? -a : e.op === '+' ? a : e.op === '!' ? (a ? 0 : 1) : ~a; }
      case 'cast': return this.constEval(e.a);
      case 'bin': {
        const a = this.constEval(e.a), b = this.constEval(e.b); if (a === undefined || b === undefined) return;
        switch (e.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b;
          case '/': return b ? Math.trunc(a / b) : undefined; case '%': return b ? a % b : undefined;
          case '<<': return a << b; case '>>': return a >> b; case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
          case '==': return +(a === b); case '!=': return +(a !== b); case '<': return +(a < b); case '>': return +(a > b);
          case '<=': return +(a <= b); case '>=': return +(a >= b); case '&&': return +(a && b); case '||': return +(a || b);
        }
        return;
      }
      case 'sizeof': case 'sizeoftype': { try { return this.sizeofVal(e); } catch (_) { return; } }
      case 'cond': { const t = this.constEval(e.test); if (t === undefined) return; return this.constEval(t ? e.a : e.b); }
    }
  }
  sizeofVal(e) {
    if (e.kind === 'sizeoftype') return sizeOfType(e.type);
    const r = this.exprType(e.a);
    return sizeOfType(r);
  }
  exprType(e) {
    // light type inference without codegen side effects (used by sizeof)
    if (e.kind === 'id') { const s = this.lookup(e.name); if (!s) this.err(`'${e.name}' was not declared in this scope`, e.line); return s.type; }
    if (e.kind === 'index') { const t = this.exprType(e.a); if (t.k !== 'array') this.err('Subscripted value is not an array', e.line); return t.dims.length > 1 ? { ...t, dims: t.dims.slice(1) } : t.of; }
    return T.i32;
  }

  resolveType(type, dimExprs, init, line) {
    if (!dimExprs || !dimExprs.length) return type;
    const dims = dimExprs.map((d, i) => {
      if (d === null) {
        if (i === 0 && init && init.kind === 'initlist') return init.items.length;
        if (i === 0 && init && init.kind === 'str') return init.v.length + 1;
        this.err('Array size missing', line);
      }
      const v = this.constEval(d);
      if (v === undefined || v < 0) this.err('Array size must be a constant', line);
      return v;
    });
    return { k: 'array', of: type, dims };
  }

  // ---- program
  gen() {
    // pass 1: enums, function signatures, globals (order preserved for init)
    for (const d of this.ast) {
      if (d.kind === 'enum') this.addEnum(d);
      if (d.kind === 'func' || d.kind === 'proto') {
        const prev = this.funcs.get(d.name);
        if (d.name !== 'setup' && d.name !== 'loop') this.checkName(d.name, true, d.line);
        if (d.kind === 'func' && prev && prev.def) this.err(`Redefinition of '${d.name}'`, d.line);
        this.funcs.set(d.name, { name: d.name, ret: d.ret, params: d.params, def: d.kind === 'func' ? d : (prev && prev.def), line: d.line });
      }
    }
    for (const d of this.ast) {
      if (d.kind === 'enum') continue;
      if (d.kind === 'var') this.genGlobal(d);
    }
    if (!this.funcs.get('setup') || !this.funcs.get('setup').def) this.err("The sketch needs a 'void setup()' function", 1);
    if (!this.funcs.get('loop') || !this.funcs.get('loop').def) this.err("The sketch needs a 'void loop()' function", 1);
    const fnCode = [];
    for (const [name, f] of this.funcs) {
      if (!f.def) this.err(`'${name}' is declared but never defined`, f.line);
      fnCode.push(this.genFunc(f.def));
    }
    const decl = [...this.globals.values()].filter(s => !s.isConstFolded).map(s => `let ${s.js};`).join('\n');
    const code = `${decl}\n${fnCode.join('\n')}\nfunction* __init(){\n${this.initCode.join('\n')}\n}\nreturn { init: __init, setup: F_setup, loop: F_loop, fns: {${[...this.funcs.keys()].map(n => `${JSON.stringify(n)}: F_${n}`).join(',')}}, globals: () => ({${[...this.globals.values()].filter(s => !s.isConstFolded && s.track).map(s => `${JSON.stringify(s.name)}: ${s.js}`).join(',')}}) };`;
    return code;
  }
  addEnum(d) {
    let next = 0;
    const vals = [];
    for (const it of d.items) {
      if (it.valueExpr) {
        const v = this.constEval(it.valueExpr);
        if (v === undefined) this.err('Enum value must be a constant', it.line);
        next = v;
      }
      const sym = { name: it.name, js: String(next), type: { k: 'int', bits: 32, uns: false, enumName: d.name }, constVal: next, isConstFolded: true, enumOf: d.name };
      this.enums.set(it.name, sym);
      this.checkName(it.name, true, it.line);
      if (this.globals.has(it.name)) this.err(`'${it.name}' redeclared`, it.line);
      this.globals.set(it.name, sym);
      vals.push([next, it.name]);
      next++;
    }
    if (d.name) this.info.enumNames = Object.assign(this.info.enumNames || {}, { [d.name]: Object.fromEntries(vals) });
  }
  genGlobal(d) {
    this.checkName(d.name, true, d.line);
    if (this.globals.has(d.name)) this.err(`Redefinition of '${d.name}'`, d.line);
    const type = this.resolveType(d.type, d.dimExprs, d.init, d.line);
    const sym = { name: d.name, js: `V_${d.name}`, type, isConst: d.isConst, global: true, line: d.line };
    // constant folding for const scalars
    if (d.isConst && d.init && type.k !== 'array' && isNum(type) && d.init.kind !== 'initlist') {
      const v = this.constEval(d.init);
      if (v !== undefined) {
        let cv = v;
        if (type.k === 'int' || type.k === 'bool') cv = new Function(`return ${conv(String(v), Number.isInteger(v) ? T.i64 : T.f, type)}`)();
        sym.constVal = cv;
      }
    }
    if (type.k === 'int' && (type.enumName || /(state|stage|step|phase|mode)$/i.test(d.name)) && !d.isConst) {
      sym.track = true; this.info.stateVars.push({ name: d.name, enumName: type.enumName || null, line: d.line });
    }
    if (type.k !== 'array' && type.k !== 'obj' && !d.isConst) sym.track = true;
    this.globals.set(d.name, sym);
    this.info.globals[d.name] = { line: d.line, type: describeType(type), isConst: d.isConst };
    this.scopes = []; this.fnTemps = [];
    const code = this.initVar(sym, d);
    this.initCode.push(...(this.fnTemps.length ? [`let ${this.fnTemps.join(',')};`] : []), `rt.L(${d.line});`, code);
  }
  initVar(sym, d) {
    const type = sym.type;
    if (type.k === 'obj') {
      const args = (d.ctorArgs || []).map(a => this.expr(a).code);
      if (type.cls === 'me2110') {
        this.me2110Count++;
        if (this.me2110Count > 1) this.err('Only one me2110 object is supported per sketch (the board has one set of outputs)', d.line);
        return `${sym.js} = rt.lib;`;
      }
      if (type.cls === 'IntervalTimer') return `${sym.js} = rt.newTimer(${JSON.stringify(sym.name)});`;
      if (type.cls === 'elapsedMillis' || type.cls === 'elapsedMicros') {
        const init = d.init ? this.expr(d.init).code : (args[0] || '0');
        return `${sym.js} = rt.newElapsed(${type.cls === 'elapsedMicros'}, ${init});`;
      }
      if (type.cls === 'VL53L0X') this.err('Use robot.readLIDAR() for the LIDAR. Direct VL53L0X objects are not simulated.', d.line);
    }
    if (type.k === 'array') {
      return `${sym.js} = ${this.arrayInit(type, d.init, d.line)};`;
    }
    if (d.init) {
      const v = this.expr(d.init);
      return `${sym.js} = ${conv(v.code, v.type, type, d.line)};`;
    }
    return `${sym.js} = ${defaultVal(type)};`;
  }
  arrayInit(type, init, line) {
    const elem = type.dims.length > 1 ? { ...type, dims: type.dims.slice(1) } : type.of;
    const n = type.dims[0];
    const parts = [];
    if (init && init.kind === 'str') {
      for (let i = 0; i < n; i++) parts.push(String(i < init.v.length ? init.v.charCodeAt(i) : 0));
      return `[${parts.join(',')}]`;
    }
    const items = init ? (init.kind === 'initlist' ? init.items : [init]) : [];
    if (items.length > n) this.err('Too many initializers for array', line);
    for (let i = 0; i < n; i++) {
      if (elem.k === 'array') parts.push(this.arrayInit(elem, items[i], line));
      else if (i < items.length) { const v = this.expr(items[i]); parts.push(conv(v.code, v.type, elem, line)); }
      else parts.push(defaultVal(elem));
    }
    return `[${parts.join(',')}]`;
  }
  genFunc(f) {
    this.curFn = f.name; this.scopes = [new Map()]; this.fnTemps = []; this.tmp = 0;
    this.curRet = f.ret;
    this.info.funcs[f.name] = { line: f.line, endLine: f.body ? this.lastLine(f.body) : f.line, params: f.params.length };
    const ps = f.params.map(p => { const js = `v_${p.name}`; this.declareLocal(p.name, { name: p.name, js, type: p.type, param: true, line: p.line }); return js; });
    const body = this.stmts(f.body.body);
    const temps = this.fnTemps.length ? `let ${this.fnTemps.join(',')};` : '';
    const conv0 = f.params.map(p => (isNum(p.type) ? `v_${p.name} = ${conv(`v_${p.name}`, T.f, p.type)};` : '')).join('');
    return `function* F_${f.name}(${ps.join(',')}){\n${temps}rt.enter(${JSON.stringify(f.name)});try{\n${conv0}${body}\n}finally{rt.leave();}\n${f.ret.k === 'void' ? '' : 'return 0;'}}`;
  }
  lastLine(node) {
    let max = node.line || 0;
    const visit = n => { if (!n || typeof n !== 'object') return; if (n.line > max) max = n.line; for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object' && k !== 'type') visit(v); } };
    visit(node); return max;
  }
  stmts(list) { return list.map(s => this.stmt(s)).join('\n'); }
  stmt(s) {
    switch (s.kind) {
      case 'block': { this.scopes.push(new Map()); const c = this.stmts(s.body); this.scopes.pop(); return `{${c}}`; }
      case 'empty': return ';';
      case 'expr': {
        const x = s.expr;
        if (x.kind === 'bin' && x.op === '==') this.warn('eqstmt', s.line, '== compares but does not set', `Line ${s.line} uses ==, which compares two values and throws the result away. To set a value, use a single =.`);
        else if (this.isCmp(x) || ['id', 'num', 'str', 'chr'].includes(x.kind) || (x.kind === 'bin' && !['&&', '||'].includes(x.op)) || (x.kind === 'unary' && x.op !== '!'))
          this.warn('noeffect', s.line, 'Statement has no effect', `Line ${s.line} calculates a value but never stores or uses it. Check for a missing = or a missing function call.`);
        return `L(${s.line});${this.expr(s.expr, true).code};`;
      }
      case 'decl': return s.vars.map(v => this.localDecl(v)).join('\n');
      case 'localenum': { this.addEnumLocal(s.e); return ''; }
      case 'if': {
        this.checkCond(s.test, 'if', s.line);
        if (s.then.kind === 'empty' && s.then.line === s.line) this.warn('ifsemi', s.line, 'Semicolon right after if (…)', `The ; at the end of line ${s.line} ends the if statement. The block below it always runs, whether the condition is true or not. Remove that semicolon.`);
        const t = this.cond(s.test);
        return `L(${s.line});if(${t}){${this.scoped(s.then)}}${s.els ? `else{${this.scoped(s.els)}}` : ''}`;
      }
      // Every loop iteration advances virtual time (rt.spin) at the top, so
      // busy-wait loops progress and `continue` cannot skip the time step.
      case 'while': this.checkCond(s.test, 'while', s.line); return `L(${s.line});while(true){yield* rt.spin();L(${s.line});if(!(${this.cond(s.test)}))break;${this.scoped(s.body)}}`;
      case 'do': return `do{yield* rt.spin();${this.scoped(s.body)}\nL(${s.line});}while(${this.cond(s.test)});`;
      case 'for': {
        if (s.body.kind === 'empty' && s.body.line === s.line) this.warn('forsemi', s.line, 'Semicolon right after for (…)', `The ; at the end of line ${s.line} is the whole loop body, so the loop does nothing and the block below runs once. Remove that semicolon.`);
        this.scopes.push(new Map());
        const init = s.init ? (s.init.kind === 'decl' ? s.init.vars.map(v => this.localDecl(v)).join('') : `${this.expr(s.init.expr, true).code};`) : '';
        const test = s.test ? this.cond(s.test) : 'true';
        const upd = s.update ? this.expr(s.update, true).code : '';
        const body = this.scoped(s.body);
        this.scopes.pop();
        return `L(${s.line});{${init}for(;;${upd}){yield* rt.spin();L(${s.line});if(!(${test}))break;${body}}}`;
      }
      case 'switch': {
        {
          const body = s.body.body;
          const ends = st => { if (!st) return false; if (st.kind === 'block') return ends(st.body[st.body.length - 1]); return ['break', 'return', 'continue'].includes(st.kind) || (st.kind === 'if' && st.els && ends(st.then) && ends(st.els)); };
          const label = st => (st.test ? (st.test.kind === 'id' ? st.test.name : (this.constEval(st.test) ?? '…')) : 'default');
          let cur = null, last = null, count = 0;
          for (const st of body) {
            if (st.kind === 'case') {
              if (cur && count > 0 && !ends(last)) this.warn('fallthrough', cur.line, `case ${label(cur)} falls through to case ${label(st)}`, `The case ${label(cur)} on line ${cur.line} has no break, so after it finishes it also runs the code under case ${label(st)} (line ${st.line}). Add break; at the end unless that is intended.`);
              cur = st; count = 0; last = null;
            } else { count++; last = st; }
          }
        }
        const d = this.expr(s.disc);
        if (!isInt(d.type)) this.err('switch quantity is not an integer', s.line);
        this.scopes.push(new Map());
        const parts = s.body.body.map(st => {
          if (st.kind === 'case') {
            if (!st.test) return 'default:';
            const v = this.constEval(st.test);
            if (v === undefined) this.err('case label must be a constant', st.line);
            return `case ${v}:L(${st.line});`;
          }
          return this.stmt(st);
        });
        this.scopes.pop();
        return `L(${s.line});switch(${d.code}){${parts.join('\n')}}`;
      }
      case 'case': this.err('case label not within a switch statement', s.line); break;
      case 'break': return `L(${s.line});break;`;
      case 'continue': return `L(${s.line});continue;`;
      case 'return': {
        if (!s.expr) return `L(${s.line});return;`;
        const v = this.expr(s.expr);
        return `L(${s.line});return ${conv(v.code, v.type, this.curRet, s.line)};`;
      }
    }
    this.err(`Unsupported statement`, s.line);
  }
  addEnumLocal(e) { this.addEnum(e); }
  scoped(s) { this.scopes.push(new Map()); const c = this.stmt(s); this.scopes.pop(); return c; }
  cond(e) { const v = this.expr(e); if (v.type.k === 'String') return `(${v.code}).length>0`; return v.code; }
  localDecl(d) {
    const type = this.resolveType(d.type, d.dimExprs, d.init, d.line);
    if (d.isStatic) {
      // hoist to global storage, initialized once at program start
      const gname = `S_${this.curFn}_${d.name}`;
      const sym = { name: `${this.curFn}::${d.name}`, js: gname, type, global: true };
      this.globals.set(`${this.curFn}::${d.name}`, sym);
      this.declareLocal(d.name, sym);
      const save = this.scopes; this.scopes = [];
      const savedTemps = this.fnTemps; this.fnTemps = [];
      const code = this.initVar(sym, d);
      this.initCode.push(...(this.fnTemps.length ? [`let ${this.fnTemps.join(',')};`] : []), code);
      this.fnTemps = savedTemps; this.scopes = save;
      return '';
    }
    const prev = this.scopes[this.scopes.length - 1].get(d.name);
    if (prev) this.err(`'${d.name}' is declared twice in the same block (line ${prev.line || '?'} and line ${d.line}). Give the second one a different name, or drop its type to reuse the first: ${d.name} = …;`, d.line);
    const js = `v_${d.name}_${this.tmp++}`;
    const sym = { name: d.name, js, type, isConst: d.isConst, line: d.line };
    if (d.isConst && d.init && isNum(type) && type.k !== 'array') { const v = this.constEval(d.init); if (v !== undefined) sym.constVal = v; }
    let code;
    if (type.k === 'array') code = `let ${js} = ${this.arrayInit(type, d.init, d.line)};`;
    else if (type.k === 'obj') {
      if (type.cls === 'elapsedMillis' || type.cls === 'elapsedMicros') code = `let ${js} = rt.newElapsed(${type.cls === 'elapsedMicros'}, ${d.init ? this.expr(d.init).code : '0'});`;
      else this.err(`Local ${type.cls} objects are not supported; declare it as a global`, d.line);
    } else if (d.init) { const v = this.expr(d.init); code = `let ${js} = ${conv(v.code, v.type, type, d.line)};`; }
    else code = `let ${js} = ${defaultVal(type)};`;
    this.declareLocal(d.name, sym);
    return `L(${d.line});${code}`;
  }

  // ---- expressions: return {code, type, lv?}
  expr(e, isStmt) {
    switch (e.kind) {
      case 'num': {
        if (e.isFloat) return { code: String(e.v), type: T.f };
        const t = e.uns ? T.u32 : (e.v > 2147483647 ? (e.v > 4294967295 ? T.i64 : T.u32) : T.i32);
        return { code: String(e.v), type: t, constant: true };
      }
      case 'chr': return { code: String(e.v), type: T.i8 };
      case 'str': return { code: JSON.stringify(e.v), type: T.cstr };
      case 'id': return this.ident(e);
      case 'comma': { const a = this.expr(e.a, true), b = this.expr(e.b); return { code: `(${a.code},${b.code})`, type: b.type }; }
      case 'cond': {
        const t = this.cond(e.test), a = this.expr(e.a), b = this.expr(e.b);
        let ty;
        if (a.type.k === 'String' || b.type.k === 'String') ty = T.str;
        else if (a.type.k === 'cstr' && b.type.k === 'cstr') ty = T.cstr;
        else ty = common(a.type, b.type);
        return { code: `((${t})?(${conv(a.code, a.type, ty, e.line)}):(${conv(b.code, b.type, ty, e.line)}))`, type: ty };
      }
      case 'unary': {
        const a = this.expr(e.a);
        if (e.op === '!') return { code: `((${a.type.k === 'String' ? `(${a.code}).length` : a.code})?0:1)`, type: T.bool };
        if (!isNum(a.type)) this.err(`Invalid operand to unary ${e.op}`, e.line);
        if (e.op === '+') return { code: a.code, type: a.type.k === 'float' ? T.f : promote(a.type) };
        if (e.op === '-') { if (a.type.k === 'float') return { code: `(-${a.code})`, type: T.f }; const t = promote(a.type); return { code: wrapCode(`-(${a.code})`, t), type: t }; }
        if (e.op === '~') { if (a.type.k === 'float') this.err('Invalid operand to ~', e.line); const t = promote(a.type); return { code: wrapCode(`~(${a.code})`, t), type: t }; }
        break;
      }
      case 'bin': return this.binop(e);
      case 'assign': return this.assignExpr(e);
      case 'preinc': case 'postinc': return this.incdec(e);
      case 'cast': {
        const a = this.expr(e.a);
        if (e.type.k === 'cstr') return { code: a.code, type: T.cstr };
        return { code: conv(a.code, a.type, e.type, e.line), type: e.type };
      }
      case 'strctor': {
        if (!e.args.length) return { code: '""', type: T.str };
        const a = this.expr(e.args[0]);
        const b = e.args[1] ? this.expr(e.args[1]).code : 'undefined';
        return { code: `rt.toStr(${a.code},${JSON.stringify(typeTag(a.type))},${b})`, type: T.str };
      }
      case 'sizeof': case 'sizeoftype': return { code: String(this.sizeofVal(e)), type: T.u32 };
      case 'index': {
        const a = this.expr(e.a);
        if (a.type.k === 'String') { const i = this.expr(e.idx); return { code: `rt.strAt(${a.code},${i.code})`, type: T.i8 }; }
        if (a.type.k === 'cstr') { const i = this.expr(e.idx); return { code: `rt.strAt(${a.code},${i.code})`, type: T.i8 }; }
        if (a.type.k !== 'array') this.err('Subscripted value is not an array', e.line);
        const i = this.expr(e.idx);
        if (!isInt(i.type)) this.err('Array index must be an integer', e.line);
        const elemT = a.type.dims.length > 1 ? { ...a.type, dims: a.type.dims.slice(1) } : a.type.of;
        return { code: `${a.code}[rt.ix(${a.code},${i.code},${e.line},${JSON.stringify(arrName(e.a))})]`, type: elemT, lv: { arr: a.code, idx: i.code, name: arrName(e.a) } };
      }
      case 'call': return this.call(e);
      case 'member': return this.member(e, null);
      case 'scoped': this.err(`'${e.name}' scope access is not supported`, e.line);
    }
    this.err('Unsupported expression', e.line);
  }
  ident(e) {
    const s = this.lookup(e.name);
    if (s) {
      if (s.constVal !== undefined && (s.isConstFolded || s.isConst)) {
        return { code: String(s.constVal), type: s.type, constant: true, sym: s };
      }
      if (s.type.k === 'obj' && (s.type.cls === 'elapsedMillis' || s.type.cls === 'elapsedMicros')) {
        return { code: `rt.elapsed(${s.js})`, type: T.u32, lv: { elapsed: s.js }, sym: s };
      }
      return { code: s.js, type: s.type, lv: s.isConst ? null : { v: s.js, sym: s }, sym: s };
    }
    if (e.name in CONSTS) return { code: String(CONSTS[e.name]), type: e.name === 'true' || e.name === 'false' ? T.bool : T.i32, constant: true };
    if (e.name in FCONSTS) return { code: String(FCONSTS[e.name]), type: T.f };
    if (e.name === 'Serial') return { code: '1', type: T.bool, serialObj: true };
    if (this.funcs.has(e.name)) return { code: `F_${e.name}`, type: { k: 'fn' }, fnName: e.name };
    if (BUILTIN_FNS.has(e.name)) this.err(`'${e.name}' is a function; did you forget the ()?`, e.line);
    const hit = closest(e.name, this.visibleNames());
    this.err(`'${e.name}' was not declared in this scope.${didYouMean(hit, n => n)}`, e.line);
  }
  visibleNames() {
    const names = [];
    for (const sc of this.scopes) for (const k of sc.keys()) names.push(k);
    for (const [k, v] of this.globals) if (!k.includes('::')) names.push(k);
    names.push(...Object.keys(CONSTS), ...Object.keys(FCONSTS), 'Serial');
    return names;
  }
  binop(e) {
    const op = e.op;
    if (op === '&&' || op === '||') {
      const a = this.cond(e.a), b = this.cond(e.b);
      return { code: op === '&&' ? `((${a})?((${b})?1:0):0)` : `((${a})?1:((${b})?1:0))`, type: T.bool };
    }
    const a = this.expr(e.a), b = this.expr(e.b);
    if ((op === '&' || op === '|') && a.type.k === 'bool' && b.type.k === 'bool')
      this.warn('bitlogic', e.line, `${op} used where ${op}${op} was probably meant`, `Line ${e.line} joins two conditions with ${op}, the bitwise operator. Use ${op}${op} (logical ${op === '&' ? 'and' : 'or'}) for conditions.`);
    if (this.isCmp(e) && this.isCmp(e.a) && ['<', '>', '<=', '>='].includes(op) && ['<', '>', '<=', '>='].includes(e.a.op))
      this.warn('chaincmp', e.line, 'Chained comparison does not check a range', `Line ${e.line} chains two comparisons (like 0 < x < 10). C++ compares the first result (0 or 1) with the last number, so this is almost always true. Write it as (0 < x) && (x < 10).`);
    // strings
    if (a.type.k === 'String' || b.type.k === 'String') {
      if (op === '+') return { code: `(rt.str(${a.code},${JSON.stringify(typeTag(a.type))})+rt.str(${b.code},${JSON.stringify(typeTag(b.type))}))`, type: T.str };
      if (op === '==' || op === '!=') return { code: `((rt.str(${a.code},'s')${op === '==' ? '===' : '!=='}rt.str(${b.code},'s'))?1:0)`, type: T.bool };
      if (['<', '>', '<=', '>='].includes(op)) return { code: `((${a.code}${op}${b.code})?1:0)`, type: T.bool };
      this.err(`Invalid operator ${op} for String`, e.line);
    }
    if (a.type.k === 'cstr' || b.type.k === 'cstr') {
      if (op === '+') this.err('Cannot add to a text literal in C++ (this does pointer math on the real Teensy). Wrap one side in String(), for example "stage" + String(stage).', e.line);
      if (op === '==' || op === '!=') this.err('Comparing text literals with == compares memory addresses in C++. Use a String variable instead.', e.line);
      this.err(`Invalid operator ${op} for text`, e.line);
    }
    if (a.type.k === 'array' || b.type.k === 'array') this.err('Arrays cannot be used in arithmetic', e.line);
    if (!isNum(a.type) || !isNum(b.type)) this.err(`Invalid operands to binary ${op}`, e.line);
    const ct = common(a.type, b.type);
    const A = conv(a.code, a.type, ct), B = conv(b.code, b.type, ct);
    const cmp = { '==': '===', '!=': '!==', '<': '<', '>': '>', '<=': '<=', '>=': '>=' }[op];
    if (cmp) return { code: `((${A})${cmp}(${B})?1:0)`, type: T.bool, signMix: isInt(a.type) && isInt(b.type) && promote(a.type).uns !== promote(b.type).uns };
    if (ct.k === 'float') {
      if (['%', '<<', '>>', '&', '|', '^'].includes(op)) this.err(`Invalid operands of type float to binary ${op}`, e.line);
      return { code: `((${A})${op}(${B}))`, type: T.f };
    }
    switch (op) {
      case '+': case '-': return { code: wrapCode(`(${A})${op}(${B})`, ct), type: ct };
      case '*': return { code: ct.bits === 64 ? `Math.trunc((${A})*(${B}))` : wrapCode(`Math.imul(${A},${B})`, ct), type: ct };
      case '/': return { code: wrapCode(`rt.div(${A},${B},${e.line})`, ct), type: ct };
      case '%': return { code: wrapCode(`rt.mod(${A},${B},${e.line})`, ct), type: ct };
      case '<<': { const t = promote(a.type); return { code: t.bits === 64 ? `((${conv(a.code, a.type, t)})*Math.pow(2,${b.code}))` : wrapCode(`(${conv(a.code, a.type, t)})<<(${b.code})`, t), type: t }; }
      case '>>': { const t = promote(a.type); return { code: t.bits === 64 ? `Math.floor((${conv(a.code, a.type, t)})/Math.pow(2,${b.code}))` : (t.uns ? `((${conv(a.code, a.type, t)})>>>(${b.code}))` : `((${conv(a.code, a.type, t)})>>(${b.code}))`), type: t }; }
      case '&': case '|': case '^': return { code: wrapCode(`(${A})${op}(${B})`, ct), type: ct };
    }
    this.err(`Unsupported operator ${op}`, e.line);
  }
  lvalue(e) {
    const v = this.expr(e);
    if (!v.lv) {
      if (v.sym && v.sym.isConst) this.err(`Assignment of read-only variable '${v.sym.name}'`, e.line);
      this.err('Left side of assignment must be a variable', e.line);
    }
    return v;
  }
  store(lvInfo, valueCode, type, line) {
    const lv = lvInfo.lv;
    if (lv.elapsed) return `rt.setElapsed(${lv.elapsed},${valueCode})`;
    if (lv.v) {
      const s = lv.sym;
      if (s.track && s.global) return `(${lv.v} = ${valueCode}, rt.st(${JSON.stringify(s.name)}, ${lv.v}, ${line}), ${lv.v})`;
      if (s.global) return `(${lv.v} = ${valueCode})`;
      return `(${lv.v} = ${valueCode})`;
    }
    return null;
  }
  assignExpr(e) {
    if (e.op === '=' && ['call', 'num', 'str', 'chr', 'bin', 'member'].includes(e.lhs.kind)) {
      const what = e.lhs.kind === 'call' ? 'the result of a function call' : e.lhs.kind === 'num' ? 'a number' : 'that expression';
      this.err(`Line ${e.line} uses = to store a value in ${what}, which is not allowed. To compare two values, use == instead of =.`, e.line);
    }
    const l = this.lvalue(e.lhs);
    if (l.type.k === 'array') {
      if (e.rhs.kind === 'initlist') this.err('Arrays can only be initialized with { } in their declaration', e.line);
      this.err('Arrays cannot be assigned; copy elements one at a time', e.line);
    }
    if (l.type.k === 'obj' && !l.lv.elapsed) this.err(`Cannot assign to ${l.type.cls} object`, e.line);
    let r = this.expr(e.rhs);
    let valCode, valType = r.type;
    const targetT = l.lv.elapsed ? T.u32 : l.type;
    if (e.op === '=') valCode = conv(r.code, r.type, targetT, e.line);
    else {
      const bop = e.op.slice(0, -1);
      if (l.lv.idx !== undefined || l.lv.arr) {
        const ti = this.newTemp();
        const elem = `${l.lv.arr}[${ti}]`;
        const fake = this.binopCodes(bop, { code: elem, type: l.type }, r, e.line);
        return { code: `(${ti} = rt.ix(${l.lv.arr},${l.lv.idx},${e.line},${JSON.stringify(l.lv.name)}), ${elem} = ${conv(fake.code, fake.type, l.type, e.line)})`, type: l.type };
      }
      const cur = { code: l.code, type: l.lv.elapsed ? T.u32 : l.type };
      const res = this.binopCodes(bop, cur, r, e.line);
      valCode = conv(res.code, res.type, targetT, e.line);
    }
    if (l.lv.arr) {
      const ti = this.newTemp();
      return { code: `(${ti} = rt.ix(${l.lv.arr},${l.lv.idx},${e.line},${JSON.stringify(l.lv.name)}), ${l.lv.arr}[${ti}] = ${valCode})`, type: l.type };
    }
    return { code: this.store(l, valCode, l.type, e.line), type: l.type };
  }
  binopCodes(op, a, b, line) {
    // like binop but on precompiled operands
    if (a.type.k === 'String' && op === '+') return { code: `(${a.code}+rt.str(${b.code},${JSON.stringify(typeTag(b.type))}))`, type: T.str };
    const ct = common(a.type, b.type);
    const A = conv(a.code, a.type, ct), B = conv(b.code, b.type, ct);
    if (ct.k === 'float') return { code: `((${A})${op}(${B}))`, type: T.f };
    switch (op) {
      case '+': case '-': case '&': case '|': case '^': return { code: wrapCode(`(${A})${op}(${B})`, ct), type: ct };
      case '*': return { code: wrapCode(`Math.imul(${A},${B})`, ct), type: ct };
      case '/': return { code: wrapCode(`rt.div(${A},${B},${line})`, ct), type: ct };
      case '%': return { code: wrapCode(`rt.mod(${A},${B},${line})`, ct), type: ct };
      case '<<': return { code: wrapCode(`(${A})<<(${B})`, ct), type: ct };
      case '>>': return { code: ct.uns ? `((${A})>>>(${B}))` : `((${A})>>(${B}))`, type: ct };
    }
    this.err(`Unsupported operator ${op}=`, line);
  }
  incdec(e) {
    const l = this.lvalue(e.a);
    if (!isNum(l.type)) this.err(`Invalid operand to ${e.op}`, e.line);
    const d = e.op === '++' ? '+1' : '-1';
    const t = l.type;
    const newv = x => (t.k === 'float' ? `(${x}${d})` : conv(`(${x}${d})`, T.i64, t));
    if (l.lv.arr) {
      const ti = this.newTemp(), tv = this.newTemp();
      const el = `${l.lv.arr}[${ti}]`;
      return e.kind === 'preinc'
        ? { code: `(${ti} = rt.ix(${l.lv.arr},${l.lv.idx},${e.line},${JSON.stringify(l.lv.name)}), ${el} = ${newv(el)})`, type: t }
        : { code: `(${ti} = rt.ix(${l.lv.arr},${l.lv.idx},${e.line},${JSON.stringify(l.lv.name)}), ${tv} = ${el}, ${el} = ${newv(tv)}, ${tv})`, type: t };
    }
    if (l.lv.elapsed) this.err('++/-- on elapsedMillis is not supported', e.line);
    const tv = this.newTemp();
    if (e.kind === 'preinc') return { code: this.store(l, newv(l.code), t, e.line), type: t };
    return { code: `(${tv} = ${l.code}, ${this.store(l, newv(tv), t, e.line)}, ${tv})`, type: t };
  }

  // ---- calls
  call(e) {
    if (e.callee.kind === 'member') return this.member(e.callee, e.args, e.line);
    if (e.callee.kind !== 'id') this.err('Only named functions can be called', e.line);
    const name = e.callee.name;
    const local = this.lookup(name);
    if (local && !this.funcs.has(name)) this.err(`'${name}' cannot be used as a function`, e.line);
    const f = this.funcs.get(name);
    if (f) {
      const min = f.params.length;
      if (e.args.length !== f.params.length) this.err(`Function '${name}' expects ${f.params.length} argument(s) but got ${e.args.length}`, e.line);
      const args = e.args.map((a, i) => {
        const v = this.expr(a); const pt = f.params[i].type;
        if (pt.k === 'array') { if (v.type.k !== 'array') this.err(`Argument ${i + 1} of '${name}' must be an array`, e.line); return v.code; }
        return conv(v.code, v.type, pt, e.line);
      });
      this.info.calls.push({ from: this.curFn, to: name, line: e.line });
      return { code: `(yield* F_${name}(${args.join(',')}))`, type: f.ret };
    }
    return this.builtin(name, e.args, e.line);
  }
  argv(args) { return args.map(a => this.expr(a)); }
  builtin(name, args, line) {
    const A = this.argv(args);
    const need = (n, m = n) => { if (A.length < n || A.length > m) this.err(`'${name}' expects ${n === m ? n : `${n} to ${m}`} argument(s)`, line); };
    const num = i => conv(A[i].code, A[i].type, A[i].type.k === 'float' ? T.f : T.i64, line);
    this.info.libCalls.push({ fn: this.curFn, name, line, args: args.map(a => this.constEval(a)) });
    switch (name) {
      case 'pinMode': need(2); return { code: `rt.pinMode(${A[0].code},${A[1].code},${line})`, type: T.void };
      case 'digitalWrite': need(2); return { code: `rt.digitalWrite(${num(0)},${num(1)},${line})`, type: T.void };
      case 'digitalRead': need(1); return { code: `rt.digitalRead(${num(0)})`, type: T.i32 };
      case 'analogRead': need(1); return { code: `rt.analogRead(${num(0)})`, type: T.i32 };
      case 'analogWrite': need(2); return { code: `rt.analogWrite(${num(0)},${num(1)},${line})`, type: T.void };
      case 'analogReadResolution': need(1); return { code: `rt.analogReadResolution(${num(0)})`, type: T.void };
      case 'analogWriteResolution': case 'analogWriteFrequency': case 'analogReadAveraging': return { code: `void 0`, type: T.void };
      case 'millis': need(0); return { code: 'rt.millis()', type: T.u32 };
      case 'micros': need(0); return { code: 'rt.micros()', type: T.u32 };
      case 'delay': need(1); return { code: `(yield* rt.delay(${num(0)},${line}))`, type: T.void };
      case 'delayMicroseconds': need(1); return { code: `(yield* rt.delayUs(${num(0)},${line}))`, type: T.void };
      case 'delayNanoseconds': need(1); return { code: `(yield* rt.delayUs((${num(0)})/1000,${line}))`, type: T.void };
      case 'pulseIn': need(2, 3); return { code: `(yield* rt.pulseIn(${num(0)},${num(1)},${A[2] ? num(2) : 1000000},${line}))`, type: T.u32 };
      case 'yield': return { code: 'void 0', type: T.void };
      case 'attachInterrupt': {
        need(3);
        if (!A[1].fnName) this.err('attachInterrupt needs the name of a function', line);
        return { code: `rt.attachInterrupt(${num(0)},F_${A[1].fnName},${num(2)},${JSON.stringify(A[1].fnName)},${line})`, type: T.void };
      }
      case 'detachInterrupt': need(1); return { code: `rt.detachInterrupt(${num(0)})`, type: T.void };
      case 'digitalPinToInterrupt': need(1); return { code: A[0].code, type: T.i32 };
      case 'noInterrupts': case 'cli': return { code: 'rt.noInterrupts()', type: T.void };
      case 'interrupts': case 'sei': return { code: 'rt.interrupts()', type: T.void };
      case 'min': case 'max': { need(2); const ct = common(A[0].type, A[1].type); return { code: `Math.${name}(${conv(A[0].code, A[0].type, ct)},${conv(A[1].code, A[1].type, ct)})`, type: ct }; }
      case 'abs': case 'fabs': { need(1); return { code: `Math.abs(${A[0].code})`, type: A[0].type.k === 'float' || name === 'fabs' ? T.f : promote(A[0].type) }; }
      case 'constrain': { need(3); const t = A[0].type.k === 'float' ? T.f : promote(A[0].type); return { code: `rt.constrain(${A[0].code},${A[1].code},${A[2].code})`, type: t }; }
      case 'map': {
        need(5);
        const fl = A.some(a => a.type.k === 'float');
        return { code: `rt.map(${A.map(a => a.code).join(',')},${fl},${line})`, type: fl ? T.f : T.i32 };
      }
      case 'sq': need(1); return { code: `((${A[0].code})*(${A[0].code}))`, type: A[0].type.k === 'float' ? T.f : promote(A[0].type) };
      case 'sqrt': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos': case 'atan': case 'exp': case 'log': case 'floor': case 'ceil': case 'log10':
        need(1); return { code: `Math.${name}(${A[0].code})`, type: T.f };
      case 'round': need(1); return { code: `rt.round(${A[0].code})`, type: T.f };
      case 'pow': need(2); return { code: `Math.pow(${A[0].code},${A[1].code})`, type: T.f };
      case 'atan2': need(2); return { code: `Math.atan2(${A[0].code},${A[1].code})`, type: T.f };
      case 'random': need(1, 2); return { code: `rt.random(${num(0)}${A[1] ? ',' + num(1) : ''})`, type: T.i32 };
      case 'randomSeed': need(1); return { code: `rt.randomSeed(${num(0)})`, type: T.void };
      case 'bitRead': need(2); return { code: `(((${num(0)})>>(${num(1)}))&1)`, type: T.i32 };
      case 'tone': case 'noTone': this.err(`'${name}' is not simulated (the kit has no buzzer output)`, line); break;
      case 'isnan': need(1); return { code: `(isNaN(${A[0].code})?1:0)`, type: T.bool };
    }
    const hit = closest(name, [...ALL_BUILTINS, ...this.funcs.keys()]);
    this.err(`'${name}' was not declared in this scope.${didYouMean(hit, n => n + '()')}`, line);
  }
  member(m, args, line) {
    line = line || m.line;
    // Serial.xxx
    if (m.a.kind === 'id' && (m.a.name === 'Serial' || m.a.name === 'SerialUSB')) {
      if (args === null) this.err(`Serial.${m.name} must be called as a function`, m.line);
      return this.serialCall(m.name, args, line);
    }
    if (m.a.kind === 'id' && /^Serial[1-8]$/.test(m.a.name)) this.err(`${m.a.name} (hardware UART) is not simulated; use Serial for the USB monitor`, line);
    if (m.a.kind === 'id' && m.a.name === 'Wire') {
      const A = this.argv(args || []);
      switch (m.name) {
        case 'begin': case 'setClock': case 'end': return { code: 'void 0', type: T.void };
        case 'beginTransmission': return { code: `rt.wireBegin(${A[0] ? A[0].code : 0})`, type: T.void };
        case 'endTransmission': return { code: `(yield* rt.wireEnd())`, type: T.u8 };
        case 'write': return { code: '1', type: T.u32 };
        case 'requestFrom': case 'available': return { code: '0', type: T.i32 };
        case 'read': return { code: '(-1)', type: T.i32 };
      }
      this.err(`Wire.${m.name} is not simulated; the LIDAR is available through robot.readLIDAR()`, line);
    }
    if (m.a.kind === 'id' && (m.a.name === 'SPI' || m.a.name === 'SPI1')) this.err(`${m.a.name} is not simulated; connector #8 is simulated as digital inputs readButton(4..7)`, line);
    const obj = this.expr(m.a);
    const A = args ? this.argv(args) : null;
    const need = (n, mx = n) => { if (!A || A.length < n || A.length > mx) this.err(`'${m.name}' expects ${n === mx ? n : `${n} to ${mx}`} argument(s)`, line); };
    const num = i => conv(A[i].code, A[i].type, A[i].type.k === 'float' ? T.f : T.i64, line);
    if (obj.type.k === 'obj' && obj.type.cls === 'me2110') {
      if (args === null) this.err(`robot.${m.name} must be called as a function`, line);
      this.info.libCalls.push({ fn: this.curFn, name: `robot.${m.name}`, line, args: args.map(a => this.constEval(a)) });
      const L = `rt.lib`;
      switch (m.name) {
        case 'digital': need(2); this.info.writes.push({ kind: 'digital', ch: this.constEval(args[0]), val: this.constEval(args[1]), line, fn: this.curFn }); return { code: `${L}.digital(${num(0)},${num(1)},${line})`, type: T.void };
        case 'moveMotor': need(3); this.info.writes.push({ kind: 'motor', ch: this.constEval(args[0]), dir: this.constEval(args[1]), val: this.constEval(args[2]), line, fn: this.curFn }); return { code: `${L}.moveMotor(${num(0)},${num(1)},${num(2)},${line})`, type: T.void };
        case 'readButton': need(1); this.noteRead(`button${this.constEval(args[0]) ?? '?'}`, line); return { code: `${L}.readButton(${num(0)},${line})`, type: T.i32 };
        case 'trackCircuit': need(0); this.noteRead('track', line); return { code: `${L}.trackCircuit(${line})`, type: T.i32 };
        case 'readPOT': need(0); this.noteRead('pot', line); return { code: `${L}.readPOT()`, type: T.i32 };
        case 'readUltrasonic': need(0); this.noteRead('ultrasonic', line); return { code: `(yield* ${L}.readUltrasonic(${line}))`, type: T.i32 };
        case 'readLIDAR': need(0); this.noteRead('lidar', line); return { code: `(yield* ${L}.readLIDAR(${line}))`, type: T.i32 };
        case 'ultrasonicReady': need(0); return { code: `(yield* ${L}.ultrasonicReady(${line}))`, type: T.bool };
        case 'lidarReady': need(0); return { code: `(yield* ${L}.lidarCheck(${line}))`, type: T.bool };   // lidarReady in the runtime is the sensor's state
        case 'debounceInputs': need(1); return { code: `${L}.debounceInputs(${num(0)},${line})`, type: T.void };
        case 'competitionMode': if (A.length === 0) return { code: `${L}.compMode`, type: T.bool }; need(1); return { code: `${L}.competitionMode(${num(0)},${line})`, type: T.void };
        case 'doEncoder': need(0); return { code: `${L}.doEncoder()`, type: T.void };
        case 'encoderCount': need(0); return { code: `${L}.encoderCount()`, type: T.i32 };
        case 'encoderDir': need(0); return { code: `${L}.encoderDir()`, type: T.i32 };
        // telemetry (library v1.2.0): no effect in the simulator, recorded so the Hardware view can name what the Teensy sends
        case 'telemetry': need(1); this.info.telemetry = true; return { code: 'void 0', type: T.void };
        case 'watch': {
          need(2);
          if (args[0].kind !== 'str') this.err('robot.watch() takes a name in quotes first, for example robot.watch("driveState", driveState)', line);
          const target = args[1];
          const sym = target.kind === 'id' ? this.lookup(target.name) : null;
          if (!sym || !sym.global) this.err('robot.watch() takes a global variable second, for example robot.watch("driveState", driveState)', line);
          const t = sym.type;
          if (!(t.k === 'int' || t.k === 'float' || t.k === 'bool')) this.err(`robot.watch() takes a global number, bool or enum variable, not a String, array or struct ('${target.name}' is ${describeType(t)})`, line);
          (this.info.watches || (this.info.watches = [])).push({ label: args[0].v, var: target.name, line });
          return { code: 'void 0', type: T.void };
        }
      }
      const objName = m.a.kind === 'id' ? m.a.name : 'robot';
      this.err(`'class me2110' has no member named '${m.name}'.${didYouMean(closest(m.name, MEMBERS.me2110), n => `${objName}.${n}()`)}`, line);
    }
    if (obj.type.k === 'obj' && obj.type.cls === 'IntervalTimer') {
      switch (m.name) {
        case 'begin': {
          need(2);
          if (!A[0].fnName) this.err('IntervalTimer begin() needs the name of a function', line);
          return { code: `${obj.code}.begin(F_${A[0].fnName},${num(1)},${JSON.stringify(A[0].fnName)},${line})`, type: T.bool };
        }
        case 'update': need(1); return { code: `${obj.code}.update(${num(0)})`, type: T.void };
        case 'end': need(0); return { code: `${obj.code}.end()`, type: T.void };
        case 'priority': need(1); return { code: 'void 0', type: T.void };
      }
      this.err(`'class IntervalTimer' has no member named '${m.name}'.${didYouMean(closest(m.name, MEMBERS.IntervalTimer), n => `${m.a.kind === 'id' ? m.a.name : 'timer'}.${n}()`)}`, line);
    }
    if (obj.type.k === 'String' || obj.type.k === 'cstr') {
      const s = obj.code;
      switch (m.name) {
        case 'length': return { code: `(${s}).length`, type: T.u32 };
        case 'toInt': return { code: `rt.toInt(${s})`, type: T.i32 };
        case 'toFloat': return { code: `rt.toFloat(${s})`, type: T.f };
        case 'c_str': return { code: s, type: T.cstr };
        case 'equals': need(1); return { code: `((${s})===rt.str(${A[0].code},'s')?1:0)`, type: T.bool };
        case 'indexOf': need(1, 2); return { code: `(${s}).indexOf(rt.str(${A[0].code},${JSON.stringify(typeTag(A[0].type))})${A[1] ? ',' + A[1].code : ''})`, type: T.i32 };
        case 'substring': need(1, 2); return { code: `(${s}).substring(${A[0].code}${A[1] ? ',' + A[1].code : ''})`, type: T.str };
        case 'trim': return { code: `void 0`, type: T.void };
        case 'charAt': need(1); return { code: `rt.strAt(${s},${A[0].code})`, type: T.i8 };
        case 'startsWith': need(1); return { code: `((${s}).startsWith(${A[0].code})?1:0)`, type: T.bool };
        case 'endsWith': need(1); return { code: `((${s}).endsWith(${A[0].code})?1:0)`, type: T.bool };
        case 'toUpperCase': case 'toLowerCase': this.err(`String.${m.name}() modifies the string in place and is not simulated`, line); break;
      }
      this.err(`String has no member named '${m.name}' in the Logic Sandbox.${didYouMean(closest(m.name, MEMBERS.String), n => `.${n}()`)}`, line);
    }
    this.err(`Request for member '${m.name}' in something that is not an object`, line);
  }
  noteRead(what, line) {
    this.info.setupReads.push({ fn: this.curFn, what, line });
  }
  serialCall(name, args, line) {
    const A = this.argv(args);
    const tag = a => JSON.stringify(typeTag(a.type));
    switch (name) {
      case 'begin': return { code: 'void 0', type: T.void };
      case 'end': case 'flush': case 'clear': return { code: 'void 0', type: T.void };
      case 'print': case 'println': {
        if (!A.length) return { code: `rt.serial.print(${name === 'println'},"",'s')`, type: T.u32 };
        if (A[0].type.k === 'array') this.err('Serial.print of an array is not supported; print elements one at a time', line);
        return { code: `rt.serial.print(${name === 'println'},${A[0].code},${tag(A[0])},${A[1] ? A[1].code : 'undefined'},${line})`, type: T.u32 };
      }
      case 'write': return { code: `rt.serial.write(${A[0] ? A[0].code : '0'},${line})`, type: T.u32 };
      case 'printf': {
        if (!A.length || A[0].type.k !== 'cstr') this.err('Serial.printf needs a format string', line);
        return { code: `rt.serial.printf(${A.map(a => a.code).join(',')})`, type: T.u32 };
      }
      case 'available': return { code: '0', type: T.i32 };
      case 'read': case 'peek': return { code: '(-1)', type: T.i32 };
      case 'availableForWrite': return { code: '6144', type: T.i32 };
      case 'dtr': return { code: '1', type: T.bool };
    }
    const hit = closest(name, MEMBERS.Serial);
    this.err(hit ? `Serial has no member named '${name}'.${didYouMean(hit, n => `Serial.${n}()`)}` : `Serial.${name} is not supported in the Logic Sandbox`, line);
  }
}
function arrName(e) { return e.kind === 'id' ? e.name : (e.kind === 'index' ? arrName(e.a) : 'array'); }
function defaultVal(t) {
  if (t.k === 'String' || t.k === 'cstr') return '""';
  if (t.k === 'array') return `[]`;
  if (t.k === 'obj') return 'null';
  return '0';
}
function describeType(t) {
  if (t.k === 'array') return `${describeType(t.of)}[${t.dims.join('][')}]`;
  if (t.k === 'obj') return t.cls;
  if (t.k === 'float') return t.dbl ? 'double' : 'float';
  if (t.k === 'bool') return 'bool';
  if (t.enumName) return t.enumName;
  return t.name || t.k;
}
const BUILTIN_FNS = new Set(['millis', 'micros', 'delay', 'delayMicroseconds', 'digitalRead', 'digitalWrite', 'analogRead', 'analogWrite', 'pinMode']);
const ALL_BUILTINS = ['pinMode', 'digitalWrite', 'digitalRead', 'analogRead', 'analogWrite', 'analogReadResolution', 'analogWriteResolution',
  'analogWriteFrequency', 'millis', 'micros', 'delay', 'delayMicroseconds', 'pulseIn', 'attachInterrupt', 'detachInterrupt', 'digitalPinToInterrupt',
  'noInterrupts', 'interrupts', 'min', 'max', 'abs', 'constrain', 'map', 'sq', 'sqrt', 'sin', 'cos', 'tan', 'atan2', 'pow', 'random', 'randomSeed',
  'round', 'floor', 'ceil', 'fabs', 'bitRead', 'isnan', 'yield'];
const MEMBERS = {
  me2110: ['digital', 'moveMotor', 'readButton', 'trackCircuit', 'readPOT', 'readUltrasonic', 'readLIDAR', 'ultrasonicReady', 'lidarReady', 'debounceInputs', 'competitionMode', 'doEncoder', 'encoderCount', 'encoderDir', 'telemetry', 'watch'],
  Serial: ['begin', 'end', 'print', 'println', 'printf', 'write', 'available', 'read', 'peek', 'flush'],
  IntervalTimer: ['begin', 'update', 'end', 'priority'],
  String: ['length', 'toInt', 'toFloat', 'c_str', 'equals', 'indexOf', 'substring', 'charAt', 'startsWith', 'endsWith'],
};
// Levenshtein distance, case-insensitive
function editDistance(a, b) {
  a = a.toLowerCase(); b = b.toLowerCase();
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // swapped letters
  }
  return d[m][n];
}
// Best close match, or null. Returns {name, caseOnly}.
function closest(name, candidates) {
  let best = null, bestD = Infinity;
  for (const c of new Set(candidates)) {
    if (!c || c === name) continue;
    if (c.toLowerCase() === name.toLowerCase()) return { name: c, caseOnly: true };
    const d = editDistance(name, c);
    if (d < bestD) { bestD = d; best = c; }
  }
  const limit = Math.max(1, Math.floor(name.length / 3));
  if (best !== null && bestD <= limit) return { name: best, caseOnly: false };
  // abbreviations: same first and last 4 letters (compMode -> competitionMode)
  if (name.length >= 6) {
    const lo = name.toLowerCase(), head = lo.slice(0, 4), tail = lo.slice(-4);
    const abbr = [...new Set(candidates)].filter(c => c && c.length > name.length && c.toLowerCase().startsWith(head) && c.toLowerCase().endsWith(tail));
    if (abbr.length === 1) return { name: abbr[0], caseOnly: false };
  }
  return null;
}
function didYouMean(hit, show) {
  if (!hit) return '';
  return hit.caseOnly ? ` C++ is case-sensitive. Did you mean ${show(hit.name)}?` : ` Did you mean ${show(hit.name)}?`;
}

// Finds unmatched (), [] and {} before parsing, and points at the opening line.
function checkBrackets(toks, text) {
  const lines = text.split('\n');
  const indent = ln => { const l = lines[ln - 1] || ''; return l.length - l.trimStart().length; };
  const firstOnLine = (k) => k === 0 || toks[k - 1].line !== toks[k].line;
  const OPEN = { '(': ')', '[': ']', '{': '}' }, CLOSE = { ')': '(', ']': '[', '}': '{' };
  const stack = [], pairs = [];
  const what = { '(': 'parenthesis (', '[': 'bracket [', '{': 'brace {' };
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.t !== 'op') continue;
    const top = stack[stack.length - 1];
    // ';' or '{' while a ( or [ is still open (outside a for header) means a missing ) or ]
    if ((t.v === ';' || t.v === '{') && top && (top.v === '(' || top.v === '[') && !top.forHead) {
      throw new CompileError(`Missing ${OPEN[top.v]} on line ${top.line}: the ${what[top.v]} opened there is not closed before '${t.v}'.`, top.line);
    }
    if (OPEN[t.v]) { stack.push({ v: t.v, line: t.line, k, forHead: t.v === '(' && toks[k - 1] && toks[k - 1].v === 'for' }); continue; }
    if (CLOSE[t.v]) {
      if (!top) throw new CompileError(`Extra ${t.v} on line ${t.line}: there is no open ${CLOSE[t.v]} for it to close.`, t.line);
      if (top.v !== CLOSE[t.v]) {
        // closer whose opener is not open at all: it is extra
        if (!stack.some(x => x.v === CLOSE[t.v])) throw new CompileError(`Extra ${t.v} on line ${t.line}: there is no open ${CLOSE[t.v]} for it to close.`, t.line);
        throw new CompileError(`Missing ${OPEN[top.v]}: the ${what[top.v]} on line ${top.line} is not closed before the ${t.v} on line ${t.line}.`, top.line);
      }
      stack.pop();
      if (t.v === '}') pairs.push({ open: top, closeLine: t.line, closeK: k, alone: firstOnLine(k) });
    }
  }
  if (!stack.length) return;
  const un = stack[stack.length - 1];
  if (un.v !== '{') throw new CompileError(`Missing ${OPEN[un.v]}: the ${what[un.v]} on line ${un.line} is never closed.`, un.line);
  // A missing } shifts every later match. Indentation shows where it was dropped.
  pairs.sort((x, y) => x.closeK - y.closeK);
  for (const pr of pairs) {
    if (!pr.alone) continue;
    const oi = indent(pr.open.line), ci = indent(pr.closeLine);
    if (ci < oi) {
      let before = pr.closeLine;
      for (let ln = pr.open.line + 1; ln < pr.closeLine; ln++) { const l = lines[ln - 1] || ''; if (l.trim() && indent(ln) <= oi && !l.trim().startsWith('}')) { before = ln; break; } }
      throw new CompileError(`Missing }: the { on line ${pr.open.line} is probably never closed. By indentation, its block ends just before line ${before}. Every { needs a matching }.`, pr.open.line);
    }
  }
  throw new CompileError(`Missing }: the { on line ${stack[0].line} is never closed. Every { needs a matching }.`, stack[0].line);
}

function compile(src) {
  const pp = preprocess(src);
  const toks = lex(pp);
  checkBrackets(toks, pp.text);
  const parser = new Parser(toks);
  const ast = parser.program();
  const cg = new Codegen(ast, src);
  const js = cg.gen();
  // L is a fast local alias for rt.L inside every generated function
  const factory = new Function('rt', `"use strict";const L = rt.L;\n${js}`);
  return { factory, js, ast, info: cg.info, includes: pp.includes };
}

const api = { compile, CompileError, preprocess, lex, reservedName, NAMES_ANYWHERE, NAMES_GLOBAL };
if (typeof module !== 'undefined') module.exports = api;
if (typeof window !== 'undefined') window.SandboxCompiler = api;
