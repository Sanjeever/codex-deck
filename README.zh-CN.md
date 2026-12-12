# Codex Deck

[English](README.md) · 简体中文

Codex Deck 是一款桌面应用，用于切换 Codex CLI 的 ChatGPT 账号、查看套餐额度与重置卡，以及只读浏览本地会话。使用 Go、Wails、React 和 shadcn/ui。

![Codex Deck 账号列表与操作菜单](docs/screenshots/accounts.zh-CN.png)

## 核心能力

- 浏览器登录、重新登录，以及单账号 `auth.json` 导入、导出。
- 同步 CLI 当前账号，编辑别名、搜索与排序，切换账号时写入 CLI 文件凭据。
- 查看 5H、Weekly 剩余额度和恢复时间，后台刷新、缓存与认证失效提示。
- 查询与确认使用重置卡，结果未确定时沿用原请求重试。
- WebDAV 自动备份、按设备选择历史快照与整体恢复。
- 隐私模式、单实例、托盘额度与账号切换、可选开机自启动和低额度通知。
- 在“设置 → 常规”切换中英文和深浅色主题，默认跟随系统。
- 展示程序版本，检查正式版更新，确认后下载安装并重启。
- 图形化配置 HTTP/HTTPS 代理，支持连接测试与保存后即时生效。
- 按项目、日期、模型或会话类型筛选本地会话，支持全文搜索、按轮阅读、查看文件变更和复制恢复命令。
- 用时间轴比较账号额度恢复时间，通过轮次地图、文件演进和瀑布图回顾会话，按事件顺序回放。
- 在“洞察”中按日期、项目和模型查看使用趋势，打开相关会话，追踪子代理关系。

![在 Codex Deck 按轮次阅读本地会话](docs/screenshots/sessions.zh-CN.png)

## 安装与使用

从 [GitHub Releases](https://github.com/Sanjeever/codex-deck/releases) 下载对应平台的包，解压后运行。macOS 包包含完整 `.app`；Windows 和 Linux 包包含可执行文件。发布架构与运行依赖见 [开发与发布](docs/development.zh-CN.md)。

在标题栏切换“账号”“会话”和“洞察”。添加账号后可查看额度与执行账号操作。会话与[洞察](docs/usage.zh-CN.md#洞察)直接读取本机 Codex 记录，无需登录。设置通过对话框打开，关闭窗口后仍驻留托盘，通过托盘“退出”结束进程。托盘不可用时，关闭窗口会退出，界面会提示原因。

应用配置、认证导入导出、CLI 切换、WebDAV 与桌面设置见 [使用指南](docs/usage.zh-CN.md)。配置和导出文件含明文登录凭据，请勿公开分享。

README 描述当前源码能力。某个安装包包含哪些功能，以对应发布标签与 Release Notes 为准。

## 开发入口

先按 [开发与发布](docs/development.zh-CN.md) 准备工具链和平台依赖，再在仓库根目录启动完整应用。

```sh
pnpm dev
```

构建桌面应用或运行完整检查。

```sh
pnpm --dir frontend install --frozen-lockfile
pnpm build
pnpm verify
```

Linux 的 WebKitGTK 构建标签、桌面构建、版本 bump、发布和验证边界见开发文档。单独启动 Vite 不包含 Go 后端。

## 项目结构

| 位置 | 职责 |
| --- | --- |
| 根目录 Go 文件 | 程序入口、资源嵌入与构建信息 |
| `internal/app` | Wails 绑定、窗口生命周期与系统交互 |
| `internal/message` | 系统语言解析、桌面与前端共享的双语消息 |
| `internal/deck` | 账号、认证、额度、持久状态与 WebDAV |
| `internal/sessions` | 只读会话解析、本地检索与分页 |
| `internal/autostart`、`internal/tray`、`internal/update`、`internal/network` | 自启动、托盘、程序更新与统一代理路由 |
| `frontend/src` | 应用控制、账号与会话展示、对话框、消息和接口类型 |
| `build`、`scripts`、`.github/workflows` | 平台打包资源、版本工具与发布工作流 |

## 文档入口

- [使用指南](docs/usage.zh-CN.md)：配置、用户操作与兼容性限制。
- [架构与行为契约](docs/architecture.zh-CN.md)：设计理由、必须保留的约束与子系统边界。
- [开发与发布](docs/development.zh-CN.md)：工具链、构建、验证和发布操作。
- [AGENTS.md](AGENTS.md)：Coding Agent 的事实来源、上下文选择与完成标准。
