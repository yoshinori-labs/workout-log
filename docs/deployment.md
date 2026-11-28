# GitHub Pages 测试部署

公开仓库为 [yoshinori-labs/workout-log](https://github.com/yoshinori-labs/workout-log)，默认分支为 `main`。固定地址为 [Workout Log](https://yoshinori-labs.github.io/workout-log/)。Pages 发布来源为 GitHub Actions。

## 更新测试站点

1. 仅提交审查通过的程序、文档、依赖锁文件、图标和工作流。排除本地诊断日志、依赖、环境文件、数据库及任何训练导出，逐项核对待提交文件。
2. 使用 Git Credential Manager 为 `yoshinori-labs` 完成一次 GitHub 登录，后续由 Windows 凭据管理器保管凭据。确认本地测试通过后，提交审查过的文件，再推送到 `origin/main`。禁止将凭据写入远程 URL、代码、文档或命令参数。
3. 每次更新 `main`，**Workout Log Pages** 会使用锁定的依赖构建、检查并上传 `dist`。可从 Actions 手动重跑。检查部署对应的提交和固定 HTTPS 地址，并在 Safari 上用模拟训练检查首页、训练录入、日历和主屏幕启动。

## 长期使用

- 保持 GitHub Pages 源、`/workout-log/` 路径及 manifest 的有效应用标识固定。`id`、`start_url` 和 `scope` 以 manifest 所在的项目目录为基准。
- 修改程序后提升 `package.json` 版本。生产构建生成固定的 `sw.js` 和带内容指纹的离线入口。从上一构建测试更新并核对 IndexedDB 数据后再推送。已安装旧版可在联网时退出并重新打开，以加载首个含更新功能的版本。
- 当前测试构建使用 IndexedDB。正式记录真实训练前，仍须按 [发布要求](requirements.md#正式部署前的发布验收) 完成 iPhone 主屏幕验收和备份恢复。后续更新保留用户数据库。
