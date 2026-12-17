window.__ModuleLoader__.load({
	id: "dsh-plugin-capability-panel",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/channel.ts
		/**
		* RPC 通道名常量——宿主端与浏览器端共享的唯一通道标识。
		*
		* 面板的宿主服务（skills / mcp 两个域）与浏览器客户端之间不开放插件的
		* `/api` 单次路由表（见 remote.ts 的详细说明），统一走这条泛型通道通信：
		*
		*   - 宿主端：在 `webServer` 上挂前缀路由（见 remote.ts 的 mountRpcChannel，
		*     不用 `connection.rpc.handle`——当前宿主版本里它拿不到 `webServer`）；
		*   - 客户端：`ctx.get("connection").rpc.call("/capability-panel", endpoint,
		*     payload, signal)`（宿主端实现的就是这条通道的线上信封）。
		*
		* 两端源码各自 import 这个常量，而不是各自硬编码字符串，避免通道名拼写漂移：
		* 改名只需要动这一处。
		*
		* @module dsh-plugin-capability-panel/channel
		*/
		const CHANNEL = "/capability-panel";
		// src/client/api-adapter.ts
		/**
		* `CapabilityPanelApi` 的 Web 客户端适配器：每个调用都走插件自有 RPC 通道
		* （`/capability-panel`，见 channel.ts），endpoint 按域前缀命名
		* （`skills.*` / `mcp.*`，见 remote.ts 的路由表）。
		*
		* 这里负责：包上信封 → 调用通道 → 解信封（失败抛错）→ 把宿主返回的
		* 普通对象投影成客户端类型（见 toSummary）。
		*
		* @module dsh-plugin-capability-panel/client/api-adapter
		*/
		/** 构建传输无关的面板 API（RPC 实现）。 */
		function createPanelApi(deps) {
			/** 调用一次宿主 RPC，并把响应归一成与旧信封同构的 RawResult。 */
			async function rpc(endpoint, payload, signal) {
				const raw = await deps.rpc.call(CHANNEL, endpoint, payload, signal);
				if (raw && typeof raw === "object" && "ok" in raw) {
					const record = raw;
					if (record.ok === true && record.value !== null && typeof record.value === "object") {
						const inner = record.value;
						if (inner.ok === false && Array.isArray(inner.errors)) {
							const { ok: _ok, errors, ...rest } = inner;
							return {
								ok: false,
								errors,
								...rest
							};
						}
						return raw;
					}
					return {
						ok: false,
						errors: Array.isArray(record.errors) ? record.errors : [typeof record.message === "string" ? record.message : "操作失败"]
					};
				}
				return {
					ok: false,
					errors: [`unexpected response from ${CHANNEL}`]
				};
			}
			/**
			* 解开双层信封：宿主编排层把业务结果（CreateResult / TransferResult 等
			* 自带 ok/errors 的形状）包进 RPC 信封 `{ ok: true, value }`，所以信封
			* ok 不代表业务成功。value 自身带 ok 字段时以业务层为准。
			*/
			function unwrap(result) {
				if (result.ok && result.value !== null && typeof result.value === "object" && "ok" in result.value) return result.value;
				return result;
			}
			return {
				skills: {
					/** 列表：把宿主返回的普通对象逐条投影成 ClientSkillSummary。 */
					async list() {
						const result = await rpc("skills.list", { cwd: deps.currentWorkspaceCwd() });
						if (!result.ok) throw new Error(result.errors.join("; "));
						return result.value.filter((v) => v !== null && typeof v === "object").map(toSummary);
					},
					/** 详情：宿主可能返回 undefined（不存在）。 */
					async read(name) {
						const result = await rpc("skills.read", {
							name,
							cwd: deps.currentWorkspaceCwd()
						});
						if (!result.ok) throw new Error(result.errors.join("; "));
						const detail = result.value;
						if (detail === void 0) return void 0;
						return detail;
					},
					async create(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.create", {
							...input,
							cwd
						}));
					},
					async update(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.update", {
							...input,
							cwd
						}));
					},
					async remove(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.remove", {
							...input,
							cwd
						}));
					},
					/** 一键启用/禁用：与服务端同名词条一致，直接返回信封。 */
					async setEnabled(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.setEnabled", {
							...input,
							cwd
						}));
					},
					/** 细粒度调节调用方式（模型/用户两个方向分别开关）：与服务端同名词条一致。 */
					async setInvocation(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.setInvocation", {
							...input,
							cwd
						}));
					},
					/** 上传安装：解开信封后投影成 InstallResult。 */
					async installUpload(input) {
						const cwd = deps.currentWorkspaceCwd();
						return toInstallResult(unwrap(await rpc("skills.install", {
							...input,
							cwd
						})));
					},
					/** 宿主路径安装。 */
					async installFromPath(input) {
						const cwd = deps.currentWorkspaceCwd();
						return toInstallResult(unwrap(await rpc("skills.install", {
							...input,
							cwd
						})));
					},
					/** URL 下载安装（GitHub 仓库 / .zip / raw .md）。 */
					async installFromUrl(input) {
						const cwd = deps.currentWorkspaceCwd();
						return toInstallResult(unwrap(await rpc("skills.install", {
							...input,
							cwd
						})));
					},
					/** 导入全局 skill 到当前项目：与服务端同名词条一致，直接返回信封（existed/path 字段透传）。 */
					async importToProject(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.importToProject", {
							...input,
							cwd
						}));
					},
					/** 在本项目内禁用某个全局 skill（shadow stub）：与服务端同名词条一致（existed 字段透传）。 */
					async disableInProject(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.disableInProject", {
							...input,
							cwd
						}));
					},
					/** 恢复全局 skill 在本项目可用（删除 shadow stub，幂等）。 */
					async enableInProject(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.enableInProject", {
							...input,
							cwd
						}));
					},
					/** 导出为文件清单：解开信封后按宿主返回的形状投影。 */
					async exportFiles(input) {
						const cwd = deps.currentWorkspaceCwd();
						const result = unwrap(await rpc("skills.export", {
							...input,
							cwd
						}));
						if (!result.ok) return {
							ok: false,
							errors: result.errors
						};
						const self = result;
						if (!Array.isArray(self.files)) return {
							ok: false,
							errors: ["export returned no files"]
						};
						return {
							ok: true,
							name: typeof self.name === "string" ? self.name : input.name,
							format: self.format === "directory" ? "directory" : "flat",
							files: self.files
						};
					},
					/** 导出到宿主目录。 */
					async exportToPath(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("skills.export", {
							...input,
							cwd
						}));
					}
				},
				mcp: {
					/** 列表：宿主的合并视图直接可用，无需投影。 */
					async list() {
						const result = await rpc("mcp.list", { cwd: deps.currentWorkspaceCwd() });
						if (!result.ok) throw new Error(result.errors.join("; "));
						return result.value;
					},
					async upsert(input) {
						const cwd = deps.currentWorkspaceCwd();
						return rpc("mcp.upsert", {
							...input,
							cwd
						});
					},
					async upsertMany(input) {
						const cwd = deps.currentWorkspaceCwd();
						const result = await rpc("mcp.upsertMany", {
							...input,
							cwd
						});
						if (!result.ok) throw new Error(result.errors.join("; "));
						return result.value;
					},
					async remove(input) {
						const cwd = deps.currentWorkspaceCwd();
						return rpc("mcp.remove", {
							...input,
							cwd
						});
					},
					async setEnabled(input) {
						const cwd = deps.currentWorkspaceCwd();
						return rpc("mcp.setEnabled", {
							...input,
							cwd
						});
					},
					/** 导入全局 server 到当前项目：与服务端同名词条一致，直接返回信封（existed 字段透传）。 */
					async importToProject(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("mcp.importToProject", {
							...input,
							cwd
						}));
					},
					async status() {
						const result = await rpc("mcp.status", { cwd: deps.currentWorkspaceCwd() });
						if (!result.ok) throw new Error(result.errors.join("; "));
						return result.value;
					},
					/** 一次性探测：解开信封后直接返回宿主的 McpToolsResult 形状。 */
					async tools(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("mcp.tools", {
							...input,
							cwd
						}));
					},
					/** 强制重连：与服务端同名词条一致，直接返回信封。 */
					async reconnect(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("mcp.reconnect", {
							...input,
							cwd
						}));
					}
				},
				quickMessages: {
					/** 列表：宿主的合并视图直接可用，无需投影。 */
					async list() {
						const result = await rpc("quick.list", { cwd: deps.currentWorkspaceCwd() });
						if (!result.ok) throw new Error(result.errors.join("; "));
						return result.value;
					},
					async upsert(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("quick.upsert", {
							...input,
							cwd
						}));
					},
					async remove(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("quick.remove", {
							...input,
							cwd
						}));
					},
					async setEnabled(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("quick.setEnabled", {
							...input,
							cwd
						}));
					},
					/** 导入全局快捷消息到当前项目：与服务端同名词条一致，直接返回信封（existed 字段透传）。 */
					async importToProject(input) {
						const cwd = deps.currentWorkspaceCwd();
						return unwrap(await rpc("quick.importToProject", {
							...input,
							cwd
						}));
					}
				},
				overrides: {
					/** 读取当前项目的禁用声明全量（宿主侧无工作区时返回空清单）。 */
					async get() {
						const result = await rpc("overrides.get", { cwd: deps.currentWorkspaceCwd() });
						if (!result.ok) throw new Error(result.errors.join("; "));
						return result.value;
					},
					/** 切换某个全局能力在本项目的禁用状态（写回后由面板重拉列表刷新标记）。 */
					async toggle(domain, key) {
						return unwrap(await rpc("overrides.toggle", {
							cwd: deps.currentWorkspaceCwd(),
							domain,
							key
						}));
					}
				},
				workspaceLabel() {
					return deps.currentWorkspaceCwd() ?? "（无工作区）";
				},
				selectedProject() {
					return deps.selectedProject();
				},
				selectProject(path) {
					deps.selectProject(path);
				},
				projects() {
					return deps.listProjects();
				},
				subscribeWorkspace(listener) {
					return deps.subscribeWorkspace(listener);
				}
			};
		}
		/**
		* 把宿主返回的行对象投影成客户端摘要：
		* 调用策略是嵌套的 `invocation` 对象 → 拍平成两个布尔；
		* 其它字段做了宽松的字符串归一，防御宿主侧数据漂移。
		*/
		function toSummary(value) {
			const inv = value.invocation ?? {};
			return {
				name: String(value.name),
				description: String(value.description ?? ""),
				...typeof value.whenToUse === "string" ? { whenToUse: value.whenToUse } : {},
				modelInvocable: inv.modelInvocable !== false,
				userInvocable: inv.userInvocable !== false,
				source: String(value.source ?? "unknown"),
				format: value.format === "directory" ? "directory" : "flat",
				readOnly: value.readOnly === true,
				...typeof value.path === "string" ? { path: value.path } : {},
				...typeof value.root === "string" ? { root: value.root } : {},
				...value.shadowStub === true ? { shadowStub: true } : {},
				...value.projectShadow === "stub" || value.projectShadow === "skill" ? { projectShadow: value.projectShadow } : {}
			};
		}
		/** 把解开信封后的安装结果投影成 InstallResult（防御宿主侧数据漂移）。 */
		function toInstallResult(result) {
			if (!result.ok) return {
				ok: false,
				errors: result.errors
			};
			const self = result;
			return {
				ok: true,
				...typeof self.name === "string" ? { name: self.name } : {},
				...self.existed === true ? { existed: true } : {}
			};
		}
		// src/client/styles.ts
		/**
		* 客户端插件注入的纯 CSS（自包含，不依赖未验证的原语组件）。
		* 所有类名以 `skp-` 前缀避免与外层样式冲突。
		*
		* 设计语言：现代 / 扁平 / 简约。
		*   - 颜色集中在 `.skp-panel` 上的一组 `--skp-*` 设计令牌（全部回退到
		*     `--dsw-alias-*` 主题变量，外壳未定义时用中性色兜底）；
		*   - 控件一律扁平：无渐变、无重阴影，边界用 8% 透明度的细线；
		*   - 强调色只出现在主按钮、选中态与 project 标签上，其余界面保持中性灰；
		*   - 下拉框（SkpSelect，见 select.tsx）完全自绘：按钮 + fixed 弹出列表，
		*     不使用原生 <select>（其选项列表不可定制样式）。
		*
		* 注意：样式正文是一个整体模板字符串。为避免向注入样式里混入无效内容，
		* 模板字符串内部不要写注释；需要说明某段样式时，加在本文件 JS 层
		* （字符串外）即可。
		*
		* @module dsh-plugin-capability-panel/client/styles
		*/
		const SKP_CSS = `
.skp-panel{--skp-accent:var(--dsw-alias-state-business-primary,#4176e6);--skp-accent-hover:var(--dsw-alias-button-info-hover,color-mix(in srgb,var(--skp-accent) 88%,#000));--skp-accent-soft:var(--dsw-alias-state-business-tertiary,color-mix(in srgb,var(--skp-accent) 10%,transparent));--skp-on-accent:var(--dsw-alias-label-primary-foreground,#fff);--skp-success-soft:var(--dsw-alias-state-success-tertiary,color-mix(in srgb,var(--dsw-alias-state-success-primary,#189a52) 12%,transparent));--skp-warn-soft:var(--dsw-alias-state-warn-tertiary,color-mix(in srgb,var(--dsw-alias-state-warn-primary,#c26a0a) 12%,transparent));--skp-mask:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.45));--skp-text:var(--dsw-alias-label-primary,#1b1f26);--skp-text-2:var(--dsw-alias-label-secondary,#5b6472);--skp-text-3:var(--dsw-alias-label-tertiary,#8b95a1);--skp-border:var(--dsw-alias-border-l2,rgba(20,28,40,.08));--skp-border-strong:var(--dsw-alias-border-l3,rgba(20,28,40,.16));--skp-fill:var(--dsw-alias-bg-module-platform,#f2f4f7);--skp-hover:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));--skp-surface:var(--dsw-alias-bg-layer-1,#fff);--skp-success:var(--dsw-alias-state-success-primary,#189a52);--skp-warn:var(--dsw-alias-state-warn-primary,#c26a0a);--skp-error:var(--dsw-alias-state-error-primary,#d64545);--skp-radius:10px;--skp-radius-sm:8px;--skp-ease:cubic-bezier(.2,.8,.3,1);display:flex;flex-direction:column;height:100%;box-sizing:border-box;font:15px/1.55 var(--dsw-font-family,system-ui,sans-serif);color:var(--skp-text);background:var(--skp-surface);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2,rgba(0,0,0,.16));--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2,rgba(0,0,0,.28));}
.skp-panel *{box-sizing:border-box;}
.skp-header{flex:none;display:flex;flex-direction:column;gap:14px;padding:18px 20px 14px;border-bottom:1px solid var(--skp-border);}
.skp-title-row{display:flex;align-items:center;justify-content:space-between;gap:12px;}
.skp-title-main{display:flex;align-items:baseline;gap:10px;min-width:0;}
.skp-title-main h2{margin:0;font-size:17px;font-weight:600;letter-spacing:.01em;}
.skp-title-tools{display:flex;align-items:center;gap:10px;flex:none;min-width:0;}
.skp-workspace{font-size:12.5px;color:var(--skp-text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-close{flex:none;display:grid;place-items:center;width:30px;height:30px;background:none;border:none;border-radius:var(--skp-radius-sm);color:var(--skp-text-3);font-size:13px;line-height:1;cursor:pointer;transition:background-color .15s var(--skp-ease),color .15s var(--skp-ease);}
.skp-close:hover{background:var(--skp-hover);color:var(--skp-text);}
.skp-foot{position:relative;}
.skp-foot-btn{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;background:none;border:none;border-radius:var(--skp-radius-sm);font:inherit;font-size:14px;font-weight:500;color:var(--skp-text-2);cursor:pointer;text-align:left;transition:background-color .15s var(--skp-ease),color .15s var(--skp-ease);}
.skp-foot-btn:hover{background:var(--skp-hover);color:var(--skp-text);}
.skp-foot-icon{font-size:15px;line-height:1;}
.skp-foot-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-backdrop{position:fixed;z-index:89;inset:0;background:var(--skp-mask);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);}
.skp-popover{position:fixed;z-index:90;inset:0;margin:auto;width:74vw;height:84vh;min-width:820px;min-height:560px;border:1px solid var(--skp-border);border-radius:16px;box-shadow:0 24px 64px rgba(15,20,30,.22),0 4px 16px rgba(15,20,30,.1);overflow:hidden;background:var(--skp-surface);}
.skp-tabs{display:flex;gap:2px;padding:3px;background:var(--skp-fill);border-radius:var(--skp-radius);}
.skp-tab{flex:1;background:none;border:none;border-radius:var(--skp-radius-sm);padding:7px 16px;font:inherit;font-size:13px;font-weight:500;cursor:pointer;color:var(--skp-text-3);white-space:nowrap;transition:color .15s var(--skp-ease),background-color .15s var(--skp-ease),box-shadow .15s var(--skp-ease);}
.skp-tab:hover{color:var(--skp-text);}
.skp-tab-active{background:var(--skp-surface);color:var(--skp-text);box-shadow:0 1px 2px rgba(20,28,40,.08),0 0 0 1px var(--skp-border);}
.skp-search{width:100%;height:36px;padding:0 12px 0 36px;border:1px solid var(--skp-border);border-radius:var(--skp-radius-sm);font:inherit;font-size:13.5px;background:var(--skp-surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='%238b95a1' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3C/svg%3E") no-repeat 11px center/15px 15px;color:var(--skp-text);outline:none;transition:border-color .15s var(--skp-ease),box-shadow .15s var(--skp-ease);}
.skp-search::placeholder{color:var(--skp-text-3);}
.skp-search:focus-visible{border-color:var(--skp-border-strong);box-shadow:0 0 0 3px var(--dsw-alias-interactive-bg-active,rgba(20,28,40,.08));}
.skp-search::-webkit-search-cancel-button{cursor:pointer;}
.skp-status,.skp-error{padding:12px 18px;font-size:13.5px;}
.skp-status{color:var(--skp-text-3);}
.skp-error{color:var(--skp-error);background:color-mix(in srgb,var(--skp-error) 7%,transparent);white-space:pre-wrap;}
.skp-body{display:flex;flex:1;min-height:0;}
.skp-list{margin:0;padding:10px;list-style:none;flex:none;width:320px;overflow:auto;border-right:1px solid var(--skp-border);scrollbar-width:thin;scrollbar-color:var(--dsw-alias-scrollbar-bg-l2,rgba(0,0,0,.18)) transparent;}
.skp-list li+li{margin-top:3px;}
.skp-row{position:relative;display:flex;flex-direction:column;gap:5px;width:100%;text-align:left;background:none;border:none;border-radius:var(--skp-radius);padding:10px 14px;cursor:pointer;font:inherit;color:inherit;transition:background-color .12s var(--skp-ease);}
.skp-row:hover{background:var(--skp-hover);}
.skp-row-active,.skp-row-active:hover{background:var(--dsw-alias-interactive-bg-active,rgba(20,28,40,.08));}
.skp-row-name{display:flex;align-items:center;min-width:0;font-size:14px;font-weight:600;color:var(--skp-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-row-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:12px;color:var(--skp-text-3);}
.skp-tag{flex:none;padding:0 8px;border-radius:6px;font-size:11px;font-weight:600;line-height:19px;letter-spacing:.02em;}
.skp-tag-project{color:var(--skp-accent);background:var(--skp-accent-soft);}
.skp-tag-global{color:var(--skp-success);background:var(--skp-success-soft);}
.skp-tag-flat{color:var(--skp-text-3);background:var(--skp-fill);}
.skp-tag-directory{color:var(--skp-warn);background:var(--skp-warn-soft);}
.skp-tag-readonly{color:var(--skp-text-3);background:var(--skp-fill);}
.skp-tag-error{color:var(--skp-error);background:color-mix(in srgb,var(--skp-error) 8%,transparent);}
.skp-tag-warn{color:var(--skp-warn);background:var(--skp-warn-soft);}
.skp-row-desc{font-size:13px;line-height:1.5;color:var(--skp-text-3);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.skp-empty{color:var(--skp-text-3);padding:28px 12px;font-size:13.5px;text-align:center;list-style:none;}
.skp-detail{flex:1;min-width:0;overflow:auto;padding:22px 24px;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-scrollbar-bg-l2,rgba(0,0,0,.18)) transparent;}
.skp-detail-empty{height:100%;display:grid;place-items:center;text-align:center;font-size:13.5px;color:var(--skp-text-3);}
.skp-detail-card{font-size:14px;color:var(--skp-text-2);}
.skp-detail-card>h3{margin:0 0 16px;font-size:18px;font-weight:600;color:var(--skp-text);}
.skp-detail-head{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:10px;}
.skp-detail-head h3{margin:0;font-size:18px;font-weight:600;color:var(--skp-text);min-width:0;overflow:hidden;text-overflow:ellipsis;}
.skp-detail-fields{margin:0;display:flex;flex-direction:column;gap:2px;}
.skp-detail-fields dt{font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--skp-text-3);}
.skp-detail-fields dd{margin:0 0 14px;min-width:0;}
.skp-detail-fields dd+dt{margin-top:6px;padding-top:14px;border-top:1px solid var(--skp-border);}
.skp-detail-fields dd:last-child{margin-bottom:0;}
/* MCP 工具列表（详情卡内联展开）：小号代码体网格。 */
.skp-tools{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px;}
.skp-tools-item{font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:12px;line-height:20px;padding:2px 8px;background:var(--skp-fill);border-radius:6px;color:var(--skp-text-2);}
.skp-tools-item.is-more{background:transparent;border:1px dashed var(--skp-border);color:var(--skp-text-3);}
.skp-tools-more{margin:-10px 0 14px;font-size:12px;color:var(--skp-text-3);}
.skp-tools-more button{border:none;background:none;padding:0;font:inherit;color:var(--skp-link,var(--dsw-alias-link-primary,#4176e6));cursor:pointer;}
.skp-path{display:inline-block;word-break:break-all;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:13px;background:var(--skp-fill);border-radius:6px;padding:4px 8px;}
.skp-detail-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:18px;}
.skp-form .skp-detail-actions{margin-top:6px;}
.skp-invoke-btns{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
.skp-badge{flex:none;font-size:12px;font-weight:600;padding:4px 12px;border-radius:999px;background:var(--skp-fill);color:var(--skp-text-2);}
.skp-domain{display:flex;flex-direction:column;flex:1;min-height:0;}
.skp-subheader{flex:none;display:flex;align-items:center;gap:12px;padding:12px 18px;border-bottom:1px solid var(--skp-border);}
.skp-subheader .skp-tabs{flex:none;}
.skp-subheader .skp-search{flex:1;min-width:0;}
.skp-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:28px;padding:0 12px;border:1px solid var(--skp-border);border-radius:999px;background:transparent;color:var(--skp-text);font:inherit;font-size:12.5px;font-weight:500;line-height:18px;cursor:pointer;white-space:nowrap;transition:background-color .15s var(--skp-ease),color .15s var(--skp-ease),border-color .15s var(--skp-ease),opacity .15s var(--skp-ease);}
.skp-btn:hover:not(:disabled){background:var(--skp-hover);}
.skp-btn:focus-visible{outline:none;box-shadow:0 0 0 2px var(--skp-border-strong);}
.skp-btn:disabled{opacity:.4;cursor:default;}
.skp-btn-primary{background:var(--dsw-alias-button-primary-fill,var(--skp-text));border-color:transparent;color:var(--skp-on-accent);}
.skp-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,#2a2f3a);color:var(--skp-on-accent);}
.skp-btn-danger-ghost{border-color:transparent;color:var(--skp-error);}
.skp-btn-danger-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger,color-mix(in srgb,var(--skp-error) 8%,transparent));color:var(--skp-error);}
.skp-btn-danger{background:var(--skp-error);border-color:transparent;color:#fff;}
.skp-btn-danger:hover:not(:disabled){background:var(--skp-error);color:#fff;filter:brightness(.94);}
.skp-state-on{color:var(--skp-success);background:var(--skp-success-soft);border-color:transparent;}
.skp-state-on:hover:not(:disabled){background:color-mix(in srgb,var(--skp-success) 18%,transparent);}
.skp-state-off{color:var(--skp-text-3);background:var(--skp-fill);border-color:transparent;}
.skp-state-off:hover:not(:disabled){background:var(--skp-hover);}
.skp-state-partial{color:var(--skp-accent);background:var(--skp-accent-soft);border-color:transparent;}
.skp-state-partial:hover:not(:disabled){background:color-mix(in srgb,var(--skp-accent) 18%,transparent);}
.skp-subheader .skp-btn{height:32px;padding:0 14px;font-size:13px;}
.skp-form .skp-btn,.skp-modal-actions .skp-btn{height:32px;padding:0 14px;font-size:13px;}
.skp-dot{display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;margin-right:9px;background:var(--dsw-alias-border-l2,rgba(20,28,40,.2));}
.skp-dot-enabled{background:var(--skp-success);box-shadow:0 0 0 3px color-mix(in srgb,var(--skp-success) 18%,transparent);}
.skp-dot-partial{background:var(--skp-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--skp-accent) 18%,transparent);}
.skp-dd{position:relative;display:inline-block;min-width:0;}
.skp-dd-scope{max-width:250px;}
.skp-dd-btn{display:inline-flex;align-items:center;gap:8px;width:100%;height:34px;padding:0 30px 0 12px;border:1px solid var(--skp-border);border-radius:var(--skp-radius-sm);font:inherit;font-size:13px;background:var(--skp-surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238b95a1' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 10px center/12px 12px;color:var(--skp-text-2);cursor:pointer;outline:none;text-align:left;transition:border-color .15s var(--skp-ease),box-shadow .15s var(--skp-ease),color .15s var(--skp-ease);}
.skp-dd-btn:hover:not(:disabled){border-color:var(--skp-border-strong);color:var(--skp-text);}
.skp-dd-btn:focus-visible{border-color:var(--skp-border-strong);box-shadow:0 0 0 3px var(--dsw-alias-interactive-bg-active,rgba(20,28,40,.08));}
.skp-dd-btn:disabled{background:var(--skp-fill);color:var(--skp-text-3);cursor:default;}
.skp-dd-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-dd-pop{position:fixed;z-index:120;padding:5px;border:1px solid var(--skp-border);border-radius:10px;background:var(--skp-surface);box-shadow:0 12px 32px rgba(15,20,30,.16),0 2px 8px rgba(15,20,30,.08);overflow:auto;scrollbar-width:thin;}
.skp-dd-opt{display:flex;align-items:center;gap:8px;width:100%;padding:9px 10px;border:none;border-radius:7px;background:none;font:inherit;font-size:13.5px;color:var(--skp-text-2);cursor:pointer;text-align:left;transition:background-color .12s var(--skp-ease),color .12s var(--skp-ease);}
.skp-dd-opt:hover:not(:disabled){background:var(--skp-hover);color:var(--skp-text);}
.skp-dd-opt-active{color:var(--skp-text);background:var(--dsw-alias-interactive-bg-active,rgba(20,28,40,.08));font-weight:500;}
.skp-dd-opt:disabled{opacity:.45;cursor:default;}
.skp-dd-opt-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-dd-hint{margin-left:auto;flex:none;font-size:11.5px;color:var(--skp-text-3);}
.skp-dd-check{margin-left:auto;flex:none;font-size:12px;line-height:1;}
.skp-dd-hint+.skp-dd-check{margin-left:0;}
.skp-form{display:flex;flex-direction:column;gap:12px;}
.skp-form>.skp-tabs{align-self:stretch;}
.skp-field{display:flex;flex-direction:column;gap:5px;}
.skp-field .skp-dd{display:block;width:100%;}
.skp-field .skp-dd-btn{height:36px;font-size:13.5px;}
.skp-field-inline{flex-direction:row;align-items:center;gap:8px;font-size:13.5px;color:var(--skp-text-2);}
.skp-field-inline input[type="checkbox"]{width:15px;height:15px;margin:0;accent-color:var(--dsw-alias-brand-primary,var(--skp-text));cursor:pointer;}
.skp-field-label{font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--skp-text-3);}
.skp-input{width:100%;padding:8px 12px;border:1px solid var(--skp-border);border-radius:var(--skp-radius-sm);font:inherit;font-size:13.5px;background:var(--skp-surface);color:var(--skp-text);outline:none;transition:border-color .15s var(--skp-ease),box-shadow .15s var(--skp-ease);}
.skp-input:focus-visible{border-color:var(--skp-border-strong);box-shadow:0 0 0 3px var(--dsw-alias-interactive-bg-active,rgba(20,28,40,.08));}
.skp-input:disabled{background:var(--skp-fill);color:var(--skp-text-3);}
.skp-textarea{min-height:72px;resize:vertical;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:13px;line-height:1.5;}
.skp-subheader-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
.skp-note{font-size:13px;color:var(--skp-text-3);word-break:break-all;}
.skp-modal-overlay{position:fixed;z-index:95;inset:0;background:var(--skp-mask);display:grid;place-items:center;}
.skp-modal{width:520px;max-width:92vw;max-height:84vh;overflow:auto;display:flex;flex-direction:column;gap:16px;padding:22px;border:1px solid var(--skp-border);border-radius:14px;background:var(--skp-surface);box-shadow:0 24px 64px rgba(15,20,30,.22),0 4px 16px rgba(15,20,30,.1);scrollbar-width:thin;}
.skp-modal h3{margin:0;font-size:16px;font-weight:600;color:var(--skp-text);}
.skp-modal-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:6px;}
.skp-json-field{min-height:150px;font-size:12.5px;line-height:1.6;}
.skp-import-list{margin:0;padding:8px;list-style:none;display:flex;flex-direction:column;gap:6px;max-height:200px;overflow:auto;border:1px solid var(--skp-border);border-radius:var(--skp-radius-sm);scrollbar-width:thin;}
.skp-import-item{display:flex;align-items:center;gap:8px;min-width:0;}
.skp-import-name{flex:none;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:600;color:var(--skp-text);}
.skp-import-desc{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;color:var(--skp-text-3);}
.skp-import-note{margin-left:10px;flex:none;font-size:12px;color:var(--skp-text-3);}
.skp-import-note-add{color:var(--skp-success);}
.skp-import-note-over{color:var(--skp-warn);}
.skp-import-note-skip{color:var(--skp-text-3);}
.skp-composer-tools{display:inline-flex;align-items:center;gap:6px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-bg-module-platform,rgba(20,28,40,.04));}
.skp-composer-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#5b6472);cursor:pointer;transition:color .15s ease,background-color .15s ease;}
.skp-composer-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-btn svg{display:block;}
.skp-composer-btn-open{color:var(--dsw-alias-brand-primary,#4176e6);background:var(--dsw-alias-interactive-bg-active,rgba(20,28,40,.08));}
.skp-composer-btn-active{color:var(--dsw-alias-state-success-primary,#189a52);}
/* 弹层底色用"层级底色"（不透明），不用宿主菜单底色 --dsw-specific-menu：
   0.2.0-rc.1 起该菜单底色本身是半透明的（light #f8f9fa94≈58% / dark
   #43454a73≈45%，且只有 html[data-platform=darwin] 被覆盖成近不透明），
   宿主靠配套的 backdrop-filter: var(--dsw-menu-backdrop-filter) 磨砂兜底。
   本弹层不做磨砂，只抄 background 会直接透出下层文字。 */
.skp-composer-pop{position:absolute;bottom:calc(100% + 8px);left:0;z-index:119;width:280px;min-width:min(260px,100%);max-height:320px;display:flex;flex-direction:column;padding:4px;border:1px solid var(--dsw-alias-border-inverted,rgba(20,28,40,.1));border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:var(--dsw-shadow-lv3,0 12px 32px rgba(15,20,30,.16),0 2px 8px rgba(15,20,30,.08));font:14px/22px var(--dsw-font-family,system-ui,sans-serif);color:var(--dsw-alias-label-primary,#1b1f26);overflow:hidden;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2,rgba(0,0,0,.18));--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2,rgba(0,0,0,.28));}
.skp-composer-pop *{box-sizing:border-box;}
.skp-composer-head{flex:none;display:flex;align-items:center;min-height:26px;padding:6px 10px 2px;}
.skp-composer-title{flex:1;font-size:12px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-tertiary,#8a93a3);}
.skp-composer-body{min-height:0;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-scrollbar-bg-l2,rgba(0,0,0,.18)) transparent;}
.skp-composer-group{min-height:26px;padding:6px 10px 2px;font-size:12px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-tertiary,#8a93a3);}
.skp-composer-group:not(:first-child){margin-top:4px;}
.skp-composer-row{display:flex;align-items:center;gap:8px;min-height:40px;padding:8px 10px;border-radius:10px;font-size:14px;line-height:22px;}
.skp-composer-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-border-l2,rgba(20,28,40,.16));}
.skp-composer-dot-mounted{background:var(--dsw-alias-state-success-primary,#189a52);}
.skp-composer-dot-failed{background:var(--dsw-alias-state-error-primary,#d64545);}
.skp-composer-name{flex:1;min-width:0;font-size:14px;color:var(--dsw-alias-label-primary,#1b1f26);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-switch{position:relative;flex:none;width:30px;height:18px;}
.skp-switch input{position:absolute;inset:0;z-index:1;margin:0;opacity:0;cursor:pointer;}
.skp-switch-track{position:absolute;inset:0;border-radius:999px;background:var(--dsw-alias-border-l2,rgba(20,28,40,.16));transition:background-color .15s ease;}
.skp-switch-track::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 2px rgba(15,20,30,.2);transition:transform .15s ease;}
.skp-switch input:checked + .skp-switch-track{background:var(--dsw-alias-brand-primary,#4176e6);}
.skp-switch input:checked + .skp-switch-track::after{transform:translateX(12px);}
.skp-switch input:disabled{cursor:default;}
.skp-switch input:disabled + .skp-switch-track{opacity:.45;}
.skp-composer-empty{padding:12px 10px 14px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-dimmed,#9aa3b2);}
.skp-composer-empty code{font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));border-radius:4px;padding:1px 4px;}
.skp-composer-banner{margin:2px 6px 4px;padding:6px 8px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d64545) 8%,transparent);color:var(--dsw-alias-state-error-primary,#d64545);font-size:12px;line-height:18px;white-space:pre-wrap;}
.skp-composer-probe-chip{flex:none;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 8px;border-radius:999px;font-size:12px;line-height:16px;}
.skp-composer-probe-chip-ok{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#189a52) 10%,transparent);color:var(--dsw-alias-state-success-primary,#189a52);}
.skp-composer-probe-chip-fail{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d64545) 8%,transparent);color:var(--dsw-alias-state-error-primary,#d64545);}
/* 探测结果条：成功=绿底、失败沿用 banner 红底（默认类即红）。 */
.skp-composer-banner-ok{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#189a52) 10%,transparent);color:var(--dsw-alias-state-success-primary,#189a52);}
/* 弹层行内刷新按钮（一次性探测）。 */
.skp-composer-refresh{flex:none;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a93a3);font-size:14px;line-height:1;cursor:pointer;}
.skp-composer-refresh:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));color:var(--dsw-alias-label-primary,#1b1f26);}
.skp-composer-refresh:disabled{opacity:.4;cursor:default;}
.skp-composer-pop-skills{width:340px;}
.skp-composer-pop-quick{width:340px;}
.skp-composer-search{flex:none;width:calc(100% - 8px);height:30px;margin:2px 4px 4px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,rgba(20,28,40,.08));border-radius:8px;background:transparent;font:inherit;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary,#1b1f26);outline:none;transition:border-color .15s ease;}
.skp-composer-search::placeholder{color:var(--dsw-alias-label-dimmed,#9aa3b2);}
.skp-composer-search:focus-visible{border-color:var(--dsw-alias-border-l3,rgba(20,28,40,.16));}
.skp-composer-search::-webkit-search-cancel-button{cursor:pointer;}
.skp-composer-skill-row{display:flex;align-items:center;border-radius:10px;}
.skp-composer-skill-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-skill{flex:1;min-width:0;display:flex;align-items:center;gap:8px;min-height:40px;padding:8px 6px 8px 10px;border:none;border-radius:10px;background:none;font:inherit;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary,#1b1f26);text-align:left;cursor:pointer;transition:background-color .12s ease;}
.skp-composer-skill:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-skill:disabled{opacity:.45;cursor:default;}
.skp-composer-skill-name{flex:none;max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-composer-skill-desc{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8a93a3);}
.skp-composer-skill-send{flex:none;display:grid;place-items:center;width:28px;height:28px;margin:0 4px 0 0;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#5b6472);cursor:pointer;opacity:0;pointer-events:none;transition:opacity .12s ease,background-color .12s ease;}
.skp-composer-skill-row:hover .skp-composer-skill-send,.skp-composer-skill-row:focus-within .skp-composer-skill-send{opacity:1;pointer-events:auto;}
.skp-composer-skill-send:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-skill-send:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-alias-border-l3,rgba(20,28,40,.16));}
.skp-composer-skill-send svg{display:block;}
.skp-composer-quick-row{display:flex;align-items:center;border-radius:10px;}
.skp-composer-quick-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-quick-pick{flex:1;min-width:0;display:flex;align-items:center;gap:8px;min-height:40px;padding:8px 6px 8px 10px;border:none;border-radius:10px;background:none;font:inherit;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary,#1b1f26);text-align:left;cursor:pointer;transition:background-color .12s ease;}
.skp-composer-quick-pick:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-quick-pick:disabled{opacity:.45;cursor:default;}
.skp-composer-quick-send{flex:none;display:grid;place-items:center;width:28px;height:28px;margin:0 4px 0 0;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#5b6472);cursor:pointer;opacity:0;pointer-events:none;transition:opacity .12s ease,background-color .12s ease;}
.skp-composer-quick-row:hover .skp-composer-quick-send,.skp-composer-quick-row:focus-within .skp-composer-quick-send{opacity:1;pointer-events:auto;}
.skp-composer-quick-send:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(20,28,40,.05));}
.skp-composer-quick-send:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-alias-border-l3,rgba(20,28,40,.16));}
.skp-composer-quick-send svg{display:block;}
`;
		/**
		* 注入样式表（幂等：已存在同 id 的 style 标签则不重复注入）。
		* 返回清理函数，用于插件 stop / 卸载时移除标签。
		*/
		function installStyles() {
			const id = "dsh-capability-panel-css";
			if (typeof document !== "undefined" && document.querySelector(`style[data-plugin-css="${id}"]`) === null) {
				const tag = document.createElement("style");
				tag.dataset.plugin = "dsh-plugin-capability-panel";
				tag.dataset.pluginCss = id;
				tag.textContent = SKP_CSS;
				document.head.appendChild(tag);
				return () => tag.remove();
			}
			return () => void 0;
		}
		// src/mcp/entry-util.ts
		/**
		* 归类条目的传输方式：显式 `type` 优先；`url` 存在且无 command 视为 http。
		* 扩展的 `"sse"` 也归类为 http（桥接层统一走 streamable-http）。
		*/
		function transportOf(entry) {
			if (entry.type === "http" || entry.type === "sse") return "http";
			if (entry.type === "stdio") return "stdio";
			return typeof entry.url === "string" && entry.url.length > 0 && entry.command === void 0 ? "http" : "stdio";
		}
		/** 生成面板列表用的一行摘要：http 显示 URL，stdio 显示"命令 参数"。 */
		function summarizeEntry(entry) {
			if (transportOf(entry) === "http") return entry.url ?? "(missing url)";
			const args = (entry.args ?? []).join(" ");
			return [entry.command ?? "(missing command)", args].filter((part) => part.length > 0).join(" ");
		}
		/**
		* 校验面板提交的条目，返回问题列表；空列表表示可挂载。
		*
		* 检查项：键名非空且 ≤ 64 字符；stdio 必须有 command、args 必须是字符串数组；
		* http 必须有 url；env / headers 必须是"字符串值"的对象；timeoutMs 必须是正数。
		*/
		function validateEntry(key, entry) {
			const errors = [];
			if (key.trim().length === 0) errors.push("name must not be empty");
			if (key.length > 64) errors.push("name must be at most 64 characters");
			if (transportOf(entry) === "stdio") {
				if (typeof entry.command !== "string" || entry.command.trim().length === 0) errors.push("stdio server requires \"command\"");
				if (entry.args !== void 0 && !Array.isArray(entry.args)) errors.push("\"args\" must be an array of strings");
			} else if (typeof entry.url !== "string" || entry.url.trim().length === 0) errors.push("http server requires \"url\"");
			for (const [field, record] of [["env", entry.env], ["headers", entry.headers]]) {
				if (record === void 0) continue;
				if (record === null || typeof record !== "object" || Array.isArray(record)) {
					errors.push(`"${field}" must be an object of string values`);
					continue;
				}
				for (const [k, v] of Object.entries(record)) if (typeof v !== "string") errors.push(`"${field}.${k}" must be a string`);
			}
			if (entry.timeoutMs !== void 0 && (!Number.isFinite(entry.timeoutMs) || entry.timeoutMs <= 0)) errors.push("\"timeoutMs\" must be a positive number");
			return errors;
		}
		// src/client/modal.tsx
		/** 模态框外壳：标题 + 内容；点遮罩关闭（内容区点击已拦截）。 */
		function Modal({ title, children, onClose }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "skp-modal-overlay",
				onClick: onClose,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "skp-modal",
					role: "dialog",
					"aria-label": title,
					onClick: (e) => e.stopPropagation(),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: title }), children]
				})
			});
		}
		// src/client/select.tsx
		/**
		* 自绘下拉框（替代原生 <select>——原生的选项列表由浏览器渲染，
		* 无法定制样式，视觉与面板其余部分不一致）。
		*
		* 结构：触发按钮（.skp-dd-btn，带雪佛龙箭头）+ fixed 定位的弹出列表
		* （.skp-dd-pop）。弹出层用 getBoundingClientRect 锚定到按钮下方，
		* 因此不受父级 overflow:auto（如模态框）裁剪；列表项支持禁用、右侧
		* hint 与选中对勾。
		*
		* 关闭时机：点击组件外部（capture 阶段判定）、Esc、窗口滚动 / resize。
		*
		* @module dsh-plugin-capability-panel/client/select
		*/
		/**
		* 扁平风格下拉框。
		*
		* `className` 追加在根节点上（如头部作用域选择器的 `skp-dd-scope`
		* 限宽；表单字段内由 `.skp-field .skp-dd` 撑满整行）。
		*/
		function SkpSelect({ value, options, onChange, disabled, ariaLabel, title, className }) {
			const [anchor, setAnchor] = (0, react.useState)(null);
			const rootRef = (0, react.useRef)(null);
			const btnRef = (0, react.useRef)(null);
			const open = anchor !== null;
			const selected = options.find((option) => option.value === value);
			(0, react.useEffect)(() => {
				if (!open) return;
				const close = () => setAnchor(null);
				const onPointerDown = (event) => {
					if (rootRef.current !== null && event.target instanceof Node && !rootRef.current.contains(event.target)) close();
				};
				const onKeyDown = (event) => {
					if (event.key === "Escape") close();
				};
				document.addEventListener("pointerdown", onPointerDown, true);
				document.addEventListener("keydown", onKeyDown);
				window.addEventListener("resize", close);
				window.addEventListener("scroll", close, true);
				return () => {
					document.removeEventListener("pointerdown", onPointerDown, true);
					document.removeEventListener("keydown", onKeyDown);
					window.removeEventListener("resize", close);
					window.removeEventListener("scroll", close, true);
				};
			}, [open]);
			/** 打开时按按钮视口位置锚定弹出层；视口底部留 12px 余量。 */
			const toggle = () => {
				if (disabled === true) return;
				if (open) {
					setAnchor(null);
					return;
				}
				const rect = btnRef.current?.getBoundingClientRect();
				if (rect === void 0) return;
				setAnchor({
					left: rect.left,
					top: rect.bottom + 6,
					width: Math.max(rect.width, 200),
					maxHeight: Math.max(160, window.innerHeight - rect.bottom - 18)
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: rootRef,
				className: className === void 0 ? "skp-dd" : `skp-dd ${className}`,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					ref: btnRef,
					type: "button",
					className: "skp-dd-btn",
					disabled,
					"aria-haspopup": "listbox",
					"aria-expanded": open,
					"aria-label": ariaLabel,
					title,
					onClick: toggle,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "skp-dd-label",
						children: selected?.label ?? value
					})
				}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "skp-dd-pop",
					role: "listbox",
					style: {
						left: anchor.left,
						top: anchor.top,
						minWidth: anchor.width,
						maxHeight: anchor.maxHeight
					},
					children: options.map((option) => {
						const active = option.value === value;
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							role: "option",
							"aria-selected": active,
							className: active ? "skp-dd-opt skp-dd-opt-active" : "skp-dd-opt",
							disabled: option.disabled,
							onClick: () => {
								onChange(option.value);
								setAnchor(null);
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-dd-opt-label",
									children: option.label
								}),
								option.hint !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-dd-hint",
									children: option.hint
								}),
								active && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-dd-check",
									"aria-hidden": "true",
									children: "✓"
								})
							]
						}, option.value);
					})
				})]
			});
		}
		// src/shared/skill-sources.ts
		/**
		* skill 来源（source）的作用域分类——宿主端（skills/manager.ts）与客户端
		* （panel-common.tsx / panel.tsx）共用的单一事实源，避免两端各自维护一份
		* 来源清单而在新增来源时 drift。
		*
		*   - 项目系：project-dsh / project-agents / project-claude，外加历史遗留的
		*     `custom`（rank 介于项目与全局之间，面板分组口径一直把它归入项目侧）；
		*   - 全局系：user-dsh / user-agents / user-claude；
		*   - `bundled` 两侧都不归（只读内置条目，不进面板的磁盘视图）。
		*
		* @module dsh-plugin-capability-panel/shared/skill-sources
		*/
		/** source 是否属于"项目系"（决定面板「项目」区归属，composer 弹层的分组口径与此一致）。 */
		function isProjectSkillSource(source) {
			return source === "project-dsh" || source === "project-agents" || source === "project-claude" || source === "custom";
		}
		/** source 是否属于"全局系"（决定面板「全局」区归属与归属徽标着色）。 */
		function isGlobalSkillSource(source) {
			return source === "user-dsh" || source === "user-agents" || source === "user-claude";
		}
		// src/client/panel-common.tsx
		/**
		* 能力域面板共用的模型与小组件（Skills / MCP / 快捷消息三域视图共用）。
		*
		* 收敛了各处复制的小工具与标记：
		*   - `hasWorkspaceLabel`：面板是否附着在可写工作区上（workspaceLabel
		*     无工作区时返回占位字符串）；
		*   - `isProjectSource`：source 是否属于"项目系"（决定分区归属，
		*     composer 弹层的分组口径与此一致；清单的单一事实源在
		*     shared/skill-sources.ts，与宿主端共用）；
		*   - `PanelZone` / `ZoneTabs`：三域视图头部完全一致的「项目 / 全局」
		*     两区 Tab 行（两区分离 + 导入制，取代旧的 All/Project/Global
		*     三档作用域与"项目级覆写"按钮——全局区的控制入口是「导入到本项目」）；
		*   - `useAsyncList`：三域视图高度同构的"挂载/依赖变化时拉取 + 显式重拉"
		*     状态机（loading/error/请求序号守卫）。
		*
		* @module dsh-plugin-capability-panel/client/panel-common
		*/
		/** 面板是否附着在一个可写工作区上（workspaceLabel 无工作区时返回占位字符串）。 */
		function hasWorkspaceLabel(workspace) {
			return workspace !== void 0 && workspace !== "（无工作区）";
		}
		/** source 是否属于"项目系"（决定分区归属，composer 弹层的分组口径与此一致）。 */
		const isProjectSource = isProjectSkillSource;
		/** 「项目 / 全局」两区 Tab 行（三域视图头部共用，保证切换 UI 与文案完全一致）。 */
		function ZoneTabs({ value, onChange }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "skp-tabs",
				role: "tablist",
				children: ["project", "global"].map((z) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					role: "tab",
					"aria-selected": value === z,
					className: value === z ? "skp-tab skp-tab-active" : "skp-tab",
					onClick: () => onChange(z),
					children: z === "project" ? "项目" : "全局"
				}, z))
			});
		}
		/**
		* 三域视图共用的"拉取 + 重拉"状态机。
		*
		* `load` 由调用方组装（Skills 直接 list；MCP 把 list+status 合并投影成
		* 单个结果对象；快捷消息 list），返回的结果整体存进 `data`，视图从
		* `data` 派生各自的行/错误。依赖变化（挂载、工作区切换）触发**完整重拉**
		* （置 loading、清错误）；写操作后的显式 `reload()` 走 stale-while-revalidate：
		* 已有数据时静默刷新——界面保留旧数据不闪 loading，新数据到位后原位替换，
		* 静默刷新失败时保留旧数据不弹错（首次加载仍按原行为报错）。
		*
		* 内部用请求序号守卫：并发触发（连点写操作、工作区快速切换）时只让
		* **最新一次**请求的结果落地，防乱序旧响应覆盖新状态。quick-messages 旧
		* 实现已有此守卫，mcp-panel 旧实现缺——抽成共享 hook 后口径统一。
		*/
		function useAsyncList(load, deps) {
			const [data, setData] = (0, react.useState)(void 0);
			const [loading, setLoading] = (0, react.useState)(true);
			const [error, setError] = (0, react.useState)(void 0);
			const seq = (0, react.useRef)(0);
			const dataRef = (0, react.useRef)(void 0);
			const runLoad = (0, react.useCallback)((mode) => {
				const run = ++seq.current;
				const silent = mode === "silent" && dataRef.current !== void 0;
				if (!silent) {
					setLoading(true);
					setError(void 0);
				}
				load().then((value) => {
					if (run !== seq.current) return;
					dataRef.current = value;
					setData(value);
				}).catch((err) => {
					if (run !== seq.current) return;
					if (silent) return;
					setError(String(err));
				}).finally(() => {
					if (run !== seq.current) return;
					if (!silent) setLoading(false);
				});
			}, deps);
			(0, react.useEffect)(() => {
				runLoad("reset");
				return () => {
					seq.current += 1;
				};
			}, deps);
			return {
				data,
				loading,
				error,
				reload: (0, react.useCallback)(() => {
					runLoad("silent");
				}, deps)
			};
		}
		// src/client/mcp-common.ts
		/** 挂载状态的展示文案（详情卡"状态"字段与弹层行 tooltip 共用）。 */
		const MOUNT_LABEL = {
			mounted: "已挂载",
			failed: "挂载失败"
		};
		/**
		* 聚合多个 session 的挂载状态：同名 server（不同 session）——
		* **任一 session 已挂载即视为"已挂载"**；没有任何 session 挂载成功时
		* 才取失败状态（failed > mounted），数字越大代表越需要关注。
		*
		* 同名 serverName 被占用（宿主常驻条目、先挂载的实例）在 loader 已按
		* 挂载成功计——占用者向所有会话提供同一份工具，对用户就是可用，不产生
		* 任何警示文案；这里聚合的是纯粹的挂载成败。
		*
		* @param statuses 各 session 的挂载状态视图（来自 api.mcp.status()）
		* @returns server.key → 聚合后的状态
		*/
		function aggregateMounts(statuses) {
			const byKey = {};
			const rank = (state) => state === "failed" ? 1 : 0;
			for (const status of statuses) for (const mount of status.servers) {
				const next = {
					state: mount.state === "conflict" ? "mounted" : mount.state,
					...mount.error !== void 0 ? { error: mount.error } : {}
				};
				const prev = byKey[mount.key];
				if (prev === void 0) {
					byKey[mount.key] = next;
					continue;
				}
				if (next.state === "mounted") {
					byKey[mount.key] = next;
					continue;
				}
				if (prev.state === "mounted") continue;
				if (rank(next.state) > rank(prev.state)) byKey[mount.key] = next;
			}
			return byKey;
		}
		/** 探测失败阶段的展示文案（面板详情卡与 composer 弹层共用）。 */
		const PROBE_STAGE_LABEL = {
			connect: "连接失败",
			list: "列工具失败",
			unavailable: "当前环境不支持探测"
		};
		// src/client/mcp-panel.tsx
		/**
		* Capability Panel 的 MCP 域视图。
		*
		* 顶部在「项目 / 全局」两区之间切换（两区分离 + 导入制，与 Skills 域同一
		* 模型，见 panel.tsx 的 SkillsView）：每区列表只含该作用域配置文件里的真实
		* 条目（项目 `<项目根>/.mcp.json` / 全局 `~/.agents/mcp.json`，兼容旧位置
		* dsh home / `~/.claude`；同名键项目遮蔽全局），叠加每个 session 的实时
		* 挂载状态，按搜索词过滤。**全局区没有启停开关**——写操作只有
		* 「导入到本项目」（物理复制快照，此后在本项目内独立控制）/编辑/删除；
		* 启停只出现在项目区。写入直接落配置文件，宿主在每次写操作后重挂受影响
		* session 的连接。
		*
		* @module dsh-plugin-capability-panel/client/mcp-panel
		*/
		/** 复合行 id：同一个 key 可能同时存在于 project 与 global 两个作用域。 */
		function rowId$2(server) {
			return `${server.scope}:${server.key}`;
		}
		/**
		* 行圆点的 tooltip：以启用/禁用为主语义（与 Skills / 快捷消息同一套口径），
		* 挂载状态（未挂载 / 失败 / 冲突）作为补充说明收进同一句。
		*/
		function rowDotTitle(server, mount) {
			if (!server.enabled) return "已禁用（不挂载）";
			if (mount === void 0) return "已启用 · 未挂载到当前会话";
			return mount.error !== void 0 ? `已启用 · ${MOUNT_LABEL[mount.state]}：${mount.error}` : `已启用 · ${MOUNT_LABEL[mount.state]}`;
		}
		/**
		* MCP 视图主组件：状态管理 + 拉取/重拉 + 列表 + 详情/表单。
		* 两区制：项目区条目可启停/编辑/删除；全局区条目只有「导入到本项目」/
		* 编辑/删除（导入 = 物理复制快照到 `<项目根>/.mcp.json`，项目内已有同名
		* 时两击确认覆盖；同名项目条目遮蔽全局条目）。
		*/
		function McpView({ api, workspace }) {
			const mcpApi = api.mcp;
			const [opError, setOpError] = (0, react.useState)(void 0);
			const [zone, setZone] = (0, react.useState)("project");
			const [query, setQuery] = (0, react.useState)("");
			const [selected, setSelected] = (0, react.useState)(void 0);
			const [editServer, setEditServer] = (0, react.useState)(void 0);
			const [addOpen, setAddOpen] = (0, react.useState)(false);
			const [confirmDelete, setConfirmDelete] = (0, react.useState)(void 0);
			const [confirmImport, setConfirmImport] = (0, react.useState)(void 0);
			/**
			* 拉取 list + status 并聚合成单一结果（挂载时、工作区变化时自动执行，
			* 写操作后显式 reload()）。挂载状态按 server.key 聚合：任一 session 已
			* 挂载即视为"已挂载"，全部未挂载时才取最差状态（见 mcp-common.ts）。
			*/
			const { data, loading, error, reload } = useAsyncList(async () => {
				const [list, statuses] = await Promise.all([mcpApi.list(), mcpApi.status().catch(() => [])]);
				return {
					servers: list.servers,
					listErrors: list.errors,
					mounts: aggregateMounts(statuses)
				};
			}, [mcpApi, workspace]);
			const servers = data?.servers ?? [];
			const listErrors = data?.listErrors ?? [];
			const mounts = data?.mounts ?? {};
			const visible = (0, react.useMemo)(() => {
				const q = query.trim().toLowerCase();
				return servers.filter((server) => {
					const inZone = server.scope === zone;
					const inQuery = q.length === 0 || server.key.toLowerCase().includes(q) || server.summary.toLowerCase().includes(q);
					return inZone && inQuery;
				});
			}, [
				servers,
				zone,
				query
			]);
			const selectedServer = servers.find((s) => rowId$2(s) === selected);
			const noWorkspace = !hasWorkspaceLabel(workspace);
			/** 执行一次写操作：失败写 opError；成功清错误并重拉列表。返回是否成功。 */
			const runOp = async (op) => {
				const result = await op;
				if (!result.ok) {
					setOpError(result.errors.join("; "));
					return false;
				}
				setOpError(void 0);
				reload();
				return true;
			};
			/** 启用/禁用切换（直接写入配置文件，落盘后宿主自动重挂；只出现在项目区）。 */
			const onToggle = (server) => {
				runOp(mcpApi.setEnabled({
					scope: server.scope,
					key: server.key,
					enabled: !server.enabled
				}));
			};
			/**
			* 导入这条**全局** server 到当前项目：物理复制到 `<项目根>/.mcp.json`
			* （快照语义——全局后续更新不回流；同名项目条目遮蔽全局）。项目内已有
			* 同名（未确认覆盖）时进入"确认覆盖"态，再次点击带 overwrite 覆盖项目
			* 副本。成功后重拉列表（切到项目区可见、可独立控制，宿主热重挂本项目
			* 的 session）。
			*/
			const onImport = async (server) => {
				const id = rowId$2(server);
				const result = await mcpApi.importToProject({
					key: server.key,
					overwrite: confirmImport === id
				});
				if (!result.ok) {
					if (result.existed === true) {
						setConfirmImport(id);
						return;
					}
					setOpError(result.errors.join("; "));
					return;
				}
				setOpError(void 0);
				setConfirmImport(void 0);
				reload();
			};
			/** 删除：第一次点击进入确认态；同一行再次点击才真正删除并清空选中。 */
			const onDelete = (server) => {
				const id = rowId$2(server);
				if (confirmDelete !== id) {
					setConfirmDelete(id);
					return;
				}
				setConfirmDelete(void 0);
				runOp(mcpApi.remove({
					scope: server.scope,
					key: server.key
				})).then((ok) => {
					if (ok) setSelected(void 0);
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-domain",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-subheader",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoneTabs, {
								value: zone,
								onChange: (z) => {
									setZone(z);
									setSelected(void 0);
									setConfirmDelete(void 0);
									setConfirmImport(void 0);
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: "skp-search",
								type: "search",
								placeholder: "搜索 MCP 服务器…",
								value: query,
								onChange: (e) => setQuery(e.target.value)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "skp-btn skp-btn-primary",
								disabled: zone === "project" && noWorkspace,
								title: zone === "project" && noWorkspace ? "项目区需要可写的工作区才能添加" : void 0,
								onClick: () => {
									setEditServer(void 0);
									setSelected(void 0);
									setAddOpen(true);
								},
								children: ["+ 添加", zone === "project" ? "到项目" : "到全局"]
							})
						]
					}),
					listErrors.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: listErrors.join("\n")
					}),
					opError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: opError
					}),
					error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: error
					}),
					loading && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-status",
						children: "加载中…"
					}),
					!loading && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-body",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("ul", {
							className: "skp-list",
							children: [visible.map((server) => {
								const id = rowId$2(server);
								const mount = mounts[server.key];
								return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									className: selected === id ? "skp-row skp-row-active" : "skp-row",
									onClick: () => {
										setSelected(id);
										setEditServer(void 0);
										setConfirmDelete(void 0);
										setConfirmImport(void 0);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: "skp-row-name",
											children: [zone === "project" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: `skp-dot ${server.enabled ? "skp-dot-enabled" : ""}`,
												title: rowDotTitle(server, mount)
											}), server.key]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: "skp-row-meta",
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "skp-tag skp-tag-flat",
													children: server.transport
												}),
												!server.enabled && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "skp-tag skp-tag-readonly",
													children: "已禁用"
												}),
												server.enabled && mount?.state === "failed" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "skp-tag skp-tag-error",
													children: "挂载失败"
												}),
												server.shadowed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "skp-tag skp-tag-directory",
													children: "被遮蔽"
												})
											]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "skp-row-desc",
											children: server.summary
										})
									]
								}) }, id);
							}), visible.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
								className: "skp-empty",
								children: zone === "project" ? "本项目还没有 MCP 服务器。可到「全局」区导入，或点「+ 添加到项目」。" : "还没有全局 MCP 服务器。点「+ 添加到全局」添加。"
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-detail",
							children: selectedServer ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpDetail, {
								server: selectedServer,
								mount: mounts[selectedServer.key],
								hasWorkspace: !noWorkspace,
								confirmingDelete: confirmDelete === rowId$2(selectedServer),
								confirmingImport: confirmImport === rowId$2(selectedServer),
								onEdit: () => setEditServer(selectedServer),
								onToggle: () => onToggle(selectedServer),
								onDelete: () => onDelete(selectedServer),
								onImport: () => void onImport(selectedServer),
								onReconnect: async () => runOp(mcpApi.reconnect({
									scope: selectedServer.scope,
									key: selectedServer.key
								})),
								onProbe: () => mcpApi.tools({
									scope: selectedServer.scope,
									key: selectedServer.key
								})
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "skp-detail-empty",
								children: "选择一个服务器查看详情，或新增一个。"
							})
						})]
					}),
					addOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpAddDialog, {
						api: mcpApi,
						servers,
						workspace,
						defaultScope: zone,
						onClose: () => setAddOpen(false),
						onMutated: () => reload()
					}),
					editServer !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpEditDialog, {
						api: mcpApi,
						server: editServer,
						workspace,
						onClose: () => setEditServer(void 0),
						onSaved: () => reload()
					})
				]
			});
		}
		/** 详情卡片：归属徽标 + 只读展示条目字段 + 挂载状态 + 写操作。与 Skills
		*  详情同一模型：**项目区**条目 = 启用/禁用状态按钮、编辑、删除（两击
		*  确认）；**全局区**条目 = 「导入到本项目」（物理复制快照，项目内已有
		*  同名时两击确认覆盖）、编辑、删除——全局条目不在面板里启停，需要
		*  项目级控制时先导入再在项目副本上操作。 */
		function McpDetail({ server, mount, hasWorkspace, confirmingDelete, confirmingImport, onEdit, onToggle, onDelete, onImport, onReconnect, onProbe }) {
			const isGlobal = server.scope === "global";
			/** 项目区里来自全局导入的副本（条目带导入标记）：徽标按"出身"标「全局」。 */
			const imported = !isGlobal && server.importedFromGlobal === true;
			/** 项目级引用（内容跟随全局，启停是项目级标记；不提供「编辑」）。 */
			const isReference = server.reference === true;
			/** 移除按钮文案：全局导入的副本 = 「移出」（全局原版仍在全局区）；其余 = 「删除」。 */
			const removeVerb = imported ? "移出" : "删除";
			const [toolsOpen, setToolsOpen] = (0, react.useState)(false);
			const [probe, setProbe] = (0, react.useState)({ phase: "idle" });
			const [reconnecting, setReconnecting] = (0, react.useState)(false);
			/** 展开工具列表：首次展开触发一次性探测（真连接 + listTools 后立即关闭）。 */
			const toggleTools = () => {
				const next = !toolsOpen;
				setToolsOpen(next);
				if (next) runProbe();
			};
			/** 一次性探测（也可由「重试」触发）：单次连接，不自动重试。 */
			const runProbe = async () => {
				setProbe({ phase: "loading" });
				const result = await onProbe();
				setProbe(result.ok ? {
					phase: "ok",
					...result.serverInfo !== void 0 ? { serverInfo: result.serverInfo } : {},
					toolNames: result.toolNames,
					truncated: result.truncated,
					durationMs: result.durationMs
				} : {
					phase: "fail",
					stage: result.stage,
					message: result.message,
					durationMs: result.durationMs
				});
			};
			/** 强制重连：转圈覆盖整段 reload 时长；失败把错误写进探测区显示。 */
			const runReconnect = async () => {
				setReconnecting(true);
				setProbe({ phase: "idle" });
				try {
					await onReconnect();
				} finally {
					setReconnecting(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-detail-card",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-detail-head",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: server.key }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: isGlobal || imported ? "skp-tag skp-tag-global" : "skp-tag skp-tag-project",
							title: isGlobal ? server.shadowed ? "全局服务器（对所有项目生效）；当前被本项目内的同名条目遮蔽" : "全局服务器（对所有项目生效）" : isReference ? "本项目内对全局服务器的引用（内容跟随全局，启停只作用于本项目）" : imported ? "本项目内来自全局导入的副本（遮蔽全局同名条目，控制只作用于本项目）" : "本项目内的服务器（遮蔽全局同名条目）",
							children: isGlobal || imported ? "全局" : "项目"
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-detail-actions",
						children: [
							!isGlobal && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `skp-btn ${server.enabled ? "skp-state-on" : "skp-state-off"}`,
								title: isReference ? server.enabled ? "点击在本项目禁用该引用（本项目不再挂载，全局配置不变）" : "点击在本项目启用该引用（全局配置不变）" : server.enabled ? "点击禁用（保留在配置文件中，不挂载）" : "点击启用（写入配置文件并挂载）",
								onClick: onToggle,
								children: server.enabled ? "已启用" : "已禁用"
							}),
							isGlobal && !server.enabled && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn skp-state-off",
								title: "此全局服务器当前为禁用状态；点击恢复启用（对所有项目生效）",
								onClick: onToggle,
								children: "已禁用"
							}),
							isGlobal && hasWorkspace && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: confirmingImport ? "skp-btn skp-btn-danger" : "skp-btn",
								title: confirmingImport ? "项目内已有同名引用，再次点击将重新登记（保留原启停状态，全局配置不变）" : "在本项目登记对全局服务器的引用（内容跟随全局，可在本项目启停）",
								onClick: onImport,
								children: confirmingImport ? "确认重复导入同名引用？" : "导入到本项目"
							}),
							!isReference && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								onClick: onEdit,
								children: "编辑"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: confirmingDelete ? "skp-btn skp-btn-danger" : "skp-btn skp-btn-danger-ghost",
								title: isGlobal ? "删除此全局服务器；各项目内的引用不受影响（变为悬空引用）" : isReference ? "移出本项目（移除对全局服务器的引用，全局原版仍在全局区）" : imported ? "移出本项目（移除全局导入的副本，全局原版仍在全局区）" : "删除本项目中的这个服务器",
								onClick: onDelete,
								children: confirmingDelete ? `确认${removeVerb}？` : removeVerb
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								disabled: reconnecting,
								title: "重新读取配置并重挂载此作用域的连接（进行中的工具调用会被打断）",
								onClick: () => void runReconnect(),
								children: reconnecting ? "重连中…" : "强制重连"
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpToolsSection, {
						open: toolsOpen,
						probe,
						onToggle: toggleTools,
						onRetry: () => void runProbe()
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
						className: "skp-detail-fields",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "命名空间" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [
								"mcp__",
								server.serverName,
								"__*"
							] }),
							server.transport === "stdio" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "命令" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: "skp-path",
									children: server.entry.command
								}),
								(server.entry.args ?? []).length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "参数" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: "skp-path",
									children: (server.entry.args ?? []).join(" ")
								})] })
							] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "URL" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
								className: "skp-path",
								children: server.entry.url
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "配置文件" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
								className: "skp-path",
								children: server.filePath
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "状态" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: mount === void 0 ? "未挂载到当前会话" : MOUNT_LABEL[mount.state] }),
							mount?.error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "错误" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
								className: "skp-path",
								children: mount.error
							})] })
						]
					})
				]
			});
		}
		/** 展开条默认显示的工具名数量；超出折叠为「还有 N 个」。 */
		const TOOLS_PREVIEW = 8;
		/**
		* 详情卡内的工具列表区：折叠条「工具列表 · N 个」+ 展开后的工具名网格。
		* 数据来自 mcp.tools 一次性探测（真连接 + listTools 后立即关闭，不注册
		* 工具、不占 serverName，禁用条目也能探）。探测失败在展开区内显示阶段
		* + 原文（探测有 10s 超时，网关死地址会等满 10s 再报连接失败）。
		*/
		function McpToolsSection({ open, probe, onToggle, onRetry }) {
			const [showAll, setShowAll] = (0, react.useState)(false);
			const loading = probe.phase === "loading";
			const summary = probe.phase === "ok" ? `工具列表 · ${probe.toolNames.length}${probe.truncated ? "+" : ""} 个` : probe.phase === "fail" ? `工具列表 · 探测失败` : "工具列表";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-detail-fields",
				style: { marginBottom: 18 },
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: "skp-btn",
					"aria-expanded": open,
					disabled: loading && !open,
					onClick: onToggle,
					style: {
						alignSelf: "flex-start",
						marginBottom: 10
					},
					children: loading ? "探测中…" : open ? `收起 ${summary}` : `${summary}（点击探测）`
				}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					probe.phase === "loading" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-status",
						style: { padding: "0 0 14px" },
						children: "正在连接并列出工具（最长 10 秒）…"
					}),
					probe.phase === "ok" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-tools",
						children: [(showAll ? probe.toolNames : probe.toolNames.slice(0, TOOLS_PREVIEW)).map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-tools-item",
							children: name
						}, name)), !showAll && probe.toolNames.length > TOOLS_PREVIEW && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: "skp-tools-item is-more",
							onClick: () => setShowAll(true),
							children: [
								"还有 ",
								probe.toolNames.length - TOOLS_PREVIEW,
								" 个…"
							]
						})]
					}), probe.truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-tools-more",
						children: [
							"工具数超出单次返回上限，仅显示前 ",
							probe.toolNames.length,
							" 个。"
						]
					})] }),
					probe.phase === "fail" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-tools-more",
						style: { color: "var(--skp-error)" },
						children: [
							PROBE_STAGE_LABEL[probe.stage] ?? probe.stage,
							"（",
							probe.durationMs,
							"ms）：",
							probe.message,
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: onRetry,
								style: { marginLeft: 8 },
								children: "重试"
							})
						]
					})
				] })]
			});
		}
		/**
		* 新增 / 编辑表单（分别内嵌在添加 / 编辑弹窗里，见 McpAddDialog / McpEditDialog）。
		*
		* 多行文本框承载 env / headers（每行 `KEY=VALUE`）与 args（每行一个参数），
		* 提交时解析成结构化字段；新增时 scope 与 name 可改（编辑改名 = 删除后重建，
		* 这里用禁用态规避）。
		*
		* `embedded` 为 true 时褪掉卡片外壳与自带标题，直接作为弹窗内容；
		* 此时按钮行由 `actionsClass` 指定落到弹窗底部的对齐方式。
		* onSave 抛错（如宿主校验/落盘失败）时把错误信息展示在表单顶部。
		*/
		function McpForm({ mode, server, workspace, embedded, actionsClass = "skp-detail-actions", defaultScope, onCancel, onSave }) {
			const entry = server?.entry ?? {};
			const [scope, setScope] = (0, react.useState)(server?.scope ?? defaultScope ?? (workspace !== void 0 ? "project" : "global"));
			const [key, setKey] = (0, react.useState)(server?.key ?? "");
			const [transport, setTransport] = (0, react.useState)(server?.transport ?? "stdio");
			const [command, setCommand] = (0, react.useState)(entry.command ?? "");
			const [args, setArgs] = (0, react.useState)((entry.args ?? []).join("\n"));
			const [env, setEnv] = (0, react.useState)(recordToLines(entry.env));
			const [url, setUrl] = (0, react.useState)(entry.url ?? "");
			const [headers, setHeaders] = (0, react.useState)(recordToLines(entry.headers));
			const [timeoutMs, setTimeoutMs] = (0, react.useState)(entry.timeoutMs !== void 0 ? String(entry.timeoutMs) : "");
			const [disabled, setDisabled] = (0, react.useState)(entry.disabled === true);
			const [errors, setErrors] = (0, react.useState)([]);
			const [saving, setSaving] = (0, react.useState)(false);
			const isNew = mode === "new";
			const noWorkspace = !hasWorkspaceLabel(workspace);
			/** 客户端前置校验（与宿主的 validateEntry 保持同口径，快速反馈）。 */
			const submit = async () => {
				const problems = [];
				if (key.trim().length === 0) problems.push("名称不能为空");
				if (transport === "stdio" && command.trim().length === 0) problems.push("stdio 服务器需要填写「命令」");
				if (transport === "http" && url.trim().length === 0) problems.push("http 服务器需要填写「URL」");
				const envRecord = linesToRecord(env, "env", problems);
				const headerRecord = linesToRecord(headers, "headers", problems);
				const timeout = timeoutMs.trim().length === 0 ? void 0 : Number(timeoutMs);
				if (timeout !== void 0 && (!Number.isFinite(timeout) || timeout <= 0)) problems.push("超时必须是正数（ms）");
				if (problems.length > 0) {
					setErrors(problems);
					return;
				}
				const importMarker = entry.importedFromGlobal === true ? { importedFromGlobal: true } : {};
				const next = transport === "stdio" ? {
					type: "stdio",
					command: command.trim(),
					args: linesToArray(args),
					...Object.keys(envRecord).length > 0 ? { env: envRecord } : {},
					...timeout !== void 0 ? { timeoutMs: timeout } : {},
					...disabled ? { disabled: true } : {},
					...importMarker
				} : {
					type: "http",
					url: url.trim(),
					...Object.keys(headerRecord).length > 0 ? { headers: headerRecord } : {},
					...timeout !== void 0 ? { timeoutMs: timeout } : {},
					...disabled ? { disabled: true } : {},
					...importMarker
				};
				setSaving(true);
				try {
					await onSave(scope, key.trim(), next);
					setErrors([]);
				} catch (error) {
					setErrors([error instanceof Error ? error.message : String(error)]);
				} finally {
					setSaving(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: embedded ? void 0 : "skp-detail-card",
				children: [
					!embedded && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: isNew ? "添加 MCP 服务器" : `编辑 ${server?.key}` }),
					errors.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: errors.join("\n")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-form",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "skp-field",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "作用域"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkpSelect, {
									value: scope,
									disabled: !isNew,
									ariaLabel: "服务器作用域",
									options: [{
										value: "project",
										label: "项目（.mcp.json）",
										disabled: noWorkspace
									}, {
										value: "global",
										label: "全局（~/.agents/mcp.json）"
									}],
									onChange: (value) => setScope(value === "project" ? "project" : "global")
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "skp-field",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "名称"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "skp-input",
									value: key,
									disabled: !isNew,
									placeholder: "github",
									onChange: (e) => setKey(e.target.value)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "skp-field",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "传输方式"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkpSelect, {
									value: transport,
									ariaLabel: "传输方式",
									options: [{
										value: "stdio",
										label: "stdio（启动本地命令）"
									}, {
										value: "http",
										label: "http（流式 HTTP 端点）"
									}],
									onChange: (value) => setTransport(value === "http" ? "http" : "stdio")
								})]
							}),
							transport === "stdio" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: "skp-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "skp-field-label",
										children: "命令"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "skp-input",
										value: command,
										placeholder: "npx",
										onChange: (e) => setCommand(e.target.value)
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: "skp-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "skp-field-label",
										children: "参数（每行一个）"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
										className: "skp-input skp-textarea",
										value: args,
										placeholder: "-y\n@modelcontextprotocol/server-github",
										onChange: (e) => setArgs(e.target.value)
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: "skp-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "skp-field-label",
										children: [
											"环境变量（每行 KEY=VALUE，支持 $",
											"${VAR}",
											"）"
										]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
										className: "skp-input skp-textarea",
										value: env,
										placeholder: "GITHUB_TOKEN=${GITHUB_TOKEN}",
										onChange: (e) => setEnv(e.target.value)
									})]
								})
							] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "skp-field",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "URL"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "skp-input",
									value: url,
									placeholder: "http://localhost:3000/mcp",
									onChange: (e) => setUrl(e.target.value)
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "skp-field",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "请求头（每行 KEY=VALUE）"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: "skp-input skp-textarea",
									value: headers,
									onChange: (e) => setHeaders(e.target.value)
								})]
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "skp-field",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "工具调用超时（ms，可选）"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "skp-input",
									value: timeoutMs,
									inputMode: "numeric",
									placeholder: "60000",
									onChange: (e) => setTimeoutMs(e.target.value)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "skp-field skp-field-inline",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: disabled,
									onChange: (e) => setDisabled(e.target.checked)
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "禁用（保留在配置文件中，不挂载）" })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: actionsClass,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "skp-btn skp-btn-primary",
									disabled: saving,
									onClick: () => void submit(),
									children: saving ? isNew ? "添加中…" : "保存中…" : isNew ? "添加" : "保存"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "skp-btn",
									onClick: onCancel,
									children: "取消"
								})]
							})
						]
					})
				]
			});
		}
		/**
		* 添加 MCP 服务器弹窗：与技能安装弹窗同构（Modal + 模式 Tab）。
		*
		* - 表单：沿用 McpForm（embedded 内嵌）逐字段填写单个条目；
		* - JSON：粘贴 .mcp.json 或裸服务器映射，实时预览后批量添加。
		*/
		function McpAddDialog({ api, servers, workspace, defaultScope, onClose, onMutated }) {
			const [tab, setTab] = (0, react.useState)("form");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Modal, {
				title: "添加 MCP 服务器",
				onClose,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-tabs",
						role: "tablist",
						children: ["form", "json"].map((t) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							role: "tab",
							"aria-selected": tab === t,
							className: tab === t ? "skp-tab skp-tab-active" : "skp-tab",
							onClick: () => setTab(t),
							children: t === "form" ? "表单" : "JSON"
						}, t))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						hidden: tab !== "form",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpForm, {
							mode: "new",
							workspace,
							embedded: true,
							actionsClass: "skp-modal-actions",
							defaultScope,
							onCancel: onClose,
							onSave: async (scope, key, entry) => {
								const result = await api.upsert({
									scope,
									key,
									entry
								});
								if (!result.ok) throw new Error(result.errors.join("; "));
								onMutated();
								onClose();
							}
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						hidden: tab !== "json",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpJsonImport, {
							api,
							servers,
							workspace,
							defaultScope,
							onClose,
							onMutated
						})
					})
				]
			});
		}
		/**
		* 编辑 MCP 服务器弹窗：与新增同款外壳（Modal + 内嵌 McpForm）。
		* 只含表单（JSON 批量导入只属于新增场景）；scope 与 name 在编辑态锁定
		* （改名 = 删除后重建，沿用 McpForm 的禁用态规避）。
		*/
		function McpEditDialog({ api, server, workspace, onClose, onSaved }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Modal, {
				title: `编辑 ${server.key}`,
				onClose,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpForm, {
					mode: "edit",
					server,
					workspace,
					embedded: true,
					actionsClass: "skp-modal-actions",
					onCancel: onClose,
					onSave: async (scope, key, entry) => {
						const result = await api.upsert({
							scope,
							key,
							entry
						});
						if (!result.ok) throw new Error(result.errors.join("; "));
						onSaved();
						onClose();
					}
				})
			});
		}
		/**
		* 解析"添加 MCP 服务器"的 JSON 文本为条目清单。
		*
		* 接受两种形状：
		*   - 完整配置文件：`{ "mcpServers": { … } }`（可直接粘贴 .mcp.json）；
		*   - 裸映射：`{ "github": { … }, "web": { … } }`。
		* 顶层必须是对象；逐条用与宿主同口径的 validateEntry 校验
		* （见 mcp/entry-util.ts），任一非法条目都会整体返回错误与逐条原因。
		*/
		function parseMcpJson(text) {
			let data;
			try {
				data = JSON.parse(text);
			} catch (error) {
				return {
					ok: false,
					errors: [`JSON 解析失败：${error instanceof Error ? error.message : String(error)}`]
				};
			}
			if (data === null || typeof data !== "object" || Array.isArray(data)) return {
				ok: false,
				errors: ["JSON 顶层必须是对象，例如 { \"mcpServers\": { … } } 或 { \"服务器名\": { … } }"]
			};
			const root = data;
			if (Object.keys(root).length > 0 && Object.values(root).every((v) => v === null || typeof v !== "object" || Array.isArray(v))) return {
				ok: false,
				errors: ["看起来是单条服务器条目，缺少名称键；请用 { \"服务器名\": { … } } 包裹。"]
			};
			let servers;
			if (typeof root.mcpServers === "object" && root.mcpServers !== null && !Array.isArray(root.mcpServers)) servers = root.mcpServers;
			else if ("mcpServers" in root && Object.keys(root).length === 1) return {
				ok: false,
				errors: ["「mcpServers」必须是服务器对象映射。"]
			};
			else servers = root;
			const entries = [];
			const problems = [];
			for (const [key, value] of Object.entries(servers)) {
				if (value === null || typeof value !== "object" || Array.isArray(value)) {
					problems.push(`${key}: 条目必须是对象`);
					continue;
				}
				const entry = value;
				const entryProblems = validateEntry(key, entry);
				if (entryProblems.length > 0) {
					problems.push(`${key}: ${entryProblems.join("; ")}`);
					continue;
				}
				entries.push({
					key,
					entry
				});
			}
			if (problems.length > 0) return {
				ok: false,
				errors: problems
			};
			if (entries.length === 0) return {
				ok: false,
				errors: ["没有可添加的服务器条目。"]
			};
			return {
				ok: true,
				entries
			};
		}
		/** JSON 文本框占位示例（两种形状都能贴）。 */
		const JSON_PLACEHOLDER = `{
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_TOKEN": "\${GITHUB_TOKEN}" }
    },
    "web": { "type": "http", "url": "http://localhost:3000/mcp" }
  }
}`;
		/**
		* JSON 批量添加面板：粘贴 .mcp.json 或裸服务器映射，实时解析并预览
		* （新增 / 覆盖 / 跳过与逐条错误），确认后逐条写入。
		*
		* 逐条**串行** upsert：并发读写同一配置文件会互相覆盖（读-改-写竞态），
		* 串行保证每次写入都基于最新文件内容。
		*/
		function McpJsonImport({ api, servers, workspace, defaultScope, onClose, onMutated }) {
			const noWorkspace = !hasWorkspaceLabel(workspace);
			const [text, setText] = (0, react.useState)("");
			const [scope, setScope] = (0, react.useState)(defaultScope ?? (noWorkspace ? "global" : "project"));
			const [overwrite, setOverwrite] = (0, react.useState)(false);
			const [busy, setBusy] = (0, react.useState)(false);
			const [opErrors, setOpErrors] = (0, react.useState)([]);
			const parse = (0, react.useMemo)(() => parseMcpJson(text), [text]);
			const preview = (0, react.useMemo)(() => {
				if (!parse.ok) return void 0;
				return parse.entries.map(({ key, entry }) => {
					const exists = servers.some((s) => s.scope === scope && s.key === key);
					return {
						key,
						entry,
						exists,
						overwriting: exists && overwrite,
						skipped: exists && !overwrite
					};
				});
			}, [
				parse,
				servers,
				scope,
				overwrite
			]);
			const addable = preview?.filter((item) => !item.skipped) ?? [];
			const doAdd = async () => {
				setBusy(true);
				setOpErrors([]);
				const results = await api.upsertMany({
					scope,
					entries: addable.map(({ key, entry }) => ({
						key,
						entry
					}))
				});
				const failures = results.filter((r) => !r.ok).map((r) => `${r.key}: ${r.errors.join("; ")}`);
				const added = results.length - failures.length;
				onMutated();
				if (failures.length > 0) {
					setOpErrors([`已添加 ${added} 个，失败 ${failures.length} 个：`, ...failures]);
					setBusy(false);
					return;
				}
				onClose();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-form",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: "skp-field",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-field-label",
								children: "JSON 配置"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
								className: "skp-input skp-textarea skp-json-field",
								value: text,
								spellCheck: false,
								placeholder: JSON_PLACEHOLDER,
								onChange: (e) => {
									setText(e.target.value);
									setOpErrors([]);
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "skp-note",
								children: [
									"支持完整 .mcp.json（含 mcpServers 键），或直接粘贴 ",
									`{ "服务器名": { … } }`,
									" 映射。"
								]
							})
						]
					}),
					!parse.ok && text.trim().length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: parse.errors.join("\n")
					}),
					preview !== void 0 && preview.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-field",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "skp-field-label",
							children: [
								"将添加 ",
								addable.length,
								"/",
								preview.length,
								" 个"
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: "skp-import-list",
							children: preview.map(({ key, entry, overwriting, skipped }) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
								className: "skp-import-item",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "skp-import-name",
										children: key
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "skp-tag skp-tag-flat",
										children: transportOf(entry)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "skp-import-desc",
										children: summarizeEntry(entry)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: `skp-import-note ${overwriting ? "skp-import-note-over" : skipped ? "skp-import-note-skip" : "skp-import-note-add"}`,
										children: overwriting ? "将覆盖" : skipped ? "已存在，跳过" : "将新增"
									})
								]
							}, key))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-field",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-field-label",
							children: "添加到"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkpSelect, {
							value: scope,
							ariaLabel: "添加目标作用域",
							options: [{
								value: "project",
								label: "项目（.mcp.json）",
								disabled: noWorkspace
							}, {
								value: "global",
								label: "全局（~/.agents/mcp.json）"
							}],
							onChange: (value) => setScope(value === "project" ? "project" : "global")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: "skp-field skp-field-inline",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: overwrite,
							onChange: (e) => setOverwrite(e.target.checked)
						}), "同名服务器已存在时覆盖"]
					}),
					opErrors.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: opErrors.join("\n")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-modal-actions",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "skp-btn",
							onClick: onClose,
							children: "取消"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "skp-btn skp-btn-primary",
							disabled: busy || addable.length === 0,
							onClick: () => void doAdd(),
							children: busy ? "添加中…" : `添加 ${addable.length} 个`
						})]
					})
				]
			});
		}
		/** 记录 → 每行 `KEY=VALUE` 的文本（多行文本框回填用）。 */
		function recordToLines(record) {
			return Object.entries(record ?? {}).map(([k, v]) => `${k}=${v}`).join("\n");
		}
		/** 文本 → 记录；非法行（不以 `KEY=` 开头）记入 problems 并跳过。 */
		function linesToRecord(text, field, problems) {
			const out = {};
			for (const rawLine of text.split("\n")) {
				const line = rawLine.trim();
				if (line.length === 0) continue;
				const eq = line.indexOf("=");
				if (eq <= 0) {
					problems.push(`${field}：行「${line}」不是 KEY=VALUE 格式`);
					continue;
				}
				out[line.slice(0, eq).trim()] = line.slice(eq + 1);
			}
			return out;
		}
		/** 文本 → 参数数组：按行拆分、trim、跳过空行。 */
		function linesToArray(text) {
			return text.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);
		}
		// src/quick-messages/entry-util.ts
		/**
		* 快捷消息的纯函数工具（无 Node 依赖，宿主与浏览器端通用）。
		*
		* 名称/正文校验同时被宿主（写入前校验，见 config-file.ts）与浏览器端
		* （「新增/编辑快捷消息」弹窗的前置校验）使用，独立成模块避免两侧口径漂移。
		*
		* @module dsh-plugin-capability-panel/quick-messages/entry-util
		*/
		/** 名称允许的最大长度。 */
		const MAX_NAME_LENGTH = 64;
		/**
		* 校验一条快捷消息的名称与正文（宿主与客户端共用的最小口径）。
		*
		* @returns 错误信息列表；空数组表示通过
		*/
		function validateQuickMessage(name, text) {
			const errors = [];
			const trimmedName = name.trim();
			if (trimmedName.length === 0) errors.push("快捷消息名称不能为空");
			else if (trimmedName.length > MAX_NAME_LENGTH) errors.push(`快捷消息名称不能超过 ${MAX_NAME_LENGTH} 个字符`);
			else if (trimmedName === "__proto__") errors.push("快捷消息名称不能为 __proto__");
			if (text.trim().length === 0) errors.push("快捷消息正文不能为空");
			return errors;
		}
		// src/client/quick-messages-panel.tsx
		/**
		* Capability Panel 的快捷消息域视图。
		*
		* 顶部在「项目 / 全局」两区之间切换（两区分离 + 导入制，与 Skills 域同一
		* 模型，见 panel.tsx 的 SkillsView）：每区列表只含该作用域配置文件里的真实
		* 条目（项目 `<项目根>/.agents/quick-messages.json` / 全局
		* `~/.agents/quick-messages.json`，读取兼容旧位置 `.dsh` / `.claude`），
		* 按搜索词过滤。**全局区没有启停开关**——写操作只有「导入到本项目」（物理
		* 复制快照，此后在本项目内独立控制）/编辑/删除；启停只出现在项目区。
		* 写入直接落配置文件，不涉及任何 session 挂载（快捷消息是纯数据）。
		*
		* @module dsh-plugin-capability-panel/client/quick-messages-panel
		*/
		/** 复合行 id：同名条目可能同时存在于 project 与 global 两个作用域。 */
		function rowId$1(message) {
			return `${message.scope}:${message.name}`;
		}
		/**
		* 快捷消息视图主组件：状态管理 + 拉取/重拉 + 列表 + 详情/表单。
		* 两区制：项目区条目可启停/编辑/删除；全局区条目只有「导入到本项目」/
		* 编辑/删除（导入 = 物理复制快照，项目内已有同名时两击确认覆盖）。
		*/
		function QuickMessagesPanel({ api, workspace }) {
			const quickApi = api.quickMessages;
			const [opError, setOpError] = (0, react.useState)(void 0);
			const [zone, setZone] = (0, react.useState)("project");
			const [query, setQuery] = (0, react.useState)("");
			const [selected, setSelected] = (0, react.useState)(void 0);
			const [editMessage, setEditMessage] = (0, react.useState)(void 0);
			const [addOpen, setAddOpen] = (0, react.useState)(false);
			const [confirmDelete, setConfirmDelete] = (0, react.useState)(void 0);
			const [confirmImport, setConfirmImport] = (0, react.useState)(void 0);
			/** 拉取合并列表（list 单接口，无挂载状态）；挂载/工作区变化自动执行，写操作后显式 reload()。 */
			const { data, loading, error, reload } = useAsyncList(() => quickApi.list(), [quickApi, workspace]);
			const messages = data?.messages ?? [];
			const listErrors = data?.errors ?? [];
			const visible = (0, react.useMemo)(() => {
				const q = query.trim().toLowerCase();
				return messages.filter((message) => {
					const inZone = message.scope === zone;
					const inQuery = q.length === 0 || message.name.toLowerCase().includes(q) || message.text.toLowerCase().includes(q);
					return inZone && inQuery;
				});
			}, [
				messages,
				zone,
				query
			]);
			const selectedMessage = messages.find((m) => rowId$1(m) === selected);
			const noWorkspace = !hasWorkspaceLabel(workspace);
			/** 执行一次写操作：失败写 opError；成功清错误并重拉列表。返回是否成功。 */
			const runOp = async (op) => {
				const result = await op;
				if (!result.ok) {
					setOpError(result.errors.join("; "));
					return false;
				}
				setOpError(void 0);
				reload();
				return true;
			};
			/** 启用/禁用切换（直接写入配置文件；只出现在项目区）。 */
			const onToggle = (message) => {
				runOp(quickApi.setEnabled({
					scope: message.scope,
					name: message.name,
					enabled: !message.enabled
				}));
			};
			/**
			* 导入这条**全局**消息到当前项目：物理复制到 `<项目根>/.agents/quick-messages.json`
			* （快照语义——全局后续更新不回流）。项目内已有同名（未确认覆盖）时进入
			* "确认覆盖"态，再次点击带 overwrite 覆盖项目副本。成功后重拉列表
			* （切到项目区可见、可独立控制）。
			*/
			const onImport = async (message) => {
				const id = rowId$1(message);
				const result = await quickApi.importToProject({
					name: message.name,
					overwrite: confirmImport === id
				});
				if (!result.ok) {
					if (result.existed === true) {
						setConfirmImport(id);
						return;
					}
					setOpError(result.errors.join("; "));
					return;
				}
				setOpError(void 0);
				setConfirmImport(void 0);
				reload();
			};
			/** 删除：第一次点击进入确认态；同一行再次点击才真正删除并清空选中。 */
			const onDelete = (message) => {
				const id = rowId$1(message);
				if (confirmDelete !== id) {
					setConfirmDelete(id);
					return;
				}
				setConfirmDelete(void 0);
				runOp(quickApi.remove({
					scope: message.scope,
					name: message.name
				})).then((ok) => {
					if (ok) setSelected(void 0);
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-domain",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-subheader",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoneTabs, {
								value: zone,
								onChange: (z) => {
									setZone(z);
									setSelected(void 0);
									setConfirmDelete(void 0);
									setConfirmImport(void 0);
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: "skp-search",
								type: "search",
								placeholder: "搜索快捷消息…",
								value: query,
								onChange: (e) => setQuery(e.target.value)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "skp-btn skp-btn-primary",
								disabled: zone === "project" && noWorkspace,
								title: zone === "project" && noWorkspace ? "项目区需要可写的工作区才能新增" : void 0,
								onClick: () => {
									setEditMessage(void 0);
									setSelected(void 0);
									setAddOpen(true);
								},
								children: ["+ 新增", zone === "project" ? "到项目" : "到全局"]
							})
						]
					}),
					listErrors.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: listErrors.join("\n")
					}),
					opError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: opError
					}),
					error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: error
					}),
					loading && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-status",
						children: "加载中…"
					}),
					!loading && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-body",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("ul", {
							className: "skp-list",
							children: [visible.map((message) => {
								const id = rowId$1(message);
								return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									className: selected === id ? "skp-row skp-row-active" : "skp-row",
									onClick: () => {
										setSelected(id);
										setEditMessage(void 0);
										setConfirmDelete(void 0);
										setConfirmImport(void 0);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: "skp-row-name",
											children: [zone === "project" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: `skp-dot ${message.enabled ? "skp-dot-enabled" : ""}`,
												title: message.enabled ? "已启用" : "已禁用"
											}), message.name]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "skp-row-meta",
											children: !message.enabled && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: "skp-tag skp-tag-readonly",
												children: "已禁用"
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "skp-row-desc",
											children: message.text
										})
									]
								}) }, id);
							}), visible.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
								className: "skp-empty",
								children: zone === "project" ? "本项目还没有快捷消息。可到「全局」区导入，或点「+ 新增到项目」。" : "还没有全局快捷消息。点「+ 新增到全局」添加。"
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-detail",
							children: selectedMessage ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickMessageDetail, {
								message: selectedMessage,
								hasWorkspace: !noWorkspace,
								confirmingDelete: confirmDelete === rowId$1(selectedMessage),
								confirmingImport: confirmImport === rowId$1(selectedMessage),
								onEdit: () => setEditMessage(selectedMessage),
								onToggle: () => onToggle(selectedMessage),
								onDelete: () => onDelete(selectedMessage),
								onImport: () => void onImport(selectedMessage)
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "skp-detail-empty",
								children: "选择一条快捷消息查看详情，或新增一条。"
							})
						})]
					}),
					addOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickMessageAddDialog, {
						api: quickApi,
						workspace,
						defaultScope: zone,
						onClose: () => setAddOpen(false),
						onMutated: () => reload()
					}),
					editMessage !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickMessageEditDialog, {
						api: quickApi,
						message: editMessage,
						onClose: () => setEditMessage(void 0),
						onSaved: () => reload()
					})
				]
			});
		}
		/** 详情卡片：归属徽标 + 只读展示条目字段 + 写操作。与 Skills 详情同一
		*  模型：**项目区**条目 = 启用/禁用状态按钮、编辑、删除（两击确认）；
		*  **全局区**条目 = 「导入到本项目」（物理复制快照，项目内已有同名时两击
		*  确认覆盖）、编辑、删除——全局条目不提供启停，启停只在导入后的项目
		*  副本上发生。 */
		function QuickMessageDetail({ message, hasWorkspace, confirmingDelete, confirmingImport, onEdit, onToggle, onDelete, onImport }) {
			const isGlobal = message.scope === "global";
			/** 项目区里来自全局导入的副本（条目带导入标记）：徽标按"出身"标「全局」。 */
			const imported = !isGlobal && message.importedFromGlobal === true;
			/** 项目级引用（内容跟随全局，启停是项目级标记；不提供「编辑」）。 */
			const isReference = message.reference === true;
			/** 移除按钮文案：全局导入的副本 = 「移出」（全局原版仍在全局区）；其余 = 「删除」。 */
			const removeVerb = imported ? "移出" : "删除";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-detail-card",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-detail-head",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: message.name }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: isGlobal || imported ? "skp-tag skp-tag-global" : "skp-tag skp-tag-project",
							title: isGlobal ? "全局快捷消息（对所有项目生效）" : isReference ? "本项目内对全局消息的引用（内容跟随全局，启停只作用于本项目）" : imported ? "本项目内来自全局导入的副本（控制只作用于本项目）" : "本项目内的快捷消息",
							children: isGlobal || imported ? "全局" : "项目"
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-detail-actions",
						children: [
							!isGlobal && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `skp-btn ${message.enabled ? "skp-state-on" : "skp-state-off"}`,
								title: isReference ? message.enabled ? "点击在本项目禁用该引用（全局配置不变）" : "点击在本项目启用该引用（全局配置不变）" : message.enabled ? "点击禁用（保留在配置文件中，从快捷弹层隐藏）" : "点击启用（出现在输入框快捷弹层）",
								onClick: onToggle,
								children: message.enabled ? "已启用" : "已禁用"
							}),
							isGlobal && !message.enabled && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn skp-state-off",
								title: "此全局消息当前为禁用状态；点击恢复启用（对所有项目生效）",
								onClick: onToggle,
								children: "已禁用"
							}),
							isGlobal && hasWorkspace && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: confirmingImport ? "skp-btn skp-btn-danger" : "skp-btn",
								title: confirmingImport ? "项目内已有同名引用，再次点击将重新登记（保留原启停状态，全局配置不变）" : "在本项目登记对全局消息的引用（内容跟随全局，可在本项目启停）",
								onClick: onImport,
								children: confirmingImport ? "确认重复导入同名引用？" : "导入到本项目"
							}),
							!isReference && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								onClick: onEdit,
								children: "编辑"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: confirmingDelete ? "skp-btn skp-btn-danger" : "skp-btn skp-btn-danger-ghost",
								title: isGlobal ? "删除此全局消息；各项目内的引用不受影响（变为悬空引用）" : isReference ? "移出本项目（移除对全局消息的引用，全局原版仍在全局区）" : imported ? "移出本项目（移除全局导入的副本，全局原版仍在全局区）" : "删除本项目中的这条消息",
								onClick: onDelete,
								children: confirmingDelete ? `确认${removeVerb}？` : removeVerb
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
						className: "skp-detail-fields",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "内容" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
								style: {
									whiteSpace: "pre-wrap",
									wordBreak: "break-word"
								},
								children: message.text
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "配置文件" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
								className: "skp-path",
								children: message.filePath
							})
						]
					})
				]
			});
		}
		/** 新增 / 编辑共用的表单字段（分别内嵌在添加 / 编辑弹窗里）。 */
		function QuickMessageForm({ mode, message, workspace, defaultScope, onCancel, onSave }) {
			const isNew = mode === "new";
			const noWorkspace = !hasWorkspaceLabel(workspace);
			const [scope, setScope] = (0, react.useState)(message?.scope ?? defaultScope ?? (noWorkspace ? "global" : "project"));
			const [name, setName] = (0, react.useState)(message?.name ?? "");
			const [text, setText] = (0, react.useState)(message?.text ?? "");
			const [errors, setErrors] = (0, react.useState)([]);
			const [saving, setSaving] = (0, react.useState)(false);
			/** 客户端前置校验（与宿主的 validateQuickMessage 保持同口径，快速反馈）。 */
			const submit = async () => {
				const problems = validateQuickMessage(name, text);
				if (problems.length > 0) {
					setErrors(problems);
					return;
				}
				setSaving(true);
				try {
					await onSave(scope, name.trim(), text);
					setErrors([]);
				} catch (error) {
					setErrors([error instanceof Error ? error.message : String(error)]);
				} finally {
					setSaving(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-form",
				children: [
					errors.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: errors.join("\n")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: "skp-field",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-field-label",
							children: "作用域"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkpSelect, {
							value: scope,
							disabled: !isNew,
							ariaLabel: "快捷消息作用域",
							options: [{
								value: "project",
								label: "项目（.agents/quick-messages.json）",
								disabled: noWorkspace
							}, {
								value: "global",
								label: "全局（~/.agents/quick-messages.json）"
							}],
							onChange: (value) => setScope(value === "project" ? "project" : "global")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: "skp-field",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-field-label",
							children: "名称"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							className: "skp-input",
							value: name,
							disabled: !isNew,
							placeholder: "例如：开场白 / 翻译 / 代码审查",
							onChange: (e) => setName(e.target.value)
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: "skp-field",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-field-label",
							children: "内容"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
							className: "skp-input skp-textarea",
							value: text,
							placeholder: "输入快捷消息的正文，点击后将原样追加到输入框草稿…",
							onChange: (e) => setText(e.target.value)
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-modal-actions",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "skp-btn",
							onClick: onCancel,
							children: "取消"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "skp-btn skp-btn-primary",
							disabled: saving,
							onClick: () => void submit(),
							children: saving ? "保存中…" : isNew ? "新增" : "保存"
						})]
					})
				]
			});
		}
		/** 新增弹窗。 */
		function QuickMessageAddDialog({ api, workspace, defaultScope, onClose, onMutated }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Modal, {
				title: "新增快捷消息",
				onClose,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickMessageForm, {
					mode: "new",
					workspace,
					defaultScope,
					onCancel: onClose,
					onSave: async (scope, name, text) => {
						const result = await api.upsert({
							scope,
							name,
							text
						});
						if (!result.ok) throw new Error(result.errors.join("; "));
						onMutated();
						onClose();
					}
				})
			});
		}
		/** 编辑弹窗（名称不可改，与 MCP 同口径；正文保存时保留原启停态）。 */
		function QuickMessageEditDialog({ api, message, onClose, onSaved }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Modal, {
				title: `编辑「${message.name}」`,
				onClose,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickMessageForm, {
					mode: "edit",
					message,
					onCancel: onClose,
					onSave: async (scope, name, text) => {
						const result = await api.upsert({
							scope,
							name,
							text
						});
						if (!result.ok) throw new Error(result.errors.join("; "));
						onSaved();
						onClose();
					}
				})
			});
		}
		// src/shared/skill-locate.ts
		/**
		* 在相对路径列表中定位 skill 根。路径约定为 posix 风格（`/` 分隔）、
		* 不含 `./` 或 `..` 段（调用方在解压/收集时已规范化）。
		*/
		function locateSkillRoot(paths) {
			const skillFiles = paths.filter((p) => p === "SKILL.md" || p.endsWith("/SKILL.md"));
			if (skillFiles.length > 0) {
				const depth = (p) => p.split("/").length;
				const minDepth = Math.min(...skillFiles.map(depth));
				const shallowest = skillFiles.filter((p) => depth(p) === minDepth);
				if (shallowest.length > 1) return {
					ok: false,
					error: `archive contains multiple skills (${shallowest.map((p) => p.slice(0, -9) || ".").join(", ")}) — pick one or use a subfolder URL`
				};
				const skillFile = shallowest[0];
				return {
					ok: true,
					root: {
						baseDir: skillFile === "SKILL.md" ? "" : skillFile.slice(0, -9),
						kind: "directory"
					}
				};
			}
			const flatCandidates = paths.filter((p) => !p.includes("/") && p.endsWith(".md"));
			if (flatCandidates.length === 1) return {
				ok: true,
				root: {
					baseDir: "",
					kind: "flat"
				}
			};
			if (flatCandidates.length > 1) return {
				ok: false,
				error: `archive has multiple top-level .md files (${flatCandidates.join(", ")}) and no SKILL.md`
			};
			return {
				ok: false,
				error: "no SKILL.md or top-level .md found in archive"
			};
		}
		/**
		* 若所有路径共享同一个首段（zipball 典型的 `<owner>-<repo>-<sha>/` 顶层
		* 文件夹），返回剥掉该首段后的路径列表；否则原样返回。
		*/
		function stripCommonTopFolder(paths) {
			if (paths.length === 0) return paths;
			const firstSegment = paths[0].split("/")[0];
			if (!paths.every((p) => p.includes("/") && p.split("/")[0] === firstSegment)) return paths;
			return paths.map((p) => p.slice(firstSegment.length + 1));
		}
		/**
		* 按定位结果把一组文件裁剪并重定根：只保留 skill 根下的文件，路径改写为
		* 相对 skill 根。flat 布局只保留那个 .md 文件本身。
		*/
		function rerootEntries(entries, root) {
			if (root.kind === "flat") return entries.filter((e) => !e.path.includes("/") && e.path.endsWith(".md"));
			const prefix = root.baseDir === "" ? "" : `${root.baseDir}/`;
			return entries.filter((e) => prefix === "" || e.path.startsWith(prefix)).map((e) => ({
				...e,
				path: prefix === "" ? e.path : e.path.slice(prefix.length)
			}));
		}
		// src/client/unzip.ts
		const EOCD_SIGNATURE = 101010256;
		const CENTRAL_SIGNATURE = 33639248;
		const LOCAL_SIGNATURE = 67324752;
		const EOCD_SEARCH_WINDOW = 65557;
		/** 解压输出的累计上限（zip bomb：高压缩比输入可膨胀数 GB 进浏览器内存）。 */
		const MAX_EXTRACT_BYTES = 67108864;
		/** 解压整个 zip；目录条目跳过，不支持的条目抛错。 */
		async function unzip(archive) {
			if (typeof DecompressionStream === "undefined") throw new Error("this browser does not support zip extraction (DecompressionStream unavailable)");
			const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
			const decoder = new TextDecoder("utf-8");
			const eocdOffset = findEocd(view);
			const entryCount = view.getUint16(eocdOffset + 10, true);
			let centralOffset = view.getUint32(eocdOffset + 16, true);
			const entries = [];
			let totalBytes = 0;
			for (let i = 0; i < entryCount; i += 1) {
				if (view.getUint32(centralOffset, true) !== CENTRAL_SIGNATURE) throw new Error(`corrupt zip: bad central directory record #${i}`);
				const flags = view.getUint16(centralOffset + 8, true);
				const method = view.getUint16(centralOffset + 10, true);
				const compressedSize = view.getUint32(centralOffset + 20, true);
				const nameLength = view.getUint16(centralOffset + 28, true);
				const extraLength = view.getUint16(centralOffset + 30, true);
				const commentLength = view.getUint16(centralOffset + 32, true);
				const localOffset = view.getUint32(centralOffset + 42, true);
				const name = decoder.decode(archive.subarray(centralOffset + 46, centralOffset + 46 + nameLength)).split("\\").join("/");
				centralOffset += 46 + nameLength + extraLength + commentLength;
				if (name.endsWith("/")) continue;
				if ((flags & 1) !== 0) throw new Error(`encrypted zip entries are not supported ("${name}")`);
				if (localOffset + 30 > view.byteLength || view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) throw new Error(`corrupt zip: bad local header for "${name}"`);
				const localNameLength = view.getUint16(localOffset + 26, true);
				const localExtraLength = view.getUint16(localOffset + 28, true);
				const dataStart = localOffset + 30 + localNameLength + localExtraLength;
				if (compressedSize > view.byteLength - dataStart) throw new Error(`corrupt zip: data overruns archive for "${name}"`);
				const compressed = archive.subarray(dataStart, dataStart + compressedSize);
				let data;
				if (method === 0) {
					if (totalBytes + compressedSize > MAX_EXTRACT_BYTES) throw new Error(`extracted data exceeds ${MAX_EXTRACT_BYTES} bytes (zip bomb?)`);
					data = compressed.slice();
				} else if (method === 8) data = await readWithLimit(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw")), MAX_EXTRACT_BYTES - totalBytes, name);
				else throw new Error(`unsupported zip compression method ${method} ("${name}")`);
				totalBytes += data.byteLength;
				entries.push({
					path: name,
					data
				});
			}
			return entries;
		}
		/** 流式读取解压输出，累计超限即以明确文案拒绝（配合上面的上限分摊）。 */
		async function readWithLimit(stream, limit, name) {
			const reader = stream.getReader();
			const chunks = [];
			let total = 0;
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				total += value.byteLength;
				if (total > limit) {
					await reader.cancel().catch(() => void 0);
					throw new Error(`extracted data for "${name}" exceeds the zip extract limit`);
				}
				chunks.push(value);
			}
			const out = new Uint8Array(total);
			let offset = 0;
			for (const chunk of chunks) {
				out.set(chunk, offset);
				offset += chunk.byteLength;
			}
			return out;
		}
		/** 从尾部窗口倒扫 EOCD 签名；找不到即不是（或已损坏的）zip。 */
		function findEocd(view) {
			if (view.byteLength < 22) throw new Error("not a zip archive (too short)");
			const windowStart = Math.max(0, view.byteLength - EOCD_SEARCH_WINDOW);
			for (let offset = view.byteLength - 22; offset >= windowStart; offset -= 1) if (view.getUint32(offset, true) === EOCD_SIGNATURE) return offset;
			throw new Error("not a zip archive (end of central directory not found)");
		}
		// src/client/zip.ts
		/** base64 → 字节（浏览器 atob；分块避免参数过长）。 */
		function base64ToBytes(base64) {
			const binary = atob(base64);
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
			return bytes;
		}
		/** 把若干条目打成 store-only ZIP，返回整个归档的字节。 */
		function buildZip(entries) {
			const encoder = new TextEncoder();
			const chunks = [];
			const central = [];
			let offset = 0;
			for (const entry of entries) {
				const nameBytes = encoder.encode(entry.name);
				const crc = crc32(entry.data);
				const { dosTime, dosDate } = dosDateTime(/* @__PURE__ */ new Date());
				const local = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(30));
				local.setUint32(0, 67324752, true);
				local.setUint16(4, 20, true);
				local.setUint16(6, 2048, true);
				local.setUint16(8, 0, true);
				local.setUint16(10, dosTime, true);
				local.setUint16(12, dosDate, true);
				local.setUint32(14, crc, true);
				local.setUint32(18, entry.data.length, true);
				local.setUint32(22, entry.data.length, true);
				local.setUint16(26, nameBytes.length, true);
				local.setUint16(28, 0, true);
				chunks.push(new Uint8Array(local.buffer), nameBytes, entry.data);
				const record = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(46));
				record.setUint32(0, 33639248, true);
				record.setUint16(4, 20, true);
				record.setUint16(6, 20, true);
				record.setUint16(8, 2048, true);
				record.setUint16(10, 0, true);
				record.setUint16(12, dosTime, true);
				record.setUint16(14, dosDate, true);
				record.setUint32(16, crc, true);
				record.setUint32(20, entry.data.length, true);
				record.setUint32(24, entry.data.length, true);
				record.setUint16(28, nameBytes.length, true);
				record.setUint32(42, offset, true);
				central.push(new Uint8Array(record.buffer), nameBytes);
				offset += 30 + nameBytes.length + entry.data.length;
			}
			const centralStart = offset;
			let centralSize = 0;
			for (const chunk of central) centralSize += chunk.length;
			const eocd = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(22));
			eocd.setUint32(0, 101010256, true);
			eocd.setUint16(8, entries.length, true);
			eocd.setUint16(10, entries.length, true);
			eocd.setUint32(12, centralSize, true);
			eocd.setUint32(16, centralStart, true);
			const total = centralStart + centralSize + 22;
			const out = new Uint8Array(total);
			let cursor = 0;
			for (const chunk of [
				...chunks,
				...central,
				new Uint8Array(eocd.buffer)
			]) {
				out.set(chunk, cursor);
				cursor += chunk.length;
			}
			return out;
		}
		/** 触发一次浏览器下载（Blob → objectURL → 临时 <a> 点击 → 回收）。 */
		function downloadBytes(filename, data, mime = "application/octet-stream") {
			const blob = new Blob([data], { type: mime });
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = filename;
			anchor.click();
			setTimeout(() => URL.revokeObjectURL(url), 1e3);
		}
		/** CRC-32（ZIP 必需；查表法，表懒初始化一次）。 */
		let crcTable;
		function crc32(data) {
			if (crcTable === void 0) {
				crcTable = /* @__PURE__ */ new Uint32Array(256);
				for (let n = 0; n < 256; n += 1) {
					let c = n;
					for (let k = 0; k < 8; k += 1) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
					crcTable[n] = c >>> 0;
				}
			}
			let crc = 4294967295;
			for (let i = 0; i < data.length; i += 1) crc = (crcTable[(crc ^ data[i]) & 255] ^ crc >>> 8) >>> 0;
			return (crc ^ 4294967295) >>> 0;
		}
		/** Date → DOS 时间/日期字段（ZIP 头部格式；月/年越界时钳位）。 */
		function dosDateTime(date) {
			const year = Math.min(Math.max(date.getFullYear(), 1980), 2107);
			return {
				dosTime: date.getHours() << 11 | date.getMinutes() << 5 | Math.floor(date.getSeconds() / 2),
				dosDate: (year - 1980 & 127) << 9 | date.getMonth() + 1 << 5 | date.getDate()
			};
		}
		// src/client/panel.tsx
		/**
		* Capability Panel 的 React 视图（侧栏底部按钮弹出的浮层面板）。
		*
		* 根容器按能力域分 Tab：
		*   - 快捷消息：项目 + 全局快捷语，支持搜索/过滤与详情视图（见
		*     `quick-messages-panel.tsx`）；
		*   - Skills：项目 + 全局技能，支持搜索/过滤与详情视图；
		*   - MCP：项目 `.mcp.json` + 全局 `mcp.json` 的 server 管理，
		*     带每个 session 的实时挂载状态（见 `mcp-panel.tsx`）。
		*
		* 布局刻意保持朴素（自带 CSS 类，见 styles.ts），对未经确认的 UI 原语
		* 组件零硬依赖。
		*
		* @module dsh-plugin-capability-panel/client/panel
		*/
		/** 每个域 Tab 的展示文案（当前硬编码中文，见 client.ts 的 locale 说明）。 */
		const DOMAIN_LABEL = {
			quickMessages: "快捷消息",
			skills: "技能",
			mcp: "MCP"
		};
		/**
		* 面板根组件：头部（标题 + 项目下拉框 + 关闭按钮 + 域 Tab）
		* + 当前域视图（Skills / MCP）。
		*/
		function CapabilityPanel({ api, onClose }) {
			const [domain, setDomain] = (0, react.useState)("skills");
			const [workspace, setWorkspace] = (0, react.useState)(() => api.workspaceLabel());
			const [projects, setProjects] = (0, react.useState)(() => api.projects());
			const [pinned, setPinned] = (0, react.useState)(() => api.selectedProject());
			(0, react.useEffect)(() => {
				let alive = true;
				const update = () => {
					if (!alive) return;
					setWorkspace(api.workspaceLabel());
					setProjects(api.projects());
					setPinned(api.selectedProject());
				};
				const unsub = api.subscribeWorkspace(update);
				update();
				return () => {
					alive = false;
					unsub();
				};
			}, [api]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "skp-panel",
				"aria-label": "能力面板",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
					className: "skp-header",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-title-row",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-title-main",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "能力面板" }), workspace !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-workspace",
								title: workspace,
								children: workspace
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-title-tools",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkpSelect, {
								className: "skp-dd-scope",
								value: pinned ?? "",
								title: workspace,
								ariaLabel: "项目作用域",
								options: [
									{
										value: "",
										label: "跟随当前会话"
									},
									...projects.map((p) => ({
										value: p.path,
										label: p.title ?? p.path
									})),
									...pinned !== void 0 && !projects.some((p) => p.path === pinned) ? [{
										value: pinned,
										label: pinned
									}] : []
								],
								onChange: (value) => api.selectProject(value === "" ? void 0 : value)
							}), onClose !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								className: "skp-close",
								type: "button",
								"aria-label": "关闭能力面板",
								title: "关闭面板",
								onClick: onClose,
								children: "✕"
							})]
						})]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-tabs",
						role: "tablist",
						children: [
							"quickMessages",
							"skills",
							"mcp"
						].map((d) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							role: "tab",
							"aria-selected": domain === d,
							className: domain === d ? "skp-tab skp-tab-active" : "skp-tab",
							onClick: () => setDomain(d),
							children: DOMAIN_LABEL[d]
						}, d))
					})]
				}), domain === "skills" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkillsView, {
					api,
					workspace
				}) : domain === "mcp" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpView, {
					api,
					workspace
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickMessagesPanel, {
					api,
					workspace
				})]
			});
		}
		/**
		* 侧栏底部入口：Settings 旁的一个按钮，点击切换居中的浮层面板。
		*
		* 根 div 同时包裹按钮与浮层，因此浮层内部的点击不会命中"外部 pointerdown
		* 关闭"的判定。注册目标是根作用域的 `sidebar.footer.action` 列表槽
		* （replace-risk none）：纯增量、不绑定 session。
		*/
		function CapabilitiesFooterAction({ api, wide }) {
			const [open, setOpen] = (0, react.useState)(false);
			const rootRef = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				if (!open) return;
				const onPointerDown = (event) => {
					if (rootRef.current !== null && event.target instanceof Node && !rootRef.current.contains(event.target)) setOpen(false);
				};
				document.addEventListener("pointerdown", onPointerDown, true);
				return () => document.removeEventListener("pointerdown", onPointerDown, true);
			}, [open]);
			(0, react.useEffect)(() => {
				if (!open) return;
				const onKeyDown = (event) => {
					if (event.key === "Escape") setOpen(false);
				};
				document.addEventListener("keydown", onKeyDown);
				return () => document.removeEventListener("keydown", onKeyDown);
			}, [open]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: rootRef,
				className: "skp-foot",
				children: [open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "skp-backdrop",
					onClick: () => setOpen(false)
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "skp-popover",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CapabilityPanel, {
						api,
						onClose: () => setOpen(false)
					})
				})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: "skp-foot-btn",
					"aria-expanded": open,
					title: "能力面板",
					onClick: () => setOpen((value) => !value),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"aria-hidden": "true",
						className: "skp-foot-icon",
						children: "✦"
					}), wide && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "skp-foot-label",
						children: "能力面板"
					})]
				})]
			});
		}
		/**
		* Skills 视图：顶部在「项目 / 全局」两区之间切换。每区列表只含该作用域的
		* 真实文件（项目区 = `<项目>/.agents/skills` 等，全局区 = `~/.agents/skills`
		* 等）。**全局区没有启停/调用方向开关**（全局技能的启停会影响所有项目，
		* 面板不提供），只有「导入到本项目」（物理副本，此后项目内独立控制）、
		* 「在本项目禁用」（shadow stub：项目内屏蔽同名全局技能，可恢复）、导出、
		* 删除；启停与方向控制只出现在项目区——写项目条目的 frontmatter，宿主
		* 原生链路下一步即生效。
		*/
		function SkillsView({ api, workspace }) {
			const skillsApi = api.skills;
			const [zone, setZone] = (0, react.useState)("project");
			const [query, setQuery] = (0, react.useState)("");
			const [selected, setSelected] = (0, react.useState)(void 0);
			const [installOpen, setInstallOpen] = (0, react.useState)(false);
			const { data: allItems, loading, error, reload } = useAsyncList(() => skillsApi.list(), [skillsApi, workspace]);
			const items = allItems ?? [];
			const visible = (0, react.useMemo)(() => {
				const q = query.trim().toLowerCase();
				return items.filter((item) => {
					const inZone = zone === "project" ? isProjectSource(item.source) : !isProjectSource(item.source);
					const inQuery = q.length === 0 || item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
					return inZone && inQuery;
				});
			}, [
				items,
				zone,
				query
			]);
			const selectedItem = items.find((item) => skillRowKey(item) === selected);
			const noWorkspace = !hasWorkspaceLabel(workspace);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-domain",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-subheader",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ZoneTabs, {
								value: zone,
								onChange: (z) => {
									setZone(z);
									setSelected(void 0);
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: "skp-search",
								type: "search",
								placeholder: "搜索技能…",
								value: query,
								onChange: (e) => setQuery(e.target.value)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "skp-btn skp-btn-primary",
								disabled: zone === "project" && noWorkspace,
								title: zone === "project" && noWorkspace ? "项目区需要可写的工作区才能安装" : void 0,
								onClick: () => setInstallOpen(true),
								children: ["+ 安装", zone === "project" ? "到项目" : "到全局"]
							})
						]
					}),
					loading && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-status",
						children: "加载中…"
					}),
					error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: error
					}),
					!loading && !error && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-body",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("ul", {
							className: "skp-list",
							children: [visible.map((item) => {
								const state = invocationState(item);
								return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									className: selected === skillRowKey(item) ? "skp-row skp-row-active" : "skp-row",
									onClick: () => setSelected(skillRowKey(item)),
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "skp-row-name",
										children: [zone === "project" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: `skp-dot ${state === "full" ? "skp-dot-enabled" : state === "partial" ? "skp-dot-partial" : ""}`,
											title: state === "none" ? item.shadowStub === true ? "屏蔽占位：同名全局技能在本项目不可用（删除本条目即可恢复）" : "已禁用（用户与模型都不可调用）" : state === "partial" ? item.modelInvocable ? "仅用户不可调用（模型仍会触发）" : "仅模型不可调用（用户可 /name 调用）" : item.readOnly ? "只读条目" : "已启用（模型与用户均可调用）"
										}), item.name]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "skp-row-desc",
										children: item.description
									})]
								}) }, skillRowKey(item));
							}), visible.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
								className: "skp-empty",
								children: zone === "project" ? "本项目还没有技能。可到「全局」区导入，或点「+ 安装到项目」。" : "还没有全局技能。点「+ 安装到全局」添加。"
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-detail",
							children: selectedItem ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkillDetail, {
								summary: selectedItem,
								api: skillsApi,
								hasWorkspace: !noWorkspace,
								onChanged: () => reload(),
								onRemoved: () => {
									setSelected(void 0);
									reload();
								}
							}, skillRowKey(selectedItem)) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "skp-detail-empty",
								children: "选择一项技能查看详情。"
							})
						})]
					}),
					installOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(InstallDialog, {
						api: skillsApi,
						zone,
						hasWorkspace: !noWorkspace,
						onClose: () => setInstallOpen(false),
						onInstalled: () => {
							setInstallOpen(false);
							reload();
						}
					})
				]
			});
		}
		/** 调用状态三分：全启用 / 全禁用 / 部分禁用（仅其中一个方向被关）。 */
		function invocationState(item) {
			if (item.modelInvocable && item.userInvocable) return "full";
			if (!item.modelInvocable && !item.userInvocable) return "none";
			return "partial";
		}
		/**
		* React 行 key 与选中项标识。
		*
		* 技巧名在合并列表里**不唯一**——同一个名字可能出现在多个根（例如项目
		* 副本遮蔽全局同名项），重复 key 会破坏 React 列表调和（重渲染时残留
		* 过期行）。所以 key 用 `source:name` 复合。
		*/
		function skillRowKey(item) {
			return `${item.source}:${item.name}`;
		}
		/**
		* 详情卡片：元信息 + 路径 + 写操作。只读条目（`.claude` 兼容根）只展示
		* 徽标，不提供操作。
		*
		* - **项目区条目**：写操作 = 启用/禁用与调用方式细调状态按钮、导出下载、
		*   导出到宿主路径、删除。整体按钮的文字与颜色随状态变化（全启用/全禁用/
		*   部分禁用）；「调用方式」字段上是模型/用户两个方向的独立开关（只关其一
		*   即可让 agent 不自动触发、保留用户 /name 手动调用）。启停与方向都写
		*   项目副本的 frontmatter，宿主原生链路下一步即生效。
		* - **全局区条目**：无启停与调用方向控制（启停全局技能会影响所有项目，
		*   面板不提供入口）——写操作有「导入到本项目」（物理复制到
		*   `<项目>/.agents/skills`，此后在本项目内独立控制，快照语义）、
		*   「在本项目禁用 / 恢复」（shadow stub：项目内屏蔽同名全局技能，宿主
		*   rank 原生生效）、导出下载、导出到宿主路径、删除。
		* 标题旁有归属徽标（按作用域着色）：项目=蓝 / 全局=绿；屏蔽占位与被遮蔽
		* 的全局条目附状态徽标（屏蔽占位 / 本项目已禁用 / 项目副本生效中）。
		*
		* 组件以 `key={source:name}` 挂载（见 SkillsView），切换选中行即整体重挂，
		* 因此确认态/错误态不需要手动随行切换重置。
		*/
		function SkillDetail({ summary, api, hasWorkspace, onChanged, onRemoved }) {
			const [busy, setBusy] = (0, react.useState)(false);
			const [opError, setOpError] = (0, react.useState)(void 0);
			const [confirmRemove, setConfirmRemove] = (0, react.useState)(false);
			const [confirmImport, setConfirmImport] = (0, react.useState)(false);
			const [exportPathOpen, setExportPathOpen] = (0, react.useState)(false);
			/**
			* 一键启用/禁用：开关状态 = 模型与用户都可用（两者任一被关即视为禁用）。
			* 操作落盘成功后重拉列表（项目根/全局根读盘）；保留选中，详情随新摘要
			* 刷新（开关、调用方式行都会更新）。
			*/
			const doSetEnabled = async (next) => {
				setBusy(true);
				setOpError(void 0);
				try {
					const result = await api.setEnabled({
						...skillRef(summary),
						enabled: next
					});
					if (!result.ok) {
						setOpError(result.errors.join("; "));
						return;
					}
					onChanged();
				} catch (error) {
					setOpError(String(error));
				} finally {
					setBusy(false);
				}
			};
			/**
			* 细粒度切换其中一个调用方向（另一个方向保持原样）：例如关闭模型调用
			* （agent 不再自动触发，用户仍可 /name 手动调用）。落盘成功后重拉列表，
			* 详情随新摘要刷新（两个方向开关都更新）。
			*/
			const doSetInvocation = async (modelInvocable, userInvocable) => {
				setBusy(true);
				setOpError(void 0);
				try {
					const result = await api.setInvocation({
						...skillRef(summary),
						modelInvocable,
						userInvocable
					});
					if (!result.ok) {
						setOpError(result.errors.join("; "));
						return;
					}
					onChanged();
				} catch (error) {
					setOpError(String(error));
				} finally {
					setBusy(false);
				}
			};
			/** 导出为浏览器下载：flat ⇒ 单个 .md；directory ⇒ 打 zip（store-only）。 */
			const doExportDownload = async () => {
				setBusy(true);
				setOpError(void 0);
				try {
					const result = await api.exportFiles(skillRef(summary));
					if (!result.ok) {
						setOpError(result.errors.join("; "));
						return;
					}
					if (result.format === "flat" && result.files.length === 1) downloadBytes(`${result.name}.md`, base64ToBytes(result.files[0].content), "text/markdown");
					else {
						const zip = buildZip(result.files.map((file) => ({
							name: `${result.name}/${file.path}`,
							data: base64ToBytes(file.content)
						})));
						downloadBytes(`${result.name}.zip`, zip, "application/zip");
					}
				} catch (error) {
					setOpError(String(error));
				} finally {
					setBusy(false);
				}
			};
			/** 移除：两击确认（与 MCP 视图的 Delete 同一交互约定）。 */
			const doRemove = async () => {
				if (!confirmRemove) {
					setConfirmRemove(true);
					return;
				}
				setBusy(true);
				setOpError(void 0);
				try {
					const result = await api.remove(skillRef(summary));
					if (!result.ok) {
						setOpError(result.errors.join("; "));
						setConfirmRemove(false);
						return;
					}
					onRemoved();
				} catch (error) {
					setOpError(String(error));
					setConfirmRemove(false);
				} finally {
					setBusy(false);
				}
			};
			/** 整体启用态 = 模型与用户两种调用都开着（任一被关即视为未全启用）。 */
			const state = invocationState(summary);
			const isGlobal = isGlobalSkillSource(summary.source);
			/**
			* 导入这个**全局** skill 到当前项目：物理复制到 `<项目>/.agents/skills`
			* （目录型连资源，快照语义，此后在本项目内独立控制）。项目区已有同名
			* 条目（未要求覆盖）时进入"确认"态，再次点击覆盖复制。成功后重拉列表
			* （切到项目区可见、可启停）。
			*/
			const doImport = async (overwrite) => {
				setBusy(true);
				setOpError(void 0);
				try {
					const result = await api.importToProject({
						name: summary.name,
						fromRoot: summary.root,
						overwrite
					});
					if (!result.ok) {
						if (result.existed === true) {
							setConfirmImport(true);
							return;
						}
						setOpError(result.errors.join("; "));
						return;
					}
					onChanged();
				} catch (error) {
					setOpError(String(error));
				} finally {
					setBusy(false);
				}
			};
			/**
			* 在本项目内禁用这个**全局** skill：生成 shadow stub（项目 `.agents/skills`
			* 下的同名占位，frontmatter 双向禁用），宿主按 rank 让它遮蔽全局条目——
			* catalog / skill 工具 / `/name` 三条链路都在本项目内原生拒绝该技能。
			*/
			const doDisableInProject = async () => {
				setBusy(true);
				setOpError(void 0);
				try {
					const result = await api.disableInProject({
						name: summary.name,
						fromRoot: summary.root
					});
					if (!result.ok) {
						setOpError(result.errors.join("; "));
						return;
					}
					onChanged();
				} catch (error) {
					setOpError(String(error));
				} finally {
					setBusy(false);
				}
			};
			/** 恢复：删除本项目内的 shadow stub，该全局技能重新对本项目可见。 */
			const doEnableInProject = async () => {
				setBusy(true);
				setOpError(void 0);
				try {
					const result = await api.enableInProject({ name: summary.name });
					if (!result.ok) {
						setOpError(result.errors.join("; "));
						return;
					}
					onChanged();
				} catch (error) {
					setOpError(String(error));
				} finally {
					setBusy(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "skp-detail-card",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-detail-head",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: summary.name }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: isGlobal ? "skp-tag skp-tag-global" : "skp-tag skp-tag-project",
								title: isGlobal ? "全局技能（对所有项目生效）" : "本项目内的技能",
								children: isGlobal ? "全局" : "项目"
							}),
							summary.readOnly && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-badge",
								children: "只读"
							}),
							summary.shadowStub === true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-badge",
								title: "屏蔽占位：使同名全局技能在本项目不可用；删除本条目即可恢复",
								children: "屏蔽占位"
							}),
							isGlobal && summary.projectShadow === "stub" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-badge",
								title: "本项目内已放置屏蔽占位，此技能在本项目不可用（不影响其它项目）",
								children: "本项目已禁用"
							}),
							isGlobal && summary.projectShadow === "skill" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-badge",
								title: "项目区有同名技能，按宿主优先级在本项目生效的是项目副本",
								children: "项目副本生效中"
							})
						]
					}),
					!summary.readOnly && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-detail-actions",
						children: [
							!isGlobal && summary.shadowStub !== true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `skp-btn ${state === "full" ? "skp-state-on" : state === "partial" ? "skp-state-partial" : "skp-state-off"}`,
								disabled: busy,
								title: state === "full" ? "点击禁用（用户与模型都不可调用）" : "点击启用（恢复用户与模型调用）",
								onClick: () => void doSetEnabled(state !== "full"),
								children: state === "full" ? "已启用" : state === "none" ? "已禁用" : "部分禁用"
							}),
							isGlobal && state !== "full" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn skp-state-off",
								disabled: busy,
								title: "此全局技能当前为禁用状态；点击恢复启用（对所有项目生效）",
								onClick: () => void doSetEnabled(true),
								children: "已禁用"
							}),
							hasWorkspace && isGlobal && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: confirmImport ? "skp-btn skp-btn-danger" : "skp-btn",
								disabled: busy,
								title: confirmImport ? "项目内已有同名技能，再次点击将覆盖为全局副本" : "复制到本项目（.agents/skills），此后可在本项目内独立启停",
								onClick: () => void doImport(confirmImport),
								children: confirmImport ? "确认覆盖项目内的同名技能？" : "导入到本项目"
							}),
							hasWorkspace && isGlobal && summary.projectShadow === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								disabled: busy,
								title: "在本项目内禁用此全局技能（生成屏蔽占位，模型与用户调用都被宿主原生拒绝；不影响其它项目，可随时恢复）",
								onClick: () => void doDisableInProject(),
								children: "在本项目禁用"
							}),
							hasWorkspace && isGlobal && summary.projectShadow === "stub" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								disabled: busy,
								title: "删除本项目内的屏蔽占位，恢复此全局技能在本项目可用",
								onClick: () => void doEnableInProject(),
								children: "在本项目恢复"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								disabled: busy,
								onClick: doExportDownload,
								children: "导出"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								disabled: busy,
								onClick: () => setExportPathOpen(true),
								children: "导出到路径…"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: confirmRemove ? "skp-btn skp-btn-danger" : "skp-btn skp-btn-danger-ghost",
								disabled: busy,
								title: summary.shadowStub === true ? "移除此屏蔽占位，恢复同名全局技能在本项目可用" : isGlobal ? "删除此全局技能（所有项目都不再可用）" : "删除本项目中的这份技能",
								onClick: doRemove,
								children: confirmRemove ? "确认删除？" : "删除"
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
						className: "skp-detail-fields",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "描述" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: summary.description }),
							summary.whenToUse !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "使用时机" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: summary.whenToUse })] }),
							(summary.readOnly || !isGlobal) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "调用方式" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: summary.readOnly || summary.shadowStub === true ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								"模型：",
								summary.modelInvocable ? "✓" : "✗",
								" · 用户：",
								summary.userInvocable ? "✓" : "✗"
							] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "skp-invoke-btns",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									className: `skp-btn ${summary.modelInvocable ? "skp-state-on" : "skp-state-off"}`,
									disabled: busy,
									title: summary.modelInvocable ? "点击关闭模型调用（agent 不再自动触发；用户仍可 /name 调用）" : "点击开启模型调用（agent 可自动触发）",
									onClick: () => void doSetInvocation(!summary.modelInvocable, summary.userInvocable),
									children: ["模型调用 ", summary.modelInvocable ? "✓" : "✗"]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									className: `skp-btn ${summary.userInvocable ? "skp-state-on" : "skp-state-off"}`,
									disabled: busy,
									title: summary.userInvocable ? "点击关闭用户调用（输入框 /name 不再注入此技能；模型仍可自动触发）" : "点击开启用户调用（输入框 /name 可注入此技能）",
									onClick: () => void doSetInvocation(summary.modelInvocable, !summary.userInvocable),
									children: ["用户调用 ", summary.userInvocable ? "✓" : "✗"]
								})]
							}) })] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "来源" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: summary.source }),
							summary.path !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "路径" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
								className: "skp-path",
								children: summary.path
							})] })
						]
					}),
					opError !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-error",
						children: opError
					}),
					exportPathOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ExportToPathDialog, {
						summary,
						api,
						onClose: () => setExportPathOpen(false)
					})
				]
			});
		}
		/**
		* 组装一行的寻址入参：优先用宿主给的受管根（精确，覆盖 user-agents 等
		* scope 表达不了的根）；root 缺失时按 source 退化到 scope/target。
		*/
		function skillRef(summary) {
			return summary.root !== void 0 ? {
				name: summary.name,
				root: summary.root
			} : summary.source === "project-dsh" ? {
				name: summary.name,
				scope: "project",
				target: ".dsh"
			} : summary.source === "project-agents" ? {
				name: summary.name,
				scope: "project",
				target: ".agents"
			} : {
				name: summary.name,
				scope: "global"
			};
		}
		/** 安装对话框的来源模式与 Tab 文案。 */
		const INSTALL_MODE = {
			upload: "上传",
			path: "宿主路径",
			url: "URL"
		};
		/**
		* 安装对话框：三种来源——浏览器上传（单个 .md / 整个 skill 目录 / .zip
		* 压缩包）、宿主磁盘路径、URL 下载（GitHub 仓库 / .zip / raw .md）。
		* 目标作用域随所在区固定：全局区只见"全局"，项目区只见"项目（.agents /
		* .dsh 旧位置）"，不再提供跨区目标选择。
		*/
		function InstallDialog({ api, zone, hasWorkspace, onClose, onInstalled }) {
			const [mode, setMode] = (0, react.useState)("upload");
			const [scopeChoice, setScopeChoice] = (0, react.useState)(zone === "global" ? "global" : "project-agents");
			const [overwrite, setOverwrite] = (0, react.useState)(false);
			const [busy, setBusy] = (0, react.useState)(false);
			const [errors, setErrors] = (0, react.useState)([]);
			const [sourcePath, setSourcePath] = (0, react.useState)("");
			const [url, setUrl] = (0, react.useState)("");
			const [picked, setPicked] = (0, react.useState)(void 0);
			const fileInputRef = (0, react.useRef)(null);
			const dirInputRef = (0, react.useRef)(null);
			const zipInputRef = (0, react.useRef)(null);
			/** 选中单个 .md 文件（flat 安装）。 */
			const onPickFile = async (input) => {
				const file = input.files?.[0];
				input.value = "";
				if (file === void 0) return;
				setErrors([]);
				try {
					const content = await fileToBase64(file);
					setPicked({
						label: file.name,
						files: [{
							path: file.name,
							content
						}]
					});
				} catch (error) {
					setErrors([String(error)]);
				}
			};
			/**
			* 选中整个目录（directory 安装）：webkitRelativePath 形如
			* `<folder>/<rel>`，剥掉首段得到 skill 内部相对路径；根上必须有 SKILL.md。
			*/
			const onPickDirectory = async (input) => {
				const files = Array.from(input.files ?? []);
				input.value = "";
				if (files.length === 0) return;
				setErrors([]);
				try {
					const payload = [];
					let folder = "";
					for (const file of files) {
						const segments = (file.webkitRelativePath || file.name).split("/");
						folder = segments[0] ?? folder;
						const inner = segments.slice(1).join("/");
						if (inner.length === 0) continue;
						payload.push({
							path: inner,
							content: await fileToBase64(file)
						});
					}
					if (!payload.some((entry) => entry.path === "SKILL.md")) {
						setPicked(void 0);
						setErrors([`文件夹 "${folder}" 的根目录下没有 SKILL.md`]);
						return;
					}
					setPicked({
						label: `${folder}/（${payload.length} 个文件）`,
						files: payload
					});
				} catch (error) {
					setErrors([String(error)]);
				}
			};
			/**
			* 选中 .zip 压缩包：浏览器端解压 → 剥公共顶层文件夹 → 与宿主下载安装
			* 同一套 locate 口径定位 skill 根（唯一 SKILL.md 或单 flat .md）→
			* 重定根为上传清单。
			*/
			const onPickArchive = async (input) => {
				const file = input.files?.[0];
				input.value = "";
				if (file === void 0) return;
				setErrors([]);
				try {
					const entries = await unzip(new Uint8Array(await file.arrayBuffer()));
					const stripped = stripCommonTopFolder(entries.map((entry) => entry.path));
					const normalized = entries.map((entry, i) => ({
						...entry,
						path: stripped[i]
					}));
					const located = locateSkillRoot(normalized.map((entry) => entry.path));
					if (!located.ok) {
						setPicked(void 0);
						setErrors([located.error]);
						return;
					}
					const payload = rerootEntries(normalized, located.root).map((entry) => ({
						path: entry.path,
						content: bytesToBase64(entry.data)
					}));
					setPicked({
						label: `${file.name}（${payload.length} 个文件）`,
						files: payload
					});
				} catch (error) {
					setPicked(void 0);
					setErrors([String(error)]);
				}
			};
			const doInstall = async () => {
				setBusy(true);
				setErrors([]);
				const scope = scopeChoice === "global" ? "global" : "project";
				const target = scopeChoice === "project-agents" ? ".agents" : scopeChoice === "project-dsh" ? ".dsh" : void 0;
				try {
					const result = mode === "upload" ? await api.installUpload({
						scope,
						target,
						files: picked?.files ?? [],
						overwrite
					}) : mode === "path" ? await api.installFromPath({
						scope,
						target,
						sourcePath: sourcePath.trim(),
						overwrite
					}) : await api.installFromUrl({
						scope,
						target,
						url: url.trim(),
						overwrite
					});
					if (!result.ok) {
						setErrors(result.errors);
						return;
					}
					onInstalled();
				} catch (error) {
					setErrors([String(error)]);
				} finally {
					setBusy(false);
				}
			};
			const canSubmit = !busy && (mode === "upload" ? picked !== void 0 : mode === "path" ? sourcePath.trim().length > 0 : url.trim().length > 0);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Modal, {
				title: "安装技能",
				onClose,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "skp-form",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-tabs",
							role: "tablist",
							children: Object.keys(INSTALL_MODE).map((m) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								role: "tab",
								"aria-selected": mode === m,
								className: mode === m ? "skp-tab skp-tab-active" : "skp-tab",
								onClick: () => setMode(m),
								children: INSTALL_MODE[m]
							}, m))
						}),
						mode === "upload" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-field",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "来源"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "skp-subheader-row",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: "skp-btn",
											onClick: () => fileInputRef.current?.click(),
											children: "选择 .md 文件"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: "skp-btn",
											onClick: () => dirInputRef.current?.click(),
											children: "选择文件夹"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: "skp-btn",
											onClick: () => zipInputRef.current?.click(),
											children: "选择 .zip"
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									ref: fileInputRef,
									type: "file",
									accept: ".md,text/markdown",
									hidden: true,
									onChange: (e) => void onPickFile(e.currentTarget)
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									ref: (el) => {
										dirInputRef.current = el;
										el?.setAttribute("webkitdirectory", "");
									},
									type: "file",
									multiple: true,
									hidden: true,
									onChange: (e) => void onPickDirectory(e.currentTarget)
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									ref: zipInputRef,
									type: "file",
									accept: ".zip,application/zip",
									hidden: true,
									onChange: (e) => void onPickArchive(e.currentTarget)
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-note",
									children: picked !== void 0 ? `已选择：${picked.label}` : "选择单个 <名称>.md 文件、包含 SKILL.md 的文件夹，或 .zip 压缩包。"
								})
							]
						}),
						mode === "path" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-field",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-field-label",
								children: "宿主上的源路径"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: "skp-input",
								type: "text",
								placeholder: "/path/to/skill 目录或 <名称>.md",
								value: sourcePath,
								onChange: (e) => setSourcePath(e.target.value)
							})]
						}),
						mode === "url" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-field",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-field-label",
									children: "下载 URL"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "skp-input",
									type: "url",
									placeholder: "https://github.com/<owner>/<repo>[/tree/<branch>/<dir>] 或 .zip / .md 链接",
									value: url,
									onChange: (e) => setUrl(e.target.value)
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "skp-note",
									children: "支持 GitHub 仓库（整库或 /tree/… 子目录）、.zip 链接或 raw .md 链接。"
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-field",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-field-label",
								children: "安装到"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkpSelect, {
								value: scopeChoice,
								ariaLabel: "安装目标",
								options: zone === "global" ? [{
									value: "global",
									label: "全局 — ~/.agents/skills"
								}] : [{
									value: "project-agents",
									label: "项目 — .agents/skills（默认）",
									disabled: !hasWorkspace
								}, {
									value: "project-dsh",
									label: "项目 — .dsh/skills（旧）",
									disabled: !hasWorkspace
								}],
								onChange: (value) => setScopeChoice(value)
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: "skp-field skp-field-inline",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: overwrite,
								onChange: (e) => setOverwrite(e.target.checked)
							}), "同名技能已存在时覆盖"]
						}),
						errors.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-error",
							children: errors.join("\n")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-modal-actions",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								onClick: onClose,
								children: "取消"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn skp-btn-primary",
								disabled: !canSubmit,
								onClick: doInstall,
								children: busy ? "安装中…" : "安装"
							})]
						})
					]
				})
			});
		}
		/** 导出到宿主路径的小对话框：目标目录 + 覆盖开关。 */
		function ExportToPathDialog({ summary, api, onClose }) {
			const [destDir, setDestDir] = (0, react.useState)("");
			const [overwrite, setOverwrite] = (0, react.useState)(false);
			const [busy, setBusy] = (0, react.useState)(false);
			const [errors, setErrors] = (0, react.useState)([]);
			const doExport = async () => {
				setBusy(true);
				setErrors([]);
				try {
					const result = await api.exportToPath({
						...skillRef(summary),
						destDir: destDir.trim(),
						overwrite
					});
					if (!result.ok) {
						setErrors(result.errors);
						return;
					}
					onClose();
				} catch (error) {
					setErrors([String(error)]);
				} finally {
					setBusy(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Modal, {
				title: `将「${summary.name}」导出到路径`,
				onClose,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "skp-form",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-field",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "skp-field-label",
								children: "宿主上的目标目录"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: "skp-input",
								type: "text",
								placeholder: "/path/to/目标目录",
								value: destDir,
								onChange: (e) => setDestDir(e.target.value)
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: "skp-field skp-field-inline",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: overwrite,
								onChange: (e) => setOverwrite(e.target.checked)
							}), "目标已存在时覆盖"]
						}),
						errors.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-error",
							children: errors.join("\n")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "skp-modal-actions",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn",
								onClick: onClose,
								children: "取消"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "skp-btn skp-btn-primary",
								disabled: busy || destDir.trim().length === 0,
								onClick: doExport,
								children: busy ? "导出中…" : "导出"
							})]
						})
					]
				})
			});
		}
		/** File → base64（readAsDataURL 剥掉 `data:…;base64,` 前缀）。 */
		function fileToBase64(file) {
			return new Promise((resolve, reject) => {
				const reader = new FileReader();
				reader.onerror = () => reject(reader.error ?? /* @__PURE__ */ new Error(`读取 ${file.name} 失败`));
				reader.onload = () => {
					const dataUrl = String(reader.result);
					resolve(dataUrl.slice(dataUrl.indexOf(",") + 1));
				};
				reader.readAsDataURL(file);
			});
		}
		/** 字节 → base64（分块避免 fromCharCode 参数过长）。 */
		function bytesToBase64(bytes) {
			let binary = "";
			const CHUNK = 32768;
			for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
			return btoa(binary);
		}
		// src/client/composer-common.ts
		/**
		* 输入框工具行三个弹层的共用存储与交互辅助（composer-quick /
		* composer-skills / composer-mcp 各自建一份独立实例，互不影响）。
		*
		* 三个弹层原本各自复制了一份等价的模块级"开合存储"（listeners +
		* openState + openToken + anchorRect）、Esc/外部点击关闭逻辑与锚定样式
		* 计算；这里把三种模式收敛成一套：
		*
		*   - `createComposerStore`：开合状态 + 数据修订号 + 视口锚点 + 可选的分
		*     享数据槽（见 setData 说明）；
		*   - `useComposerStore`：订阅存储（useState + 手动订阅，等价于 mini
		*     useSyncExternalStore）；
		*   - `useWorkspaceLabel`：项目作用域跟随当前工作区或面板钉选；
		*   - `useComposerDismiss`：打开期间的 Esc / 点击弹层外部关闭（捕获阶段
		*     只关闭、不拦截该次点击）；
		*   - `useComposerPopStyle`：弹层贴能力工具组向上展开的定位样式（左侧放
		*     不下时自动向右展开；位置靠实测 getBoundingClientRect 修正）。
		*
		* 共享数据槽（setData / isFresh）用来消除"按钮与弹层对同一份列表各拉一次"
		* 的重复 RPC：弹层打开时拉取并写回数据槽，按钮直接读这份数据（数据修订
		* 号 + 工作区都命中时才算新鲜），只有弹层关闭且数据过期时才自行兜底拉取。
		*
		* @module dsh-plugin-capability-panel/client/composer-common
		*/
		/** 建一份独立的开合存储。 */
		function createComposerStore() {
			const listeners = /* @__PURE__ */ new Set();
			let open = false;
			let token = 0;
			let anchor;
			let data;
			let dataToken = -1;
			let dataWorkspace;
			function emit() {
				for (const listener of [...listeners]) try {
					listener();
				} catch {}
			}
			return {
				getState: () => ({
					open,
					token,
					anchor,
					data,
					dataToken,
					dataWorkspace
				}),
				setOpen(next) {
					const value = next ?? !open;
					if (value === open) return;
					open = value;
					if (value) token += 1;
					emit();
				},
				setAnchor(rect) {
					anchor = {
						left: rect.left,
						right: rect.right,
						top: rect.top
					};
				},
				refresh() {
					token += 1;
					emit();
				},
				setData(workspace, value) {
					data = value;
					dataToken = token;
					dataWorkspace = workspace;
					emit();
				},
				isFresh(workspace) {
					return data !== void 0 && dataToken === token && dataWorkspace === workspace;
				},
				subscribe(listener) {
					listeners.add(listener);
					return () => {
						listeners.delete(listener);
					};
				}
			};
		}
		/** 订阅开合存储（useState + 手动订阅，等价于 mini useSyncExternalStore）。 */
		function useComposerStore(store) {
			const [, force] = (0, react.useState)(0);
			(0, react.useEffect)(() => store.subscribe(() => force((n) => n + 1)), [store]);
			return store.getState();
		}
		/**
		* 项目作用域（.agents/skills、.mcp.json 等）跟随当前工作区或面板里的钉选：
		* 订阅工作区变化并触发重渲染（数据源是 SnapshotStore，本身不具备响应性）。
		*/
		function useWorkspaceLabel(api) {
			const [workspace, setWorkspace] = (0, react.useState)(() => api.workspaceLabel());
			(0, react.useEffect)(() => api.subscribeWorkspace(() => setWorkspace(api.workspaceLabel())), [api]);
			return workspace;
		}
		/**
		* 打开期间的关闭交互：
		*   - Esc 关闭弹层；
		*   - 点击弹层外部关闭：捕获阶段的 pointerdown 只关弹层、不拦截事件
		*     （不用全屏遮罩，该次点击照常落到目标元素上）。落在弹层内部或本触发
		*     按钮上的点击不处理——按钮自身的 onClick 负责开合切换；点其它按钮
		*     （如 MCP 按钮）时本弹层照常关闭且该次点击立即生效。
		*/
		function useComposerDismiss(store, open, popRef, ownButtonClass) {
			(0, react.useEffect)(() => {
				if (!open) return;
				const onKeyDown = (event) => {
					if (event.key === "Escape") store.setOpen(false);
				};
				document.addEventListener("keydown", onKeyDown);
				const onPointerDown = (event) => {
					const target = event.target;
					if (!(target instanceof Node)) return;
					if (popRef.current?.contains(target) === true) return;
					if (target instanceof Element && target.closest(ownButtonClass) !== null) return;
					store.setOpen(false);
				};
				document.addEventListener("pointerdown", onPointerDown, true);
				return () => {
					document.removeEventListener("keydown", onKeyDown);
					document.removeEventListener("pointerdown", onPointerDown, true);
				};
			}, [
				open,
				store,
				popRef,
				ownButtonClass
			]);
		}
		/**
		* 弹层定位的**基准**样式（不含最终位移，见 useComposerPopStyle）。
		*
		* 为什么要有"基准 + 实测位移"两段式：弹层是 `position: fixed`，但宿主在
		* 输入框外层有 transform 祖先，fixed 的包含块因此不是视口而是那个祖先——
		* 直接按 `window.innerWidth/innerHeight` 算出来的 left/bottom 会整体偏移
		* （实测偏 ~200px），且偏移量随宿主布局变化，写死修正值不可靠。
		*
		* 所以这里只给一个稳定的基准位（相对包含块左上/下），真正的位置由
		* `useComposerPopStyle` 在布局阶段用 `getBoundingClientRect()` 实测后，以
		* transform 位移补正到目标视口坐标。transform 位移与 getBoundingClientRect
		* 在同一套视口坐标系里，因此与包含块是谁无关。
		*/
		function composerPopBaseStyle(anchor, width = 280) {
			if (anchor === void 0) return void 0;
			const vw = window.innerWidth;
			return {
				position: "fixed",
				left: 0,
				right: "auto",
				bottom: 0,
				width: Math.min(width, Math.max(200, vw - 16)),
				maxHeight: Math.max(120, Math.min(320, anchor.top - 12))
			};
		}
		/**
		* 弹层定位（实测修正版）：返回基准样式 + 实测得到的 transform 位移。
		*
		* 目标位置（视口坐标）：
		*   - 水平：默认右对齐（右缘贴锚点右缘）；但左缘**不得越过锚点左缘**——
		*     左侧放不下就整体右移到锚点左缘（等价于"往右展开"，不会钻进左侧栏
		*     底下；侧栏在更高层叠上下文里，抬 z-index 也盖不回来）。向右展开后
		*     右缘若溢出视口则退回右对齐，最后钳进视口（左右各留 8px）。
		*   - 垂直：底边贴锚点上方 4px 向上展开；上下越界时往回收。
		*
		* 为什么需要实测：弹层是 `position: fixed`，但宿主在输入框外层有 transform
		* 祖先，fixed 的包含块因此不是视口而是那个祖先——直接按 window 尺寸算出的
		* left/bottom 会整体偏移（实测偏 ~200px），且偏移量随宿主布局变化，写死
		* 修正值不可靠。`getBoundingClientRect()` 与 transform 位移同属一套视口坐标
		* 系，所以"先按视口算出目标位、再量出实际偏差、用 transform 补差"与包含块
		* 是谁无关。
		*
		* 无锚点返回 undefined，由 CSS 类兜底。
		*/
		function useComposerPopStyle(popRef, anchor, width = 280) {
			const [shift, setShift] = (0, react.useState)(void 0);
			(0, react.useLayoutEffect)(() => {
				const pop = popRef.current;
				if (pop === null || anchor === void 0) {
					setShift(void 0);
					return;
				}
				/**
				* 实测一次并算出最终位移。
				*
				* 做法：先摘掉 transform 量出弹层的基准位置（基准样式把 left/bottom 固定
				* 在 0，所以基准位置与视口无关），再按目标视口坐标反推需要的 translate。
				* 全程不用 hit-test：宿主侧栏的毛玻璃层带 pointer-events:none，
				* elementFromPoint / elementsFromPoint 都探不到它，靠命中测试判断"是否
				* 被遮挡"并不可靠，几何计算才是确定的。
				*/
				const measure = () => {
					const previous = pop.style.transform;
					pop.style.transform = "none";
					const base = pop.getBoundingClientRect();
					pop.style.transform = previous;
					if (base.width === 0 || base.height === 0) return void 0;
					const margin = 8;
					const vw = window.innerWidth;
					const vh = window.innerHeight;
					const rightAligned = anchor.right - base.width;
					let targetLeft = Math.max(rightAligned, anchor.left);
					if (targetLeft + base.width > vw - margin) targetLeft = Math.max(margin, Math.min(rightAligned, vw - base.width - margin));
					targetLeft = Math.min(Math.max(targetLeft, margin), Math.max(margin, vw - base.width - margin));
					let targetBottom = anchor.top - 4;
					if (targetBottom - base.height < margin) targetBottom = base.height + margin;
					if (targetBottom > vh - margin) targetBottom = vh - margin;
					return {
						x: targetLeft - base.left,
						y: targetBottom - base.bottom
					};
				};
				const place = () => {
					const next = measure();
					if (next !== void 0) setShift(next);
				};
				place();
				window.addEventListener("resize", place);
				return () => window.removeEventListener("resize", place);
			}, [
				popRef,
				anchor,
				width
			]);
			const base = composerPopBaseStyle(anchor, width);
			if (base === void 0 || shift === void 0) return base;
			return {
				...base,
				transform: `translate(${shift.x}px, ${shift.y}px)`
			};
		}
		/**
		* 从弹层自身向上逐级找 composer 的草稿编辑器：弹层锚点挂在 InputBar 子树
		* 内，第一个包含编辑器（textarea 或 contenteditable）的祖先即 composer
		* 卡片。相对自身元素的作用域查询（只按标签名/属性，不依赖宿主类名），
		* 比全局选择器稳健。
		*/
		function findComposerEditor(from) {
			let node = from?.parentElement ?? null;
			while (node !== null) {
				const textarea = node.querySelector("textarea");
				if (textarea instanceof HTMLTextAreaElement) return textarea;
				const editable = node.querySelector("[contenteditable]:not([contenteditable=\"false\"])");
				if (editable instanceof HTMLElement) return editable;
				node = node.parentElement;
			}
		}
		/** 聚焦草稿编辑器并把光标移到草稿末尾（textarea 与 contenteditable 两种形态都覆盖）。 */
		function focusComposerEditor(editor) {
			if (editor === void 0) return;
			editor.focus();
			if (editor instanceof HTMLTextAreaElement) {
				const end = editor.value.length;
				editor.setSelectionRange(end, end);
				return;
			}
			const selection = window.getSelection();
			if (selection === null) return;
			const range = document.createRange();
			range.selectNodeContents(editor);
			range.collapse(false);
			selection.removeAllRanges();
			selection.addRange(range);
		}
		/**
		* 从存储快照取"当前修订号 + 当前工作区"对应的数据（过期返回 undefined）。
		* 供按钮侧消费弹层拉取的结果，避免两棵树各拉一次同一份列表：
		* 快照来自 `useComposerStore`（存储每次变更都会触发重渲染），这里做纯派生即可。
		*/
		function useComposerData(state, workspace) {
			return state.dataToken === state.token && state.dataWorkspace === workspace ? state.data : void 0;
		}
		// src/client/composer-mcp.tsx
		/**
		* 输入框工具行的 MCP 快捷开关。
		*
		* 两个槽入口（在 client.ts 注册）：
		*   - `conversation.input.left`：ComposerMcpButton —— 能力工具组末尾
		*     （快捷消息 / Skills / MCP 顺序）的小锤子图标按钮；无已启用的 MCP server
		*     时空心描边，有启用时实心填充绿色（成功色）；
		*   - `conversation.input.overlay`：ComposerMcpOverlay —— InputBar 浮动
		*     锚点里的弹层，打开时以**整个能力工具组**的右上角为锚（弹层右下角贴
		*     按钮组右上角，position: fixed 视口定位；三个弹层共用同一锚点、切换时
		*     位置不跳变），容器与行样式对齐宿主 slash 菜单（MenuView）那一族设计
		*     变量，按 当前项目（.mcp.json）/ 全局（~/.agents/mcp.json）分组列出
		*     server 名称，逐行开关控制本项目的启用/禁用（全局条目只切项目级
		*     覆写，不翻全局配置；全局已禁用的条目不列出）。
		*
		* 两个入口是两棵独立的 React 树，开合状态与**列表数据**用模块级存储共享
		* （见 composer-common.ts）：弹层打开时拉取 list + status 并把 list 写回
		* 存储的数据槽，按钮直接从数据槽消费 server 列表计算"有已启用 server"，
		* 避免两棵树各拉一次同一份列表。
		*
		* 启停语义与面板的 MCP 视图一致：项目条目直接写项目配置文件（disabled
		* 字段）；**全局条目只切换本项目**的启用/禁用——走项目级覆写
		* （.agents/capability-overrides.json，兼容旧位置 `.dsh`，其他项目不受影响），不翻全局配置。
		* 宿主在写操作后自动重挂受影响 session 的连接——不是会话内的临时开关。
		*
		* @module dsh-plugin-capability-panel/client/composer-mcp
		*/
		const store$2 = createComposerStore();
		/** 切换（或显式设置）弹层开合；打开时 bump token 触发弹层重拉。 */
		function setComposerMcpOpen(open) {
			store$2.setOpen(open);
		}
		/** 数据已变化（写配置或手动刷新）：bump token，让按钮计数与弹层列表立即重拉。 */
		function refreshComposerMcp() {
			store$2.refresh();
		}
		/** 记录能力工具组的视口位置（在打开弹层前调用）。 */
		function setComposerMcpAnchor(rect) {
			store$2.setAnchor(rect);
		}
		/** 有"已启用且未被遮蔽、本项目未禁用"的 server 时按钮实心填充。 */
		function hasEnabledServer(list) {
			return (list?.servers ?? []).some((s) => s.enabled && !s.shadowed && s.disabledInProject !== true);
		}
		/**
		* 小锤子图标（16px）：filled=false 空心描边，filled=true 实心填充（颜色由按钮类控制）。
		* 路径数据内联自 src/assets/锤子.svg（iconfont 实心剪影，1024 网格）。原路径由
		* 外轮廓 + 内部细节（镂空）两条子路径组成：空心态只描外轮廓（64 ≈ 16px 下的
		* 1px 线宽），避免内部细节描边显得臃肿；实心态按原文件完整填充，并附加同色
		* 同宽描边——描边以轮廓为中心向两侧各延伸一半，空心态的外缘因此比纯剪影外扩
		* 半线宽，实心态补上同样的描边后两态的外轮廓尺寸完全一致。
		*/
		const HAMMER_OUTER = "M533.617778 143.758222h163.726222a27.363556 27.363556 0 0 1 9.841778 52.906667c-84.821333 32.711111-137.671111 61.269333-167.025778 90.112-14.165333 13.937778-22.129778 27.192889-25.884444 40.448a86.471111 86.471111 0 0 0-1.137778 39.651555l1.820444 1.934223a61.496889 61.496889 0 0 1 55.466667 55.409777l309.304889 309.361778a56.32 56.32 0 0 1 0 79.701334l-50.403556 50.460444a56.32 56.32 0 0 1-79.758222 0L440.32 554.439111a61.496889 61.496889 0 0 1-55.466667-55.466667l-14.904889-14.904888-13.425777 13.482666a1.592889 1.592889 0 0 0-0.455111 1.479111l1.991111 8.305778a56.32 56.32 0 0 1-15.075556 52.736l-44.373333 44.373333a56.32 56.32 0 0 1-79.644445 0L143.985778 529.521778a56.376889 56.376889 0 0 1 0-79.701334l44.373333-44.373333a56.376889 56.376889 0 0 1 52.736-15.018667l8.305778 1.934223c0.568889 0.170667 1.137778 0 1.479111-0.398223l16.497778-16.497777a56.376889 56.376889 0 0 1 12.288-61.326223l111.502222-111.502222a201.386667 201.386667 0 0 1 142.336-58.936889z";
		const HAMMER_DETAIL = "m36.864 54.727111h-36.920889c-38.855111 0-76.117333 15.473778-103.594667 42.951111l-111.502222 111.502223a1.592889 1.592889 0 0 0 0 2.275555l3.982222 3.982222a27.363556 27.363556 0 0 1 0 38.684445l-32.768 32.824889a56.32 56.32 0 0 1-52.736 15.075555L228.636444 443.733333a1.592889 1.592889 0 0 0-1.479111 0.455111l-44.373333 44.373334a1.592889 1.592889 0 0 0 0 2.275555l74.808889 74.808889c0.625778 0.568889 1.706667 0.568889 2.275555 0l44.373334-44.373333a1.592889 1.592889 0 0 0 0.398222-1.479111l-1.934222-8.305778a56.32 56.32 0 0 1 15.018666-52.736l32.824889-32.824889a27.363556 27.363556 0 0 1 38.684445 0l42.382222 42.382222a27.363556 27.363556 0 0 1 7.736889 23.552 6.940444 6.940444 0 0 0 1.934222 5.973334c1.649778 1.649778 3.811556 2.275556 6.030222 1.991111a27.363556 27.363556 0 0 1 23.495111 7.68l317.44 317.44c0.682667 0.682667 1.706667 0.682667 2.275556 0l50.517333-50.403556a1.592889 1.592889 0 0 0 0-2.275555l-317.44-317.496889a27.363556 27.363556 0 0 1-7.736889-23.495111 6.940444 6.940444 0 0 0-1.934222-6.030223 6.940444 6.940444 0 0 0-6.030222-1.934222 27.363556 27.363556 0 0 1-23.495111-7.736889l-15.815111-15.815111a27.363556 27.363556 0 0 1-7.281778-13.084444c-6.030222-25.6-6.599111-50.574222 0.341333-74.581334 6.826667-24.064 20.650667-45.283556 40.163556-64.455111 17.635556-17.351111 40.561778-33.564444 68.664889-49.208889z";
		function HammerIcon({ filled }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: "16",
				height: "16",
				viewBox: "0 0 1024 1024",
				"aria-hidden": "true",
				children: filled ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: HAMMER_OUTER + " " + HAMMER_DETAIL,
					fill: "currentColor",
					stroke: "currentColor",
					strokeWidth: 64,
					strokeLinejoin: "round"
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: HAMMER_OUTER,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 64,
					strokeLinejoin: "round"
				})
			});
		}
		/**
		* 小锤子图标按钮：点击开合弹层。无已启用 server 时空心描边（中性灰）；
		* 存在已启用（且未被遮蔽）的 server 时实心填充绿色（成功色，
		* skp-composer-btn-active）。server 列表读弹层写回的数据槽（挂载/工作区
		* 变化后由按钮兜底拉取一次，弹层打开后由弹层负责刷新，避免重复 RPC）。
		*/
		function ComposerMcpButton({ api }) {
			const state = useComposerStore(store$2);
			const workspace = useWorkspaceLabel(api);
			const list = useComposerData(state, workspace);
			(0, react.useEffect)(() => {
				if (state.open) return;
				if (store$2.isFresh(workspace)) return;
				let cancelled = false;
				api.mcp.list().then((fresh) => {
					if (!cancelled) store$2.setData(workspace, fresh);
				}).catch(() => void 0);
				return () => {
					cancelled = true;
				};
			}, [
				api,
				state.open,
				state.token,
				workspace
			]);
			const active = hasEnabledServer(list);
			const className = [
				"skp-composer-btn",
				"skp-composer-btn-mcp",
				state.open ? "skp-composer-btn-open" : "",
				active ? "skp-composer-btn-active" : ""
			].filter(Boolean).join(" ");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className,
				title: "MCP 服务器",
				"aria-label": "MCP 服务器",
				"aria-expanded": state.open,
				onClick: (event) => {
					setComposerMcpAnchor((event.currentTarget.closest(".skp-composer-tools") ?? event.currentTarget).getBoundingClientRect());
					setComposerMcpOpen();
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(HammerIcon, { filled: active })
			});
		}
		/** 复合行 id：同一个 key 可能同时存在于 project 与 global 两个作用域。 */
		function rowId(server) {
			return `${server.scope}:${server.key}`;
		}
		/**
		* 弹层开关语义：项目条目直接写项目配置文件（disabled 字段）；**全局条目
		* 只切换本项目**的启用/禁用——走项目级覆写（.agents/capability-overrides.json），
		* 不翻全局配置，其他项目不受影响。快捷列表只保留全局已启用的条目，因此
		* 全局条的开关恰好是"本项目生效 ↔ 本项目禁用"的翻转。
		*/
		async function toggleServer(api, server) {
			if (server.scope === "project") return api.mcp.setEnabled({
				scope: "project",
				key: server.key,
				enabled: !server.enabled
			});
			return api.overrides.toggle("mcp", server.key);
		}
		/** 开关的 tooltip：说明这条切换会作用到哪里。 */
		function switchTitle(server) {
			if (server.shadowed) return "被项目级同名条目遮蔽（切换只影响配置文件，本项目内不生效）";
			if (server.scope === "project") return server.enabled ? "点击禁用" : "点击启用";
			return server.disabledInProject === true ? "点击在本项目启用（移除项目级禁用声明，全局配置不变）" : "点击在本项目禁用（全局配置不变，其他项目不受影响）";
		}
		/**
		* MCP 快捷开关弹层：按 当前项目 / 全局 分组列出 server 名称，每行一个
		* 启用开关（状态仅保留圆点 tooltip）与刷新按钮（一次性探测：真连接 +
		* listTools 后立即关闭，结果以状态条显示在弹层内）。打开时重拉 list +
		* status（list 写回数据槽供按钮复用）；Esc 或点击弹层外部关闭（捕获阶段
		* pointerdown，只关闭、不拦截该次点击）。
		*/
		function ComposerMcpOverlay({ api }) {
			const state = useComposerStore(store$2);
			const workspace = useWorkspaceLabel(api);
			const [servers, setServers] = (0, react.useState)([]);
			const [mounts, setMounts] = (0, react.useState)({});
			const [loading, setLoading] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)(void 0);
			const [busyRow, setBusyRow] = (0, react.useState)(void 0);
			const [probingRow, setProbingRow] = (0, react.useState)(void 0);
			const [probeNote, setProbeNote] = (0, react.useState)(void 0);
			const [probeRow, setProbeRow] = (0, react.useState)(void 0);
			const popRef = (0, react.useRef)(null);
			const popStyle = useComposerPopStyle(popRef, state.anchor);
			useComposerDismiss(store$2, state.open, popRef, ".skp-composer-btn-mcp");
			(0, react.useEffect)(() => {
				if (!state.open) return;
				let cancelled = false;
				setLoading(true);
				setError(void 0);
				Promise.all([api.mcp.list(), api.mcp.status().catch(() => [])]).then(([list, statuses]) => {
					if (cancelled) return;
					store$2.setData(workspace, list);
					setServers(list.servers);
					setMounts(aggregateMounts(statuses));
				}).catch((err) => {
					if (!cancelled) setError(String(err));
				}).finally(() => {
					if (!cancelled) setLoading(false);
				});
				return () => {
					cancelled = true;
				};
			}, [
				api,
				state.open,
				state.token,
				workspace
			]);
			/** probeNote 的 5 秒倒计时：任何一次结果写入后启动，到时清空 chip。
			*  必须位于 early return（if (!state.open) return null）之前——React 的
			*  条件 Hook 违规会让组件渲染时直接抛错（曾导致弹层点不开的回归）。 */
			(0, react.useEffect)(() => {
				if (probeNote === void 0) return;
				const timer = setTimeout(() => setProbeNote(void 0), 5e3);
				return () => clearTimeout(timer);
			}, [probeNote]);
			if (!state.open) return null;
			/** 启用/禁用：项目条目写项目配置文件；全局条目切本项目启用/禁用（项目级覆写）。
			*  落盘后宿主自动重挂受影响 session，再 bump 修订号让弹层与按钮一起重拉。 */
			const onToggle = async (server) => {
				const id = rowId(server);
				setBusyRow(id);
				setError(void 0);
				const result = await toggleServer(api, server);
				if (!result.ok) setError(result.errors.join("; "));
				setBusyRow(void 0);
				refreshComposerMcp();
			};
			/** 一次性探测（行内刷新按钮）：转圈覆盖整段连接 + listTools 时长。 */
			const onProbe = async (server) => {
				const id = rowId(server);
				setProbingRow(id);
				setProbeNote(void 0);
				setProbeRow(id);
				setError(void 0);
				try {
					const result = await api.mcp.tools({
						scope: server.scope,
						key: server.key
					});
					setProbeNote(result.ok ? {
						ok: true,
						text: `${result.toolNames.length}${result.truncated ? "+" : ""} 个工具 · ${result.durationMs}ms`
					} : {
						ok: false,
						text: `${PROBE_STAGE_LABEL[result.stage] ?? result.stage}：${result.message}`
					});
				} catch (err) {
					setProbeNote({
						ok: false,
						text: String(err)
					});
				} finally {
					setProbingRow(void 0);
				}
			};
			const project = servers.filter((s) => s.scope === "project");
			const globalList = servers.filter((s) => s.scope === "global" && s.enabled);
			const renderRow = (server) => {
				const id = rowId(server);
				const mount = mounts[server.key];
				const busy = busyRow === id;
				const checked = server.scope === "project" ? server.enabled : server.enabled && server.disabledInProject !== true;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "skp-composer-row",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: `skp-composer-dot skp-composer-dot-${mount?.state ?? "none"}`,
							title: server.disabledInProject === true ? "本项目禁用（本项目的 session 不挂载）" : mount === void 0 ? "未挂载到当前会话" : mount.error ?? MOUNT_LABEL[mount.state]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-name",
							children: server.key
						}),
						probeNote !== void 0 && probeRow === id && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: `skp-composer-probe-chip ${probeNote.ok ? "skp-composer-probe-chip-ok" : "skp-composer-probe-chip-fail"}`,
							children: probeNote.text
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "skp-composer-refresh",
							title: "探测工具列表（真连接后立即断开，不改任何配置）",
							"aria-label": `探测 ${server.key} 的工具列表`,
							disabled: probingRow !== void 0,
							onClick: () => void onProbe(server),
							children: probingRow === id ? "…" : "↻"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: "skp-switch",
							title: switchTitle(server),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked,
								disabled: busy,
								onChange: () => void onToggle(server)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "skp-switch-track" })]
						})
					]
				}, id);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: popRef,
				className: "skp-composer-pop",
				role: "dialog",
				"aria-label": "MCP 服务器",
				style: popStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-head",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-title",
							children: "MCP 服务器"
						})
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-banner",
						children: error
					}),
					loading && servers.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-empty",
						children: "加载中…"
					}) : servers.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-composer-empty",
						children: [
							"未发现 MCP 服务器配置。",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("br", {}),
							"在项目 ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: ".mcp.json" }),
							" 或全局 ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "~/.agents/mcp.json" }),
							" 中添加 mcpServers 配置，或在能力面板中新增。"
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-composer-body",
						children: [project.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-composer-group",
							children: "当前项目"
						}), project.map(renderRow)] }), globalList.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-composer-group",
							children: "全局"
						}), globalList.map(renderRow)] })]
					})
				]
			});
		}
		// src/client/composer-skills.tsx
		/**
		* 输入框工具行的 Skills 快捷输入。
		*
		* 两个槽入口（在 client.ts 注册）：
		*   - `conversation.input.left`：ComposerSkillsButton —— 能力工具组中间的
		*     闪电图标按钮（快捷消息 / Skills / MCP 顺序）；草稿里不含已知 `/skill`
		*     口令时空心描边，含已知口令时实心填充绿色（成功色）；
		*   - `conversation.input.overlay`：ComposerSkillsOverlay —— InputBar 浮动
		*     锚点里的弹层，打开时以**整个能力工具组**的右上角为锚（弹层右下角贴
		*     按钮组右上角，三个弹层共用同一锚点、切换时位置不跳变），容器与行样式
		*     对齐宿主 slash 菜单（MenuView）那一族设计变量，按 当前项目/全局 分组
		*     列出 user-invocable 的 skill（名称 + 描述单行省略）。
		*
		* 点击某行把 `/name ` 追加进当前会话的输入草稿并关闭弹层，随后焦点还给
		* composer 的 textarea、光标落在草稿末尾，可以直接继续输入或回车发送。
		* 插入的口令正是宿主 ui-skill 的 '/' 触发源 onPick 返回的纯文本引用形式（`{ text: '/name ' }`）：草稿里
		* 的口令由宿主渲染侧按词表扫描装饰成 chip，发送后 dsh-tool-skill 的
		* `agent/pre-step` 监听用 SKILL_GESTURE（`(^|\s)/name(?=\s|$)`）识别用户
		* 消息里的口令并注入 skill 正文（skill-invocation 上下文消息）。因此这里
		* 只需写草稿文本，不需要也不应该伪造 chip/occurrence 状态。
		* 行右侧还有一个 hover / 键盘聚焦时浮现的小按钮（与宿主主发送键同款向上
		* 箭头图标，28×28 方形圆角）：一键把 `/name ` 作为完整内容直接发送——先
		* `setDraft` 覆盖草稿、再 `submit()` 进入宿主提交流水线，不再经过输入框
		* 草稿（参照 composer-quick 的快捷消息行）。
		*
		* 草稿读写走 session 标准套件：`conversation.input.overlay` 是 session
		* 作用域槽，ui-conversation 的 provide 贡献（hooks: ["input"]、
		* props: ["inputActions"]）会把 `useInput` / `inputActions` 注入条目
		* props；追加草稿只调 `inputActions.setDraft(完整新草稿)`（输入机的唯一公开
		* 写路径），直接发送在 `setDraft` 之后调 `inputActions.submit()`，读取用
		* `useInput((s) => s.draft)` 选择器订阅。
		*
		* 两个入口是两棵独立的 React 树，开合状态与**列表数据**用模块级存储共享
		* （见 composer-common.ts）：弹层打开时拉取 skill 列表并写回存储的数据槽，
		* 按钮直接从数据槽派生"草稿含口令"状态，避免两棵树各拉一次同一份列表。
		* 按钮的"草稿含 skill 口令"状态随数据修订号（打开弹层）与 session 标准
		* 套件注入的 `useInput((s) => s.draft)` 订阅更新（草稿每次编辑都会重渲染
		* 工具行；DSH 0.3 起该槽的 owner props 为空，不再有 `input` 快照）。
		*
		* @module dsh-plugin-capability-panel/client/composer-skills
		*/
		const store$1 = createComposerStore();
		/** 切换（或显式设置）弹层开合；打开时 bump token 触发弹层重拉。 */
		function setComposerSkillsOpen(open) {
			store$1.setOpen(open);
		}
		/** 记录能力工具组的视口位置（在打开弹层前调用）。 */
		function setComposerSkillsAnchor(rect) {
			store$1.setAnchor(rect);
		}
		/** skill 名转正则字面量（kebab-case 本无需转义，防御未来命名放宽）。 */
		function escapeRegExp(text) {
			return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		}
		/**
		* 合并去重后的 user-invocable skill 列表（项目 + 全局）。
		*
		* 可见性规则与宿主 registry 的解析口径逐字一致——**同名以第一个出现的
		* 条目为准，无论它是否可用**（列表顺序本身就是项目根在前、全局根在后，
		* 与 registry 的 rank 解析同序，见 skills/manager.ts 的 list 排序）：
		*
		*   - 第一个可用（userInvocable）→ 收录；
		*   - 第一个被禁用（项目副本 / shadow stub / 项目原生条目）→ 整个名字排除。
		*     此时宿主解析 `/name` 命中的也是这个被禁用的条目（rank 优先），不注入；
		*     若放行全局同名条目进弹层，用户点到的就是死口令。
		*
		* `.claude` 兼容根（面板只读展示）不参与宿主 registry（rank 表里没有它），
		* 其条目一律排除——列出来同样是死口令。
		*/
		function invocableSkills(list) {
			const seen = /* @__PURE__ */ new Set();
			const result = [];
			for (const item of list) {
				if (item.source === "project-claude" || item.source === "user-claude") continue;
				if (seen.has(item.name)) continue;
				seen.add(item.name);
				if (!item.userInvocable) continue;
				result.push(item);
			}
			return result;
		}
		/** 草稿里是否出现已知 skill 口令（与宿主 SKILL_GESTURE 同口径）。 */
		function draftHasSkill(draft, names) {
			if (draft.length === 0 || names.length === 0) return false;
			return new RegExp(`(^|\\s)/(${names.map(escapeRegExp).join("|")})(?=\\s|$)`).test(draft);
		}
		/**
		* 闪电图标（16px）：filled=false 空心描边，filled=true 实心填充（颜色由按钮
		* 类控制）。单条闭合外轮廓、无内部细节子路径，因此空心态直接整条描边；
		* 实心态附加同色同宽描边（描边以轮廓为中心向两侧各延伸一半，补上半线宽后
		* 两态外轮廓尺寸完全一致）。strokeWidth 64 ≈ 16px 下的 1px 线宽（1024 网格）。
		*/
		const BOLT_OUTER = "M576 32L288 576h160l-32 416 320-544H576z";
		function BoltIcon({ filled }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: "16",
				height: "16",
				viewBox: "0 0 1024 1024",
				"aria-hidden": "true",
				children: filled ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: BOLT_OUTER,
					fill: "currentColor",
					stroke: "currentColor",
					strokeWidth: 64,
					strokeLinejoin: "round"
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: BOLT_OUTER,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 64,
					strokeLinejoin: "round"
				})
			});
		}
		/** 发送（向上箭头）图标（16px）：与宿主主发送键同款路径（16×16 viewBox，纯填充）。 */
		const SEND_PATH$1 = "M8.3125 0.980183C8.66767 1.0531 8.97902 1.20418 9.2627 1.43233C9.48724 1.61297 9.73029 1.85793 9.97949 2.10714L14.707 6.83468L13.293 8.24874L9 3.95577V15.0417H7V3.95577L2.70703 8.24874L1.29297 6.83468L6.02051 2.10714C6.26971 1.85793 6.51277 1.61297 6.7373 1.43233C6.97662 1.23986 7.28445 1.04402 7.6875 0.980183C7.8973 0.947006 8.1031 0.95516 8.3125 0.980183Z";
		function SendIcon$1() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: "16",
				height: "16",
				viewBox: "0 0 16 16",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: SEND_PATH$1,
					fill: "currentColor"
				})
			});
		}
		/**
		* 闪电图标按钮：点击开合弹层。草稿不含已知 `/skill` 口令时空心描边
		* （中性灰）；含已知口令时实心填充绿色（成功色，skp-composer-btn-active）。
		* skill 名列表读弹层写回的数据槽（按钮不再各自拉取同一份列表）；数据槽
		* 在挂载/工作区切换后由按钮兜底拉一次，弹层打开后由弹层负责刷新。
		* 草稿由上层（client.ts 的槽条目）用 session 标准套件的 `useInput` 选择器
		* 订阅后传入（DSH 0.3 起 `conversation.input.left` 的 owner props 为空）。
		*/
		function ComposerSkillsButton({ api, draft }) {
			const state = useComposerStore(store$1);
			const workspace = useWorkspaceLabel(api);
			const list = useComposerData(state, workspace);
			const names = (0, react.useMemo)(() => list === void 0 ? [] : invocableSkills(list).map((s) => s.name), [list]);
			(0, react.useEffect)(() => {
				if (state.open) return;
				if (store$1.isFresh(workspace)) return;
				let cancelled = false;
				api.skills.list().then((fresh) => {
					if (!cancelled) store$1.setData(workspace, fresh);
				}).catch(() => void 0);
				return () => {
					cancelled = true;
				};
			}, [
				api,
				state.open,
				state.token,
				workspace
			]);
			const active = (0, react.useMemo)(() => draftHasSkill(draft, names), [draft, names]);
			const className = [
				"skp-composer-btn",
				"skp-composer-btn-skills",
				state.open ? "skp-composer-btn-open" : "",
				active ? "skp-composer-btn-active" : ""
			].filter(Boolean).join(" ");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className,
				title: "Skills",
				"aria-label": "Skills",
				"aria-expanded": state.open,
				onClick: (event) => {
					setComposerSkillsAnchor((event.currentTarget.closest(".skp-composer-tools") ?? event.currentTarget).getBoundingClientRect());
					setComposerSkillsOpen();
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BoltIcon, { filled: active })
			});
		}
		/**
		* Skills 快捷输入弹层：按 当前项目/全局 分组列出 user-invocable 的 skill，
		* 顶部一个过滤输入框；点击某行把 `/name ` 追加进草稿并关闭弹层。
		* 打开时重拉列表（并写回数据槽供按钮复用）；Esc 或点击弹层外部关闭
		* （捕获阶段 pointerdown，只关闭、不拦截该次点击）。
		*/
		function ComposerSkillsOverlay({ api, useInput, inputActions }) {
			const state = useComposerStore(store$1);
			const workspace = useWorkspaceLabel(api);
			const [skills, setSkills] = (0, react.useState)([]);
			const [loading, setLoading] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)(void 0);
			const [query, setQuery] = (0, react.useState)("");
			const popRef = (0, react.useRef)(null);
			useComposerDismiss(store$1, state.open, popRef, ".skp-composer-btn-skills");
			(0, react.useEffect)(() => {
				if (!state.open) {
					setQuery("");
					return;
				}
				let cancelled = false;
				setLoading(true);
				setError(void 0);
				api.skills.list().then((list) => {
					if (!cancelled) {
						store$1.setData(workspace, list);
						setSkills(invocableSkills(list));
					}
				}).catch((err) => {
					if (!cancelled) setError(String(err));
				}).finally(() => {
					if (!cancelled) setLoading(false);
				});
				return () => {
					cancelled = true;
				};
			}, [
				api,
				state.open,
				state.token,
				workspace
			]);
			if (!state.open) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SkillsPop, {
				anchor: state.anchor,
				popRef,
				skills,
				loading,
				error,
				query,
				setQuery,
				useInput,
				inputActions
			});
		}
		/**
		* 弹层实体（仅在打开时挂载）：在这里调用 useInput 订阅草稿，保证每次渲染
		* 的钩子调用序列一致。
		*/
		function SkillsPop({ anchor, popRef, skills, loading, error, query, setQuery, useInput, inputActions }) {
			const popStyle = useComposerPopStyle(popRef, anchor, 340);
			const draft = typeof useInput === "function" ? useInput((s) => typeof s?.draft === "string" ? s.draft : "") : "";
			const phase = typeof useInput === "function" ? useInput((s) => typeof s?.phase === "string" ? s.phase : "") : "";
			const machineBusy = phase === "adjudicating" || phase === "submitting";
			const canInsert = typeof inputActions?.setDraft === "function";
			const canSend = canInsert && typeof inputActions?.submit === "function" && !machineBusy;
			/** 把 `/name ` 追加到草稿末尾（必要时补一个分隔空格），关闭弹层并把焦点还给输入框。 */
			const onPick = (skill) => {
				if (!canInsert) return;
				const editor = findComposerEditor(popRef.current);
				const separator = draft.length > 0 && !/\s$/.test(draft) ? " " : "";
				inputActions.setDraft(`${draft}${separator}/${skill.name} `);
				setComposerSkillsOpen(false);
				requestAnimationFrame(() => focusComposerEditor(editor));
			};
			/** 把 `/name ` 作为完整内容直接发送（先覆盖草稿、再提交进宿主提交流水线），并关闭弹层。 */
			const onSend = (skill) => {
				if (!canSend) return;
				inputActions.setDraft(`/${skill.name} `);
				setComposerSkillsOpen(false);
				inputActions.submit();
			};
			const keyword = query.trim().toLowerCase();
			const filtered = keyword.length === 0 ? skills : skills.filter((s) => s.name.toLowerCase().includes(keyword) || (s.description ?? "").toLowerCase().includes(keyword));
			const project = filtered.filter((s) => isProjectSource(s.source));
			const globalList = filtered.filter((s) => !isProjectSource(s.source));
			const renderRow = (skill) => {
				const sendLabel = draft.trim() === "" ? `直接发送 /${skill.name}` : `覆盖当前草稿并直接发送 /${skill.name}`;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "skp-composer-skill-row",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "skp-composer-skill",
						disabled: !canInsert,
						title: canInsert ? `输入 /${skill.name}` : "当前会话不支持快速输入",
						onClick: () => onPick(skill),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-skill-name",
							children: skill.name
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-skill-desc",
							children: skill.description
						})]
					}), canSend && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "skp-composer-skill-send",
						title: sendLabel,
						"aria-label": sendLabel,
						onClick: () => onSend(skill),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SendIcon$1, {})
					})]
				}, skill.name);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: popRef,
				className: "skp-composer-pop skp-composer-pop-skills",
				role: "dialog",
				"aria-label": "Skills",
				style: popStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-head",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-title",
							children: "Skills"
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						className: "skp-composer-search",
						type: "search",
						placeholder: "搜索 skill…",
						value: query,
						onChange: (event) => setQuery(event.currentTarget.value)
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-banner",
						children: error
					}),
					loading && skills.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-empty",
						children: "加载中…"
					}) : filtered.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-empty",
						children: skills.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							"未发现可输入的 skill。",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("br", {}),
							"在项目 ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: ".agents/skills" }),
							" 或全局 ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "~/.agents/skills" }),
							" 中添加，或在能力面板中安装。"
						] }) : "没有匹配项。"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-composer-body",
						children: [project.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-composer-group",
							children: "当前项目"
						}), project.map(renderRow)] }), globalList.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-composer-group",
							children: "全局"
						}), globalList.map(renderRow)] })]
					})
				]
			});
		}
		// src/client/composer-quick.tsx
		/**
		* 输入框工具行的快捷消息入口。
		*
		* 两个槽入口（在 client.ts 注册）：
		*   - `conversation.input.left`：ComposerQuickButton —— 聊天气泡图标按钮，
		*     排在能力工具组最前（快捷消息 / Skills / MCP，与面板域 Tab 顺序一致）；
		*     图标恒为空心描边（中性灰），不做启用态实心/变绿——快捷消息没有
		*     "草稿里已触发"或"存在已启用"这类需要聚合信号；
		*   - `conversation.input.overlay`：ComposerQuickOverlay —— InputBar 浮动
		*     锚点里的弹层，打开时以**整个能力工具组**的右上角为锚（弹层右下角贴
		*     按钮组右上角，三个弹层共用同一锚点、切换时位置不跳变），容器与
		*     行样式对齐宿主 slash 菜单（MenuView）那一族设计变量，按
		*     当前项目/全局 分组列出**已启用**的快捷消息（名称 + 正文单行省略），
		*     顶部一个过滤输入框。
		*
		* 点击某行把该消息的正文追加到当前会话的输入草稿并关闭弹层，随后焦点还
		* 给 composer 的 textarea、光标落在草稿末尾，可以直接继续输入或回车发送。
		* 行右侧还有一个 hover / 键盘聚焦时浮现的小按钮（与宿主主发送键同款向上
		* 箭头图标，28×28 方形圆角）：一键把该消息正文作为完整内容直接发送——先
		* `setDraft` 覆盖草稿、再 `submit()` 进入宿主提交流水线，不再经过输入框
		* 草稿。
		* 快捷消息是纯文本（可多行），不像 skills 那样走 `/名称 ` 口令——正文里
		* 若包含 `/skill` 形式的口令，宿主仍会照常渲染成 chip（草稿渲染按词表
		* 扫描），这里不做任何特殊处理。
		*
		* 草稿读写走 session 标准套件：`conversation.input.overlay` 是 session
		* 作用域槽，ui-conversation 的 provide 贡献（hooks: ["input"]、
		* props: ["inputActions"]）会把 `useInput` / `inputActions` 注入条目
		* props；追加草稿只调 `inputActions.setDraft(完整新草稿)`，直接发送在
		* `setDraft` 之后调 `inputActions.submit()`（把当前草稿送进宿主提交流水线），
		* 读取用 `useInput((s) => s.draft)` 选择器订阅。
		*
		* 两个入口是两棵独立的 React 树，开合状态用模块级微存储共享（与
		* composer-mcp / composer-skills 同一模式，实现见 composer-common.ts）。
		* 按钮无需拉取任何数据（图标恒为空心，弹层打开时才按数据修订号与工作区
		* 变化重拉列表）。
		*
		* @module dsh-plugin-capability-panel/client/composer-quick
		*/
		const store = createComposerStore();
		/** 切换（或显式设置）弹层开合；打开时 bump token 触发弹层重拉。 */
		function setComposerQuickOpen(open) {
			store.setOpen(open);
		}
		/** 记录能力工具组的视口位置（在打开弹层前调用）。 */
		function setComposerQuickAnchor(rect) {
			store.setAnchor(rect);
		}
		/**
		* 聊天气泡图标（16px）：恒为空心描边（颜色由按钮类控制）。单条闭合外轮廓
		* （气泡 + 左下角尾巴）、无内部细节子路径，因此整条描边即可。strokeWidth 64
		* ≈ 16px 下的 1px 线宽（1024 网格）。按钮不做实心填充态（见 ComposerQuickButton）。
		*/
		const BUBBLE_OUTER = "M192 256h640a96 96 0 0 1 96 96v256a96 96 0 0 1-96 96H448l-160 128v-128h-96a96 96 0 0 1-96-96V352a96 96 0 0 1 96-96z";
		function BubbleIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: "16",
				height: "16",
				viewBox: "0 0 1024 1024",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: BUBBLE_OUTER,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 64,
					strokeLinejoin: "round"
				})
			});
		}
		/** 发送（向上箭头）图标（16px）：与宿主主发送键同款路径（16×16 viewBox，纯填充）。 */
		const SEND_PATH = "M8.3125 0.980183C8.66767 1.0531 8.97902 1.20418 9.2627 1.43233C9.48724 1.61297 9.73029 1.85793 9.97949 2.10714L14.707 6.83468L13.293 8.24874L9 3.95577V15.0417H7V3.95577L2.70703 8.24874L1.29297 6.83468L6.02051 2.10714C6.26971 1.85793 6.51277 1.61297 6.7373 1.43233C6.97662 1.23986 7.28445 1.04402 7.6875 0.980183C7.8973 0.947006 8.1031 0.95516 8.3125 0.980183Z";
		function SendIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: "16",
				height: "16",
				viewBox: "0 0 16 16",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: SEND_PATH,
					fill: "currentColor"
				})
			});
		}
		/**
		* 聊天气泡按钮：点击开合弹层。图标恒为空心描边（中性灰），不做启用态
		* 实心/变绿（skp-composer-btn-active）；打开时仅由按钮自身类切换背景与
		* 品牌色（skp-composer-btn-open）。无需拉取数据列表。
		*/
		function ComposerQuickButton() {
			const state = useComposerStore(store);
			const className = [
				"skp-composer-btn",
				"skp-composer-btn-quick",
				state.open ? "skp-composer-btn-open" : ""
			].filter(Boolean).join(" ");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className,
				title: "快捷消息",
				"aria-label": "快捷消息",
				"aria-expanded": state.open,
				onClick: (event) => {
					setComposerQuickAnchor((event.currentTarget.closest(".skp-composer-tools") ?? event.currentTarget).getBoundingClientRect());
					setComposerQuickOpen();
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BubbleIcon, {})
			});
		}
		/** 服务是否属于"项目系"（与面板的分组口径一致）。 */
		function isProjectScope(scope) {
			return scope === "project";
		}
		/**
		* 快捷消息弹层：按 当前项目/全局 分组列出**已启用**的快捷消息，
		* 顶部一个过滤输入框；点击某行把正文追加进草稿并关闭弹层。
		* 打开时重拉列表；Esc 或点击弹层外部关闭（捕获阶段 pointerdown，只关闭、
		* 不拦截该次点击）。
		*/
		function ComposerQuickOverlay({ api, useInput, inputActions }) {
			const state = useComposerStore(store);
			const workspace = useWorkspaceLabel(api);
			const [messages, setMessages] = (0, react.useState)([]);
			const [loading, setLoading] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)(void 0);
			const [query, setQuery] = (0, react.useState)("");
			const popRef = (0, react.useRef)(null);
			useComposerDismiss(store, state.open, popRef, ".skp-composer-btn-quick");
			(0, react.useEffect)(() => {
				if (!state.open) {
					setQuery("");
					return;
				}
				let cancelled = false;
				setLoading(true);
				setError(void 0);
				api.quickMessages.list().then((list) => {
					if (!cancelled) setMessages(list.messages.filter((m) => m.enabled && m.disabledInProject !== true && m.shadowed !== true));
				}).catch((err) => {
					if (!cancelled) setError(String(err));
				}).finally(() => {
					if (!cancelled) setLoading(false);
				});
				return () => {
					cancelled = true;
				};
			}, [
				api,
				state.open,
				state.token,
				workspace
			]);
			if (!state.open) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickPop, {
				anchor: state.anchor,
				popRef,
				messages,
				loading,
				error,
				query,
				setQuery,
				useInput,
				inputActions
			});
		}
		/**
		* 弹层实体（仅在打开时挂载）：在这里调用 useInput 订阅草稿，保证每次渲染
		* 的钩子调用序列一致。
		*/
		function QuickPop({ anchor, popRef, messages, loading, error, query, setQuery, useInput, inputActions }) {
			const popStyle = useComposerPopStyle(popRef, anchor, 340);
			const draft = typeof useInput === "function" ? useInput((s) => typeof s?.draft === "string" ? s.draft : "") : "";
			const phase = typeof useInput === "function" ? useInput((s) => typeof s?.phase === "string" ? s.phase : "") : "";
			const machineBusy = phase === "adjudicating" || phase === "submitting";
			const canInsert = typeof inputActions?.setDraft === "function";
			const canSend = canInsert && typeof inputActions?.submit === "function" && !machineBusy;
			/** 把快捷消息的正文追加到草稿末尾（必要时补一个分隔空格），关闭弹层并把焦点还给输入框。 */
			const onPick = (message) => {
				if (!canInsert) return;
				const editor = findComposerEditor(popRef.current);
				const separator = draft.length > 0 && !/\s$/.test(draft) ? " " : "";
				inputActions.setDraft(`${draft}${separator}${message.text}`);
				setComposerQuickOpen(false);
				requestAnimationFrame(() => focusComposerEditor(editor));
			};
			/** 把快捷消息的正文作为完整内容直接发送（先覆盖草稿、再提交进宿主提交流水线），并关闭弹层。 */
			const onSend = (message) => {
				if (!canSend) return;
				inputActions.setDraft(message.text);
				setComposerQuickOpen(false);
				inputActions.submit();
			};
			const keyword = query.trim().toLowerCase();
			const filtered = keyword.length === 0 ? messages : messages.filter((m) => m.name.toLowerCase().includes(keyword) || m.text.toLowerCase().includes(keyword));
			const project = filtered.filter((m) => isProjectScope(m.scope));
			const globalList = filtered.filter((m) => !isProjectScope(m.scope));
			const renderRow = (message) => {
				const sendLabel = draft.trim() === "" ? `直接发送「${message.name}」` : `覆盖当前草稿并直接发送「${message.name}」`;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "skp-composer-quick-row",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "skp-composer-quick-pick",
						disabled: !canInsert,
						title: canInsert ? `输入「${message.name}」` : "当前会话不支持快速输入",
						onClick: () => onPick(message),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-skill-name",
							children: message.name
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-skill-desc",
							children: message.text
						})]
					}), canSend && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "skp-composer-quick-send",
						title: sendLabel,
						"aria-label": sendLabel,
						onClick: () => onSend(message),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SendIcon, {})
					})]
				}, `${message.scope}:${message.name}`);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: popRef,
				className: "skp-composer-pop skp-composer-pop-quick",
				role: "dialog",
				"aria-label": "快捷消息",
				style: popStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-head",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "skp-composer-title",
							children: "快捷消息"
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						className: "skp-composer-search",
						type: "search",
						placeholder: "搜索快捷消息…",
						value: query,
						onChange: (event) => setQuery(event.currentTarget.value)
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-banner",
						children: error
					}),
					loading && messages.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-empty",
						children: "加载中…"
					}) : filtered.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "skp-composer-empty",
						children: messages.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							"未发现快捷消息。",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("br", {}),
							"在能力面板的「快捷消息」域中新增。"
						] }) : "没有匹配项。"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "skp-composer-body",
						children: [project.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-composer-group",
							children: "当前项目"
						}), project.map(renderRow)] }), globalList.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "skp-composer-group",
							children: "全局"
						}), globalList.map(renderRow)] })]
					})
				]
			});
		}
		// src/client.ts
		/**
		* capability-panel 的客户端插件入口。
		*
		* 发布后的 bundle 会把本模块包裹进
		* `window.__ModuleLoader__.load({ id, factory })`（由 tsdown 生成，平台模块
		* 外部化）；这里的源码只导出 `inject` 与 `apply`。
		*
		* 面板入口位于**侧栏底部**：向根作用域的 `sidebar.footer.action` 列表槽
		* （kind `list`、replace-risk `none`）注册一个按钮，摆放在 Settings 旁边；
		* 点击后在其上方弹出锚定浮层面板。纯增量——不遮蔽任何内置 UI，也不绑定
		* 任何 session。
		*
		* @module dsh-plugin-capability-panel/client
		*/
		/** locale 字典的命名空间。 */
		const NS = "capabilityPanel";
		/**
		* 简体中文词典。
		* 注意：当前面板组件直接使用硬编码文案（见 panel.tsx / mcp-panel.tsx /
		* quick-messages-panel.tsx），这组 dictionary 注册后暂无组件读取，属于
		* 后续接入本地化的预留脚手架，两边内容暂时一致。
		*/
		const zh = {
			"panel.title": "能力面板",
			"panel.domain.skills": "技能",
			"panel.domain.mcp": "MCP",
			"panel.scope.all": "全部",
			"panel.scope.project": "项目",
			"panel.scope.global": "全局",
			"panel.search": "搜索…",
			"panel.loading": "加载中…",
			"panel.empty": "没有匹配项。",
			"panel.readonly": "只读",
			"panel.none": "（无工作区）"
		};
		/** 英文词典，键集合与 zh 完全一致（类型上互相约束，防止漏键）。 */
		const en = {
			"panel.title": "Capabilities",
			"panel.domain.skills": "Skills",
			"panel.domain.mcp": "MCP",
			"panel.scope.all": "All",
			"panel.scope.project": "Project",
			"panel.scope.global": "Global",
			"panel.search": "Search…",
			"panel.loading": "Loading…",
			"panel.empty": "Nothing matches.",
			"panel.readonly": "Read-only",
			"panel.none": "(no workspace)"
		};
		/** 客户端强依赖的服务。 */
		const inject = [
			"connection",
			"slots",
			"locale",
			"workspaces",
			"uiSession"
		];
		/**
		* 客户端插件主体：注入样式、注册 locale、构造传输适配器、注册侧栏入口。
		*/
		function apply(ctx) {
			const disposers = [];
			disposers.push(installStyles());
			if (ctx.locale?.register) disposers.push(ctx.locale.register(NS, {
				zh,
				en
			}));
			const workspaceListeners = /* @__PURE__ */ new Set();
			const notifyWorkspaceListeners = () => {
				for (const listener of workspaceListeners) try {
					listener();
				} catch {}
			};
			const selection = { cwd: void 0 };
			const api = createPanelApi({
				rpc: ctx.get("connection")?.rpc,
				currentWorkspaceCwd: () => selection.cwd ?? currentWorkspaceCwd(ctx),
				subscribeWorkspace: (listener) => {
					workspaceListeners.add(listener);
					return () => {
						workspaceListeners.delete(listener);
					};
				},
				listProjects: () => listWorkspaceOptions(ctx),
				selectedProject: () => selection.cwd,
				selectProject: (path) => {
					if (selection.cwd === path) return;
					selection.cwd = path;
					notifyWorkspaceListeners();
				}
			});
			let lastCwd = selection.cwd ?? currentWorkspaceCwd(ctx);
			let lastItemsKey = workspaceItemsKey(ctx);
			const onGraphChange = () => {
				const next = selection.cwd ?? currentWorkspaceCwd(ctx);
				const itemsKey = workspaceItemsKey(ctx);
				if (next === lastCwd && itemsKey === lastItemsKey) return;
				lastCwd = next;
				lastItemsKey = itemsKey;
				notifyWorkspaceListeners();
			};
			const unsubSessions = ctx.get("sessions")?.list?.subscribe?.(onGraphChange);
			const unsubWorkspaces = ctx.get("workspaces")?.list?.subscribe?.(onGraphChange);
			if (typeof unsubSessions === "function") disposers.push(unsubSessions);
			if (typeof unsubWorkspaces === "function") disposers.push(unsubWorkspaces);
			const unsubCurrentSession = subscribeCurrentSession(ctx, onGraphChange);
			if (typeof unsubCurrentSession === "function") disposers.push(unsubCurrentSession);
			if (ctx.slots?.inject && ctx.slots.register) {
				const dispose = ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
					name: "sidebar.footer.action",
					id: "capability-panel",
					order: 10,
					label: "能力面板"
				}, (props) => CapabilitiesFooterAction({
					api,
					wide: props?.wide !== false
				})));
				if (typeof dispose === "function") disposers.push(dispose);
			}
			if (ctx.slots?.inject && ctx.slots.register) {
				const disposeTools = ctx.slots.inject("conversation.input.left", () => ctx.slots.register({
					name: "conversation.input.left",
					id: "capability-panel-tools",
					order: 10,
					label: "能力工具"
				}, (props) => {
					const useInput = typeof props?.useInput === "function" ? props.useInput : void 0;
					const draft = useInput === void 0 ? "" : useInput((s) => typeof s?.draft === "string" ? s.draft : "");
					return (0, react.createElement)("div", { className: "skp-composer-tools" }, ComposerQuickButton(), ComposerSkillsButton({
						api,
						draft
					}), ComposerMcpButton({ api }));
				}));
				if (typeof disposeTools === "function") disposers.push(disposeTools);
				const disposeSkillsOverlay = ctx.slots.inject("conversation.input.overlay", () => ctx.slots.register({
					name: "conversation.input.overlay",
					id: "capability-panel-skills",
					order: 5,
					label: "Skills"
				}, (props) => ComposerSkillsOverlay({
					api,
					useInput: typeof props?.useInput === "function" ? props.useInput : void 0,
					inputActions: typeof props?.inputActions?.setDraft === "function" ? props.inputActions : void 0
				})));
				if (typeof disposeSkillsOverlay === "function") disposers.push(disposeSkillsOverlay);
				const disposeQuickOverlay = ctx.slots.inject("conversation.input.overlay", () => ctx.slots.register({
					name: "conversation.input.overlay",
					id: "capability-panel-quick",
					order: 7,
					label: "快捷消息"
				}, (props) => ComposerQuickOverlay({
					api,
					useInput: typeof props?.useInput === "function" ? props.useInput : void 0,
					inputActions: typeof props?.inputActions?.setDraft === "function" ? props.inputActions : void 0
				})));
				if (typeof disposeQuickOverlay === "function") disposers.push(disposeQuickOverlay);
				const disposeOverlay = ctx.slots.inject("conversation.input.overlay", () => ctx.slots.register({
					name: "conversation.input.overlay",
					id: "capability-panel-mcp",
					order: 10,
					label: "MCP 服务器"
				}, () => ComposerMcpOverlay({ api })));
				if (typeof disposeOverlay === "function") disposers.push(disposeOverlay);
			}
			ctx.effect?.(() => () => {
				for (const dispose of disposers) dispose();
			}, "capability-panel: client");
		}
		/**
		* 推导当前活动的工作区目录（若存在）。
		*
		* 最高保真来源是当前 session 自己的工作目录（`sessions.list` →
		* `byId[current].cwd`）；session 存在但还没有 cwd 时，回退到包含它的
		* Workspace；没有当前 session 时（例如从 hero 屏打开设置）用最近活跃的
		* workspace，再退到第一个注册的 workspace。
		*
		* 注意：workspaces 快照在 `workspaces.list`（SnapshotStore）上——服务本身
		* 没有 getSnapshot，且没有 `current` 字段；它暴露 `items` /
		* `recentWorkspaceId` / `baselinesReady`。
		*/
		function currentWorkspaceCwd(ctx) {
			const current = currentSessionId(ctx);
			try {
				const snap = ctx.get("sessions")?.list?.getSnapshot?.();
				if (typeof current === "string") {
					const cwd = snap?.byId?.[current]?.cwd;
					if (typeof cwd === "string" && cwd.length > 0) return cwd;
				}
			} catch {}
			try {
				const workspaces = ctx.get("workspaces");
				const items = workspaces?.list?.getSnapshot?.()?.items ?? [];
				if (typeof current === "string") {
					const owned = items.find((w) => w.sessionIds?.includes?.(current));
					if (owned?.path) return owned.path;
				}
				const recent = workspaces?.list?.getSnapshot?.()?.recentWorkspaceId;
				if (typeof recent === "string") {
					const item = items.find((w) => w.workspaceId === recent);
					if (item?.path) return item.path;
				}
				return items[0]?.path;
			} catch {
				return;
			}
		}
		/**
		* 读取"当前会话"的 id。
		*
		* DSH 0.2 的 `sessions.list` 快照自带 `current` 字段；0.3 移除了它，
		* 当前会话改由 `uiSession.adapter.current`（HostObservable<StandardSourceBinding>，
		* `value.key` 就是 SessionId）发布。两条路径都试，旧宿主仍能工作。
		*/
		function currentSessionId(ctx) {
			try {
				const legacy = ctx.get("sessions")?.list?.getSnapshot?.()?.current;
				if (typeof legacy === "string") return legacy;
			} catch {}
			try {
				const source = ctx.get("uiSession")?.adapter?.current;
				const key = source?.value?.key ?? source?.getSnapshot?.()?.key;
				if (typeof key === "string" && key.length > 0) return key;
			} catch {}
		}
		/** 当前会话绑定源的订阅句柄（0.3 才有；0.2 返回 undefined）。 */
		function subscribeCurrentSession(ctx, listener) {
			try {
				const source = ctx.get("uiSession")?.adapter?.current;
				if (typeof source?.subscribe !== "function") return void 0;
				return source.subscribe(listener);
			} catch {
				return;
			}
		}
		/** 读取已知工作区，供面板的项目下拉框使用。 */
		function listWorkspaceOptions(ctx) {
			try {
				return (ctx.get("workspaces")?.list?.getSnapshot?.()?.items ?? []).filter((w) => typeof w.path === "string" && w.path.length > 0).map((w) => ({
					id: String(w.workspaceId ?? w.path),
					path: w.path,
					...typeof w.title === "string" && w.title.length > 0 ? { title: w.title } : {}
				}));
			} catch {
				return [];
			}
		}
		/** 工作区列表的廉价变更检测键（用于判断是否需要刷新下拉框）。 */
		function workspaceItemsKey(ctx) {
			return listWorkspaceOptions(ctx).map((o) => `${o.id}:${o.path}:${o.title ?? ""}`).join("|");
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.map