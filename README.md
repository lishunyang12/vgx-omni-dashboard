# VGX · 推理优化看板

[总览](https://lishunyang12.github.io/vgx-omni-dashboard/) · [优化案例](https://lishunyang12.github.io/vgx-omni-dashboard/#cases) · [同卡对照](https://lishunyang12.github.io/vgx-omni-dashboard/#compare) · [VGX 榜单与测试点](https://lishunyang12.github.io/vgx-omni-dashboard/#vgx)

跟踪 H3 和 Wan2.2 的推理优化，独立记录 vLLM-Omni 与 SGLang 的表现。时延从客户端提交请求开始，计至媒体下载完成。

## 阅读优化记录

每个实验有一张卡片，包含改动、测量条数、时延和参考视频 PSNR。总览的 Omni 版本对比与独立的同卡双引擎实验分别统计。

- **优化案例**按模型、卡型、卡数和样本范围分组。实线表示每次测量相对首版的时延降幅，虚线保留到当次为止的最佳降幅。计算公式为 1 − 本次中位数 ÷ 首版中位数。保留分支实验和重启复测。硬件节点、运行时或顺序变化也会影响测量，不能将各个百分比相加。
- **前三条**包含单独的短测与完整测量的前三条子集，记录注明来源。完整 20 条单独显示。三个样本仅供筛选，PSNR 反映与参考的相似性，无法单独确认画质等价。
- **本轮更新**每个版本预热一次、实测三条。只有同一配置下的两个版本都完成计时和评分，才能切换至该配置的独立趋势。单版本结果没有相对降幅。
- **同卡对照**在同一组 H200 上使用相同输入和种子。默认查看完整二十条，可切换前三条。时延变化以 SGLang 为分母，负值表示 Omni 更快。

## 独立的数据源

1. [本轮进度](https://github.com/lishunyang12/vgx-omni-dashboard/tree/live)有变化时更新。前台每 30 秒检查一次，指标未变时约 5 分钟更新采集时间。已核验的历史阶段记录随网页版本归档。
2. [VGX 数据](https://github.com/lishunyang12/vgx-omni-dashboard/tree/vgx)由[定时工作流](https://github.com/lishunyang12/vgx-omni-dashboard/actions/workflows/vgx.yml)每 15 分钟检查一次 [InferenceX VGX](https://inferencex.semianalysis.com/vgx) 的公开历史。前台查看榜单时每分钟检查更新，调度和缓存可能造成额外延迟。以页面显示的最近核验时间为准。
3. 榜单按固定的 H3 和 Wan2.2 工作负载筛选 BF16、并发 1、20 条成功且已核验的最新成绩。按两端各自观测时间选取，机器和版本可能不同。每格内的本地测试状态与公开差距分别更新。本轮未测试的点位仍可有公开成绩。

上游异常时保留上次成功结果。时延、吞吐和能耗使用各自的可比配置，缺少功耗核验时不展示能耗差距。
