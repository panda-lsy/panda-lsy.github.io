# 你好，我是盛夏

我在 GitHub 上叫 **panda-lsy**，在魔搭社区叫 **盛夏de背影**。我写跨平台应用，也喜欢琢磨一台普通电脑能在本地完成哪些 AI 任务。

## 从一座农场说起

在电脑上玩到一半的《星露谷物语》，能不能换到手机上，接着种同一块地？

这是我做 [SVL](https://svl.qzz.io/) 时遇到的一个问题。启动器起初用来管理游戏实例和 Mod。后来我用 C# 和 .NET 10 把桌面界面从 WPF 迁到 Avalonia，让 Windows、macOS 和 Linux 都能用上它。

要让两台设备接着玩，就得先处理好存档。两边都有进度，该保留哪一份？万一选错了，还能不能找回来？我给开发版加了进度对比、自动备份和恢复功能。Android 版还在真机测试，[这份手册](https://wiki.svl.qzz.io/)里记录了最新进展。

## 让 AI 的答案有据可查

让 AI 画分子结构，哪怕只画错一个化学键，结果也可能变成另一种物质。我用 Flutter 和 Dart 做了 [ChemVision](https://chemvision.qzz.io/)，让用户能查到结构，也能亲手修改。配套的 [ChemVision Skill](#/posts/8) 会调用 PubChem 和 OPSIN，帮模型核对化学名称和分子结构。

做 [LocalPulse Edge](#/posts/5) 时，我关心的是另一个问题。面对几百条评论，AI 凭什么建议我先处理其中几条？我用 Python 和 OpenVINO 把任务分给不同的计算单元。一次实测中，NPU 初筛了 588 条评论，GPU 对其中 48 条做了深度复核。每条处理建议都附上了对应的评论编号，方便回看原文。

我也在 OpenSky 的基础上开发了 [ClearSky（晴空）](https://shengxia.me/ClearSky/)，给桌面语音助手加上中文离线识别、本地声纹验证和自定义唤醒词。

## 比赛与参会

**2024 年**，我的作品[《AI 驱动的社交媒体热点追踪与分析系统》](https://github.com/panda-lsy/RPA-AI-2024-My-Project)获得海南省大学生 RPA+AI 创新挑战赛**省级二等奖**。

**2026 年 9 月 22 至 23 日**，我在苏州参加了 Intel Connection 2026。23 日，我带着 LocalPulse Edge 参加英特尔 × 魔搭智能体技能创新大赛总决赛，获得**优胜奖**。我把展台照片和演示过程写进了[决赛现场记录](#/posts/4)。

## 这个博客

这里是我用 JavaScript 和 Vite 搭的博客。文章和评论存在 Cloudflare D1 里，配图放在 R2，读写都通过 Workers 完成。

你可以到[项目页](#/projects)看看我做的工具和实验，也可以沿着[时间轴](#/timeline)翻翻开发记录。如果你也在折腾 Mod、跑本地模型，或者想聊聊自己写的工具，欢迎给我发邮件。

[GitHub](https://github.com/panda-lsy) · [魔搭社区](https://www.modelscope.cn/profile/mcshengxia) · [shengxia23@hainnu.edu.cn](mailto:shengxia23@hainnu.edu.cn)
