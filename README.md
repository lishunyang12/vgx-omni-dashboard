# VGX inference dashboard

[Overview](https://lishunyang12.github.io/vgx-omni-dashboard/) · [Optimization cases](https://lishunyang12.github.io/vgx-omni-dashboard/#cases) · [Experiment review](https://lishunyang12.github.io/vgx-omni-dashboard/#review) · [Same-GPU comparison](https://lishunyang12.github.io/vgx-omni-dashboard/#compare) · [VGX leaderboard](https://lishunyang12.github.io/vgx-omni-dashboard/#vgx)

Track H3 and Wan2.2 latency from request submission through media download. The dashboard separates vLLM-Omni version tests from comparisons with SGLang.

## Start on Overview

**Same-GPU follow-ups** tracks [H3 on eight H200s](https://lishunyang12.github.io/vgx-omni-dashboard/#review/h3-H200-8) and [Wan2.2 on eight H100s](https://lishunyang12.github.io/vgx-omni-dashboard/#review/wan22-H100-8) separately. Each job times a fresh baseline followed by the candidate on the same GPUs. Three inputs per version give 12 timed requests across both jobs. These local diagnostics do not establish lossless output or official VGX eligibility.

**Native vs fused GELU** isolates activation rounding on eight H200s. Both versions use Omni 6793dedc and the same other optimizations. The baseline uses the original GELU after projection. The candidate fuses bias and GELU. P5 has six timed requests of its own, with queue and GPU time included in round usage. This diagnostic has no SGLang arm.

**Initial Omni tests** keeps the original seven runs, their progress and their allocation times. **What to do next**, **Review** and **Trends** use the new pair for each matching configuration. They never reuse the earlier candidate timing.

**What to do next** groups the seven current configurations by action. Select any run to see the experiment, its individual samples and what needs to happen next. The progress bar counts timed requests. Scored runs have passed file and metric checks. They still need quality review and repeat measurements.

**Round usage** covers the whole multi-GPU screening round even when a model filter is active. Elapsed time starts at the first submission. GPU-hours count allocated GPUs multiplied by runtime, including warmup, profiling and earlier failed attempts. Shared allocations count once. Queue times include dependency waits. An individual run shows its own allocation. A dash means the timing is unavailable.

**Codex tokens** are the change in the main conversation counter since the round started. The total adds cached input, new input and output once each. It excludes separate agent sessions. The counts describe optimization work and are independent of video generation. No per-GPU token allocation or billing estimate is inferred. Time and token counts update with a result change or the five-minute heartbeat.

## Read the results

- **Optimization cases** group runs by model, GPU type, GPU count and sample count. The solid line shows latency reduction since the first run, calculated as 1 − current median ÷ initial median. The dashed line tracks the best reduction so far. Gains do not add up. Hardware, runtime and test order can affect results.
- **First 3 of 20** uses the first three requests from a full run. **Standalone 3** uses a separate short run. The full 20 have their own trend. Three samples help screen changes. Reference PSNR alone cannot establish equivalent video quality.
- **Current tests** use one warmup and three timed requests per version. A comparison trend appears once both versions finish timing and scoring on the same GPUs. A single version gives only absolute latency.
- **Same-GPU comparison** uses identical inputs and seeds on the same H200s. Switch between all 20 samples and the first three. Negative latency change means Omni was faster than SGLang.

## Choose the next test

[Experiment review](https://lishunyang12.github.io/vgx-omni-dashboard/#review) draws on [InferRSI case tracing](https://github.com/InferMatrixLab/InferRSI/blob/09d5c87ae93a69274a6a5f4a3bae8a21ebdb058c/docs/dashboard.md). Open a case and share its URL, such as [Wan2.2 on eight B200s](https://lishunyang12.github.io/vgx-omni-dashboard/#review/wan22-B200-8).

- **Attempts** show known failure causes. When a shared job fails, a model keeps its results only if timing, scoring, profiling and analysis all finished.
- **Per sample** shows time saved, reference PSNR changes and H3 audio spectral cosine similarity changes. The highlight marks the largest PSNR drop. Matching hashes indicate identical files. Different hashes alone do not establish a quality change.
- **GPU time** shows two instrumented DiT steps in green and blue. Each uses the process with the longest GPU activity span. Categories may overlap, so adding them cannot predict savings.
- **Next** suggests a follow-up. If all three requests ran faster, review output quality, restart the service and rerun the candidate before the baseline. An independent retest needs fresh timings.

The local archive follows [InferRSI’s external record format](https://github.com/InferMatrixLab/InferRSI/blob/09d5c87ae93a69274a6a5f4a3bae8a21ebdb058c/docs/dashboard/dashboard-external-records.md) and separates performance and quality verdicts. The VGX workflow does not automatically search for or merge changes. The public feed contains selected metrics, statuses and failure categories.

## Data freshness

The dashboard checks [local progress](https://github.com/lishunyang12/vgx-omni-dashboard/tree/live) every 30 seconds while open. Updates publish on change, with a heartbeat about every five minutes during active tests. Historical runs ship with the site.

A [scheduled workflow](https://github.com/lishunyang12/vgx-omni-dashboard/actions/workflows/vgx.yml) checks [InferenceX VGX](https://inferencex.semianalysis.com/vgx) every 15 minutes. The leaderboard checks the [verified snapshot](https://github.com/lishunyang12/vgx-omni-dashboard/tree/vgx) every minute. Scheduling and caching can delay updates. Check the displayed verification time. Failed refreshes retain the last valid snapshot.

The leaderboard selects each engine’s latest verified BF16 run with concurrency 1 and 20 successful requests for the fixed workload. Machines and versions may differ. Public standings update separately from local tests. Energy comparisons require verified power data.
