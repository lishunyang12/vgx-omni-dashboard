# VGX · 推理优化看板

[总览](https://lishunyang12.github.io/vgx-omni-dashboard/) · [优化案例](https://lishunyang12.github.io/vgx-omni-dashboard/#cases) · [实验复盘](https://lishunyang12.github.io/vgx-omni-dashboard/#review) · [同卡对照](https://lishunyang12.github.io/vgx-omni-dashboard/#compare) · [VGX 榜单与测试点](https://lishunyang12.github.io/vgx-omni-dashboard/#vgx)

跟踪 H3 和 Wan2.2 的推理优化，独立记录 vLLM-Omni 与 SGLang 的表现。时延从客户端提交请求开始，计至媒体下载完成。

## 阅读优化记录

每个实验有一张卡片，包含改动、测量条数、时延和参考视频 PSNR。总览的 Omni 版本对比与独立的同卡双引擎实验分别统计。

- **优化案例**按模型、卡型、卡数和样本范围分组。实线表示每次测量相对首版的时延降幅，虚线保留到当次为止的最佳降幅。计算公式为 1 − 本次中位数 ÷ 首版中位数。保留分支实验和重启复测。硬件节点、运行时或顺序变化也会影响测量，不能将各个百分比相加。
- **前三条**包含单独的短测与完整测量的前三条子集，记录注明来源。完整 20 条单独显示。三个样本仅供筛选，PSNR 反映与参考的相似性，无法单独确认画质等价。
- **本轮更新**每个版本预热一次、实测三条。只有同一配置下的两个版本都完成计时和评分，才能切换至该配置的独立趋势。单版本结果没有相对降幅。
- **同卡对照**在同一组 H200 上使用相同输入和种子。默认查看完整二十条，可切换前三条。时延变化以 SGLang 为分母，负值表示 Omni 更快。

## 从一次短测决定下一步

[实验复盘](https://lishunyang12.github.io/vgx-omni-dashboard/#review)借鉴 [InferRSI 的案例追踪](https://github.com/InferMatrixLab/InferRSI/blob/09d5c87ae93a69274a6a5f4a3bae8a21ebdb058c/docs/dashboard.md)。选择某张卡片即可分享地址，例如 [Wan2.2 B200 ×8](https://lishunyang12.github.io/vgx-omni-dashboard/#review/wan22-B200-8)。从总览或优化案例展开的详情也可以进入复盘。

- **尝试记录**保留已复核的失败原因。共享资源的模型分别记录。只有计时、评分、全部采样和分析都完整时，才能从异常结束的共享任务单独取出已完成的结果。
- **逐条测量**在相同输入上计算节省时间、参考 PSNR 变化和 H3 音频频谱余弦相似度变化。着色标出 PSNR 下降最多的样本。文件一致表示两个版本的媒体文件逐字节相同，不能据此推断观感。
- **耗时分布**用两次带探针的 DiT 前向定位耗时。绿条和蓝条依次对应标注的两次前向。每次取 GPU 活动跨度最长的进程，分类可能重叠，不可直接相加或解释为可节省的时间。
- **下一步**根据实测状态给出建议。缺基线时不能计算增益。三条都加速时，建议检查画质与音频，再重启服务，交换候选与基线的先后顺序。独立复测需要额外的计时记录。仅有采样或短测时不会自动采纳改动。

本地归档按 InferRSI 的[外部记录格式](https://github.com/InferMatrixLab/InferRSI/blob/09d5c87ae93a69274a6a5f4a3bae8a21ebdb058c/docs/dashboard/dashboard-external-records.md)区分性能和质量结论。看板使用现有 VGX 评测流程，没有运行自动搜索或自动合并代码。公开数据仅含筛选过的状态、数值和原因分类。

## 独立的数据源

1. [本轮进度](https://github.com/lishunyang12/vgx-omni-dashboard/tree/live)有变化时更新。前台每 30 秒检查一次，指标未变时约 5 分钟更新采集时间。已核验的历史阶段记录随网页版本归档。
2. [VGX 数据](https://github.com/lishunyang12/vgx-omni-dashboard/tree/vgx)通过[定时工作流](https://github.com/lishunyang12/vgx-omni-dashboard/actions/workflows/vgx.yml)计划每 15 分钟检查一次 [InferenceX VGX](https://inferencex.semianalysis.com/vgx) 的公开历史。前台查看榜单时每分钟检查更新，调度和缓存可能造成额外延迟。以页面显示的最近核验时间为准。
3. 榜单按固定的 H3 和 Wan2.2 工作负载筛选 BF16、并发 1、20 条成功且已核验的最新成绩。按两端各自观测时间选取，机器和版本可能不同。每格内的本地测试状态与公开差距分别更新。本轮未测试的点位仍可有公开成绩。

上游异常时保留上次成功结果。时延、吞吐和能耗使用各自的可比配置，缺少功耗核验时不展示能耗差距。
