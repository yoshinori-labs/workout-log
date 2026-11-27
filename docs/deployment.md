# GitHub Pages 测试部署

拟使用独立仓库 `workout-log`，默认分支 `main`。标准项目地址为 `https://<所有者>.github.io/workout-log/`。正式确认所有者、仓库名和公开范围后再创建远程仓库、推送代码及启用 Pages。GitHub Free 的 Pages 支持公开仓库。若选择私有仓库，先确认账户方案及费用，Pages 站点的可见性也需单独确认。

## 首次测试部署

1. 仅提交审查通过的程序、文档、依赖锁文件、图标和工作流。排除本地诊断日志、依赖、环境文件、数据库及任何训练导出，逐项核对待提交文件。
2. 在仓库的 Pages 设置中选择 GitHub Actions，推送 `main` 后从 Actions 手动运行一次 **Workout Log Pages**。工作流使用锁定的依赖构建、检查并上传 `dist`。默认推送只构建；确认后续自动发布范围后设置仓库变量 `PAGES_AUTO_DEPLOY=true`。
3. 核对工作流返回的 HTTPS 地址，并在 Safari 上用模拟训练检查首页、训练录入、日历和主屏幕启动。在 Safari 使用分享菜单的「添加到主屏幕」，选择「作为 Web App 打开」。

## 长期使用

- 保持 GitHub Pages 源、`/workout-log/` 路径及 manifest 的有效应用标识固定。`id`、`start_url` 和 `scope` 以 manifest 所在的项目目录为基准。
- 这个测试构建使用内存状态。正式记录真实训练前，须按 [发布要求](requirements.md#正式部署前的发布验收) 完成 IndexedDB、迁移、安全更新、离线和备份恢复测试。后续更新保留用户数据库。
