# 数据安全与云端架构

## 当前交付

0.5.0 增加本地备份。数据库仍为 IndexedDB `workout-log` 版本 1，所有数据从 `training/snapshot` 读取。备份格式版本独立为 1，包含整个快照及 SHA-256 校验。校验能检测内容损坏，备份文件本身为明文。

恢复先校验结构及校验和，再显示新增、重复、活动训练及冲突。去重使用原训练 ID，兼容旧版由首组 ID 派生的键。冲突阻止整次提交；校验、预览或取消阶段不写入数据库。恢复复用原有带修订检查的单个 IndexedDB 事务。

## 云同步方案与状态

本地备份与 Firebase 分阶段交付。Cashflow Calendar 本地代码未发现 Firebase 配置，项目归属和授权须经 Firebase Console 确认。保留 GitHub Pages 为 HTTPS 前端。云端以 Firebase Authentication 确认身份，用 Firestore 子集合 `users/{uid}/workoutLog/{recordId}` 存储独立训练、动作、活动状态和设置文档。

### 开通前的操作

1. 登录 [Firebase Console](https://console.firebase.google.com/)，检查是否有用于 Cashflow Calendar 的项目及对应权限。若已有项目，确认是否可增加独立 Workout Log Web 应用。若没有，创建或指定项目。
2. 在「项目设置 → 常规 → 您的应用」添加 Web 应用，提供 Firebase Web SDK 配置对象。保持 GitHub Pages 托管。无需发送服务账号、管理员密钥或 OAuth 客户端密钥。
3. 在「Authentication → Sign-in method」启用 Google，选择项目支持邮箱。为主屏幕环境准备邮箱密码备用方式时，同时启用 Email/Password。在「Authentication → Settings → Authorized domains」添加 `yoshinori-labs.github.io`。
4. 确认 Firestore 已开通且规则为锁定配置。共用项目时，在现有规则中追加 Workout Log 路径的规则，先用独立模拟项目验证。保持 Cashflow Calendar 现有规则和数据原样。

### 同步实施与验收

- 各账号分开保存本地快照及待上传队列。匿名快照保留到用户预览并确认迁移。空白设备只拉取；迁移先读取云端并按稳定 ID 比对，一致后核对写入回执及读回内容。
- Firestore 以事务核对服务器版本再写入。编辑基线不匹配时保留两侧内容并提示冲突，删除写入有版本的墓碑。离线写入优先保存在 IndexedDB，收到服务器回执后才从待上传队列移除。
- 规则须限制 `request.auth.uid == uid`，拒绝未授权访问和物理删除，约束版本递增。Google 登录优先验证弹窗方式，iPhone 主屏幕需真机验证，邮箱密码作为备用。云同步及生产规则当前待实现和验收。
