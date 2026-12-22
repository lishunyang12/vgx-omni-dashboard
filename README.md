# VGX · 推理优化看板

[实验总览](https://lishunyang12.github.io/vgx-omni-dashboard/) · [同卡对照](https://lishunyang12.github.io/vgx-omni-dashboard/#compare) · [VGX 榜单](https://lishunyang12.github.io/vgx-omni-dashboard/#vgx) · [InferenceX VGX](https://inferencex.semianalysis.com/vgx)

跟踪 vLLM-Omni 在 H3 和 Wan2.2 上的端到端推理表现，并与 SGLang 做同卡对照。这是独立实验记录，未代表任何项目发布正式成绩。

- **多卡短测**每个版本预热一次，实测三条。只对同卡双版本计算 Omni 自身的时延变化。计时从提交请求开始，到媒体下载完成为止。按模型筛选可同步更新进度、实验列表及待复核项。
- **同卡对照**使用同一组 H200、相同输入和种子。默认查看已核验的完整二十条，可切换前三条。计算时延差距时以 SGLang 为分母。
- **公开成绩**来自 2026-12-22 UTC 的 InferenceX 历史记录。按模型和卡数选取 BF16、并发一、20 条均成功的最新记录。测试日期、节点和后端可能不同。矩阵中保留原始运行链接。

实时数据来自本仓库的 [live 分支](https://github.com/lishunyang12/vgx-omni-dashboard/tree/live)。页面每 30 秒检查进度，指标未变时只定期更新采集时间。上游同步和缓存会增加延迟。更新中断时保留最近一次结果，时间均以页面标记为准。
