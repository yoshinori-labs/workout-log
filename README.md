# Workout Log V0.1

面向 iPhone 的个人力量训练记录 App。当前交付第一阶段可交互原型。

## 本地运行

使用 Node.js 22.12 或更新的版本，以及 pnpm 11。

```sh
pnpm install
pnpm dev
```

打开终端显示的本地地址。用浏览器开发者工具切换到 iPhone 尺寸即可体验手机布局。运行 `pnpm build` 检查 TypeScript 并生成静态文件，运行 `pnpm preview` 预览构建产物。

原型初始动作库和历史记录为空。当前交互使用内存状态，刷新或关闭页面会清空数据。

## 文档

- [产品需求](docs/requirements.md)
- [页面操作流程](docs/flows.md)
- [GitHub Pages 测试部署](docs/deployment.md)
