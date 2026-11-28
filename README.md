# Workout Log

面向 iPhone 的个人力量训练记录 App。当前测试版提供五个训练板块、三种动作记录方式和本地历史。

## 本地运行

使用 Node.js 22.12 或更新的版本，以及 pnpm 11。

```sh
pnpm install
pnpm dev
```

打开终端显示的本地地址。用浏览器开发者工具切换到 iPhone 尺寸即可体验手机布局。运行 `pnpm build` 检查 TypeScript 并生成静态文件，运行 `pnpm preview` 预览构建产物。

首次初始化会添加默认动作，OTHER 与训练历史初始为空。动作、训练记录和计时进度保存于当前站点的 IndexedDB。备份恢复和离线验收仍按发布要求推进。

## 文档

- [产品需求](docs/requirements.md)
- [页面操作流程](docs/flows.md)
- [GitHub Pages 测试部署](docs/deployment.md)
- [版本记录](docs/changelog.md)
