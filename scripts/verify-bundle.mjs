import { readFileSync } from "node:fs";
const code = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");

// 1) 必须是 ModuleLoader 包裹格式
if (!code.includes("window.__ModuleLoader__.load(")) {
  console.error("FAIL: 不是 __ModuleLoader__ 包裹格式（被 tsc 的 ESM 产物覆盖了）");
  process.exit(1);
}
if (/^\s*import\s/m.test(code)) {
  console.error("FAIL: 产物里还有 ESM import 语句");
  process.exit(1);
}

// 2) 模拟加载器执行工厂，require 返回桩
const requested = [];
const stub = new Proxy({}, { get: (t, k) => (k === "__esModule" ? true : () => {}) });
const React = await import("react");
const jsx = await import("react/jsx-runtime");
function require(id) {
  requested.push(id);
  if (id === "react") return React;
  if (id === "react/jsx-runtime") return jsx;
  if (id === "react-dom") return stub;
  return stub;
}
let registered;
globalThis.window = { __ModuleLoader__: { load: (m) => { registered = m; } } };
new Function(code)();

if (!registered) { console.error("FAIL: 工厂未注册"); process.exit(1); }
const mod = registered.factory(require);

const ok = [];
if (registered.id !== "dsh-plugin-capability-panel") { console.error("FAIL: id 不符:", registered.id); process.exit(1); }
ok.push(`id = ${registered.id}`);
if (typeof mod.apply !== "function") { console.error("FAIL: 缺 apply"); process.exit(1); }
ok.push("apply = function");
if (!Array.isArray(mod.inject)) { console.error("FAIL: 缺 inject 数组"); process.exit(1); }
ok.push(`inject = [${mod.inject.join(", ")}]`);
ok.push(`require 注入的模块 = [${[...new Set(requested)].join(", ")}]`);

// 3) inject 声明的服务名必须都是裸名（不带前缀）
const bad = mod.inject.filter((s) => s.includes("/") || s.includes("@"));
if (bad.length) { console.error("FAIL: inject 里混入了包名:", bad); process.exit(1); }

console.log("PASS\n" + ok.map((l) => "  " + l).join("\n"));
