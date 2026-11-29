# TileSim Web：AI 快速部署指南

> 用途：让新的 AI 从公开 Git 仓库恢复完整本地开发/仿真环境，并启动 Web 与 Bridge。
>
> 适用范围：Windows 10/11、PowerShell、WSL2、Ubuntu-24.04。真实仿真需要后端 TileSim 仓库和 WSL 编译工具链。

## 1. 先回答仓库是否完整

Web 仓库包含完整前端、Python Bridge（`bridge/`）、OpenAPI/JSON Schema、生成客户端、部署脚本和测试。

真实 TileSimCLI、C++ 仿真内核和 CTest 不在 Web 仓库。部署脚本会从以下独立远端获取它们：

```text
https://github.com/lqf0624/tileSim.git
```

默认目录布局如下：

```text
<workspace>/tileSim-web       # 当前 Web 仓库
<workspace>/tileSim           # 后端源码仓库
<workspace>/tileSim-backend   # 后端部署 worktree 和构建输入
```

以下内容不会从远端 Git 恢复，需要本机生成或配置：`node_modules/`、`dist/`、`runtime/` 下的 manifest/release/SQLite、WSL 内编译出来的 TileSimCLI、`runs/` 和 API Key。

## 2. 安装前置条件

在 PowerShell 中确认：

```powershell
git --version
node --version       # 20 或更高
corepack --version
pnpm --version       # package.json 当前要求 pnpm 11
wsl --status
wsl -l -v
```

WSL 中需要可启动的 `Ubuntu-24.04`，并具备后端 `scripts/build_wsl.sh` 所需的 CMake、C++ 编译器、Python 和测试依赖。首次部署还需要访问 GitHub、npm registry 和 Playwright 下载源。

如果当前机器没有 `pnpm`：

```powershell
corepack enable
corepack prepare pnpm@11.19.0 --activate
```

## 3. 从远端干净恢复并部署

```powershell
$Workspace = Join-Path $env:TEMP "tilesim-workspace"
New-Item -ItemType Directory -Force $Workspace | Out-Null
Set-Location $Workspace

git clone https://github.com/wangmapan/tileSim-web.git tileSim-web
Set-Location .\tileSim-web

git status --short --branch
git rev-parse HEAD
corepack enable
.\scripts\bootstrap-workbench.ps1
```

默认 bootstrap 会检查工具链、克隆后端、校验能力目录引用的后端 evidence revision、执行 `pnpm install --frozen-lockfile`、安装 Playwright Chromium、构建后端、运行 CTest/Bridge/Web 门禁、生成 manifest、创建 immutable Web release，并启动或切换 `127.0.0.1:5173`。

如果已有用户正在使用 5173，首次部署使用不重启模式：

```powershell
.\scripts\bootstrap-workbench.ps1 -NoRestart
```

自定义后端路径：

```powershell
.\scripts\bootstrap-workbench.ps1 `
  -BackendRepositoryRoot D:\tileSim `
  -BackendDeploymentRoot D:\tileSim-backend `
  -WslDistro Ubuntu-24.04
```

仅构建前端、不需要 WSL 或后端：

```powershell
.\scripts\bootstrap-workbench.ps1 -BuildOnly -SkipBrowserInstall
```

该模式不能创建真实 simulation run。

## 4. 日常启动

部署完成后：

```powershell
.\scripts\start-workbench.ps1
```

只启动 Bridge、不配置 Evidence Agent：

```powershell
.\scripts\start-workbench.ps1 -WithoutEvidenceAgent
```

只运行前端开发服务器：

```powershell
pnpm dev
```

单独启动 Vite 只提供页面，真实 API、TileSimCLI、运行状态和报告读取仍需要 Bridge。

## 5. 启动后核验

```powershell
Invoke-RestMethod http://127.0.0.1:5173/api/health | ConvertTo-Json -Depth 8
Invoke-RestMethod http://127.0.0.1:5173/api/manifest | ConvertTo-Json -Depth 8
```

至少确认 `execution_ready`、`versions_match`、`state_digests_match` 为 `true`，并确认 `tilesim_cli_digest` 与实际 WSL CLI SHA-256 一致。

浏览器入口：`http://127.0.0.1:5173/`

## 6. 代码变更后的重新部署

```powershell
pnpm contracts:generate
pnpm contracts:check
pnpm typecheck
pnpm build
```

完整验证和 release 切换：

```powershell
.\scripts\update-backend.ps1
```

已明确授权且只复用已验证后端构建、跳过重型测试：

```powershell
.\scripts\deploy-local-backend.ps1 `
  -SourceRoot D:\tileSim `
  -ReuseVerifiedArtifacts `
  -SkipTests
```

`-SkipTests` 会在 manifest 中标记 `skipped:not-run`，不能当作完整验证通过。不要手改 manifest，也不要把旧 `runtime/` 复制到另一份源码上。

## 7. 常见失败处理

- **找不到后端仓库**：传入正确的 `-BackendRepositoryRoot`，不要把非 Git 目录当作后端。
- **找不到 published execution-evidence revision**：后端 checkout 太旧，先更新后端 refs，再重新 bootstrap，不要绕过门禁。
- **没有 deployment manifest**：先运行 bootstrap 或完整 `update-backend.ps1`。
- **5173 已被占用**：先确认是否是用户正在使用的 Bridge。未获授权不要杀进程或切换部署。
- **Provider unavailable**：不影响基础 Web、Bridge、fixture 和本地仿真。Provider 配置不要写入 Git、命令行、日志或提交。

## 8. AI 接手时保留的证据

```powershell
git status --short --branch
git rev-parse HEAD
git worktree list
python bridge/check_schema_set_revision.py
```

AI 不应 reset、clean、stash 或覆盖用户改动。未获部署授权时，不停止、不重启、不替换用户正在使用的 `127.0.0.1:5173`。
