import { describe, expect, it } from "vitest";
import { extractMeta } from "../lib/workflow/meta.ts";

describe("workflow meta extraction", () => {
  it("提取合法 meta 并剥离 export", () => {
    const script = `export const meta = { name: 'demo', description: '演示' }\nreturn 1 + 1`;
    const { meta, body } = extractMeta(script);
    expect(meta.name).toBe("demo");
    expect(meta.description).toBe("演示");
    expect(body).not.toMatch(/export\s+const\s+meta/);
    expect(body).toMatch(/const meta =/);
  });

  it("剥离 export default 转成入口调用，杂散 export 前缀剥成局部声明", () => {
    const script = `export const meta = { name: 'x', description: 'd' }\nexport const helper = 1\nexport default async function(api){ return helper }`;
    const { body } = extractMeta(script);
    expect(body).not.toMatch(/export\s+default/);
    expect(body).not.toMatch(/export\s+const\s+helper/);
    expect(body).toMatch(/__wf_default/); // export default 被转成入口变量 + 调用
  });

  it("meta 含 phases 数组也能解析", () => {
    const script = `export const meta = { name: 'a', description: 'b', phases: [{ title: 'X' }] }\nreturn []`;
    const { meta } = extractMeta(script);
    expect(meta.phases).toEqual([{ title: "X" }]);
  });

  it("rejects computed meta values instead of evaluating them", () => {
    expect(() => extractMeta(`export const meta = { name: 'x'.toUpperCase(), description: 'd' }\nreturn 1`))
      .toThrow(/workflow meta/);
  });

  it("requires the leading meta declaration value to be an object literal", () => {
    expect(() => extractMeta(`export const meta = sideEffect({ name: 'x', description: 'd' })\nreturn 1`))
      .toThrow(/workflow meta/);
    expect(() => extractMeta(`// export const meta = { name: 'x', description: 'd' }\nexport const meta = { name: 'x', description: 'd' }`))
      .toThrow(/workflow script/);
  });

  it("rejects prototype-polluting meta keys", () => {
    expect(() => extractMeta(`export const meta = { __proto__: { name: 'x', description: 'd' } }\nreturn 1`))
      .toThrow(/workflow meta/);
  });

  it("leaves export-like text inside comments and strings untouched", () => {
    const script = `export const meta = { name: 'x', description: 'd' }
const text = "export default should stay text";
// export default should stay comment
return text;`;
    const { body } = extractMeta(script);
    expect(body).toContain('"export default should stay text"');
    expect(body).toContain("// export default should stay comment");
    expect(body).not.toContain("__wf_default");
  });

  it("leaves export-like text inside regex literals untouched", () => {
    const script = `export const meta = { name: 'x', description: 'd' }
const defaultRe = /export default/;
const namedRe = /export const helper/;
return defaultRe.test("export default") && namedRe.test("export const helper");`;
    const { body } = extractMeta(script);
    expect(body).toContain("/export default/");
    expect(body).toContain("/export const helper/");
    expect(body).not.toContain("__wf_default");
  });

  it("leaves export-like text inside regex literals after line comments untouched", () => {
    const script = `export const meta = { name: 'x', description: 'd' }
const defaultRe = // leading comment
/export default/;
return defaultRe.test("export default");`;
    const { body } = extractMeta(script);
    expect(body).toContain("/export default/");
    expect(body).not.toContain("__wf_default");
  });

  it("rejects excessively deep meta literals", () => {
    const deep = "[".repeat(80) + "]".repeat(80);
    expect(() => extractMeta(`export const meta = { name: 'x', description: 'd', phases: ${deep} }\nreturn 1`))
      .toThrow(/workflow meta/);
  });

  it("缺 meta 抛错", () => {
    expect(() => extractMeta(`return 1`)).toThrow(/必须以 export const meta/);
  });

  it("meta 缺 name/description 抛错", () => {
    expect(() => extractMeta(`export const meta = { name: 'x' }\nreturn 1`)).toThrow(/name 和 description/);
  });

  it("空脚本抛错", () => {
    expect(() => extractMeta("")).toThrow(/不能为空/);
  });
});
