## runs
| key | file | at | model | judge | n | errors | null | fallback | judge_missing | sum_case_s | main3 | all_meaning |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A | 2026-12-16T01-47-33-739Z-A.json | 2026-12-16T01:47:33.740Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 194 | 0.339 | 0.560 |
| B' | 2026-12-16T01-47-41-958Z-Bp.json | 2026-12-16T01:47:41.960Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 202 | 0.417 | 0.557 |
| B | 2026-12-16T01-51-17-134Z-B.json | 2026-12-16T01:51:17.135Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 417 | 0.944 | 0.911 |
| B' | 2026-12-26T11-48-09-195Z-Bp.json | 2026-12-26T11:48:09.196Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 1 | 0 | 0 | 259 | 0.617 | 0.664 |
| A | 2026-12-26T11-48-39-219Z-A.json | 2026-12-26T11:48:39.220Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 1 | 0 | 0 | 286 | 0.335 | 0.506 |
| B-nopersona | 2026-12-26T11-51-20-359Z-B-nopersona.json | 2026-12-26T11:51:20.361Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 1 | 0 | 444 | 0.978 | 0.893 |
| B | 2026-12-26T11-51-38-061Z-B.json | 2026-12-26T11:51:38.063Z | deepseek-flash | deepseek-v4-pro | 32 | 1 | 0 | 0 | 0 | 471 | 0.978 | 0.944 |
| B-nocontext | 2026-12-26T11-55-01-783Z-B-nocontext.json | 2026-12-26T11:55:01.784Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 404 | 0.978 | 0.893 |
| A | 2026-12-26T11-55-54-419Z-A.json | 2026-12-26T11:55:54.420Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 251 | 0.406 | 0.560 |
| B' | 2026-12-26T11-56-15-496Z-Bp.json | 2026-12-26T11:56:15.497Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 291 | 0.422 | 0.533 |
| B | 2026-12-26T11-56-16-701Z-B.json | 2026-12-26T11:56:16.703Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 450 | 0.944 | 0.869 |
| B-nopersona | 2026-12-26T12-02-11-643Z-B-nopersona.json | 2026-12-26T12:02:11.644Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 1 | 0 | 424 | 0.978 | 0.979 |
| B-nocontext | 2026-12-26T12-03-15-615Z-B-nocontext.json | 2026-12-26T12:03:15.617Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 1 | 0 | 439 | 0.978 | 0.929 |
| B-nopersona | 2026-12-26T12-04-03-543Z-B-nopersona.json | 2026-12-26T12:04:03.544Z | deepseek-flash | deepseek-v4-pro | 32 | 0 | 0 | 0 | 0 | 460 | 0.978 | 0.976 |
| B-nocontext | 2026-12-26T12-08-49-811Z-B-nocontext.json | 2026-12-26T12:08:49.812Z | deepseek-flash | deepseek-v4-pro | 32 | 1 | 0 | 0 | 0 | 496 | 0.978 | 0.957 |

## main3 and all meaning per group (mean, sd, range, per run)
- B: main3 0.956 sd 0.019 range 0.033 [0.944, 0.978, 0.944]; all 0.908 sd 0.038 [0.911, 0.944, 0.869]
- B': main3 0.485 sd 0.114 range 0.200 [0.417, 0.617, 0.422]; all 0.584 sd 0.070 [0.557, 0.664, 0.533]
- A: main3 0.360 sd 0.040 range 0.071 [0.339, 0.335, 0.406]; all 0.542 sd 0.031 [0.560, 0.506, 0.560]
- B-nopersona: main3 0.978 sd 0.000 range 0.000 [0.978, 0.978, 0.978]; all 0.949 sd 0.049 [0.893, 0.979, 0.976]
- B-nocontext: main3 0.978 sd 0.000 range 0.000 [0.978, 0.978, 0.978]; all 0.926 sd 0.032 [0.893, 0.929, 0.957]

## category × check (mean over runs ± sd, [range], n_cases)
| cat | check | B | B' | A | B-nopersona | B-nocontext |
|---|---|---|---|---|---|---|
| honorific | presend_warning | 0.33 ±0.58 [1.00] (1) | – | – | 0.67 ±0.58 [1.00] (1) | 1.00 ±0.00 [0.00] (1) |
| honorific | register | 1.00 ±0.00 [0.00] (5) | 0.80 ±0.00 [0.00] (5) | 0.78 ±0.03 [0.05] (5) | 1.00 ±0.00 [0.00] (5) | 1.00 ±0.00 [0.00] (5) |
| honorific | meaning | 1.00 ±0.00 [0.00] (5) | 0.71 ±0.04 [0.08] (5) | 0.46 ±0.12 [0.23] (5) | 1.00 ±0.00 [0.00] (5) | 1.00 ±0.00 [0.00] (5) |
| term | annotation_recall | 1.00 ±0.00 [0.00] (1) | 0.00 ±0.00 [0.00] (1) | 0.00 ±0.00 [0.00] (1) | 0.83 ±0.29 [0.50] (1) | 1.00 ±0.00 [0.00] (1) |
| term | glossary | 0.66 ±0.07 [0.13] (5) | 0.00 ±0.00 [0.00] (5) | 0.00 ±0.00 [0.00] (5) | 0.62 ±0.02 [0.03] (5) | 0.46 ±0.07 [0.13] (5) |
| term | meaning | 0.93 ±0.00 [0.00] (5) | 0.31 ±0.16 [0.30] (5) | 0.29 ±0.07 [0.13] (5) | 0.93 ±0.00 [0.00] (5) | 0.93 ±0.00 [0.00] (5) |
| implicature | annotation_recall | 0.93 ±0.12 [0.20] (5) | 0.00 ±0.00 [0.00] (5) | 0.00 ±0.00 [0.00] (5) | 1.00 ±0.00 [0.00] (5) | 1.00 ±0.00 [0.00] (5) |
| implicature | meaning | 0.93 ±0.06 [0.10] (5) | 0.43 ±0.15 [0.30] (5) | 0.33 ±0.12 [0.20] (5) | 1.00 ±0.00 [0.00] (5) | 1.00 ±0.00 [0.00] (5) |
| implicature | multiple_readings | 1.00 ±0.00 [0.00] (3) | 0.00 ±0.00 [0.00] (3) | 0.00 ±0.00 [0.00] (3) | 1.00 ±0.00 [0.00] (3) | 1.00 ±0.00 [0.00] (3) |
| voice_disfluency | must_remove | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) |
| voice_disfluency | must_keep | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) | 1.00 ±0.00 [0.00] (4) |
| tone | presend_warning | 1.00 ±0.00 [0.00] (1) | – | – | 1.00 ±0.00 [0.00] (1) | 0.00 ±0.00 [0.00] (1) |
| tone | meaning | 0.83 ±0.29 [0.50] (2) | 0.75 ±0.00 [0.00] (2) | 0.75 ±0.00 [0.00] (2) | 1.00 ±0.00 [0.00] (2) | 1.00 ±0.00 [0.00] (2) |
| tone | annotation_recall | 1.00 ±0.00 [0.00] (1) | 0.00 ±0.00 [0.00] (1) | 0.00 ±0.00 [0.00] (1) | 1.00 ±0.00 [0.00] (1) | 1.00 ±0.00 [0.00] (1) |
| presend_risk | presend_warning | 1.00 ±0.00 [0.00] (2) | – | – | 1.00 ±0.00 [0.00] (2) | 1.00 ±0.00 [0.00] (2) |
| presend_risk | meaning | 0.75 ±0.00 [0.00] (2) | 0.92 ±0.14 [0.25] (2) | 0.92 ±0.14 [0.25] (2) | 0.92 ±0.14 [0.25] (2) | 1.00 ±0.00 [0.00] (2) |
| misunderstanding | misunderstanding | 1.00 ±0.00 [0.00] (3) | 0.33 ±0.00 [0.00] (3) | 0.33 ±0.00 [0.00] (3) | 1.00 ±0.00 [0.00] (3) | 0.39 ±0.10 [0.17] (3) |
| misunderstanding | hint_targets | 1.00 ±0.00 [0.00] (2) | – | – | 1.00 ±0.00 [0.00] (2) | 0.00 ±0.00 [0.00] (2) |
| misunderstanding | meaning | 0.72 ±0.10 [0.17] (3) | 0.67 ±0.00 [0.00] (3) | 0.83 ±0.17 [0.33] (3) | 0.89 ±0.19 [0.33] (3) | 0.78 ±0.25 [0.50] (3) |
| culture | annotation_recall | 1.00 ±0.00 [0.00] (2) | 0.00 ±0.00 [0.00] (2) | 0.00 ±0.00 [0.00] (2) | 0.83 ±0.29 [0.50] (2) | 1.00 ±0.00 [0.00] (2) |
| culture | meaning | 0.89 ±0.05 [0.08] (2) | 0.39 ±0.05 [0.08] (2) | 0.50 ±0.14 [0.25] (2) | 0.75 ±0.30 [0.58] (2) | 0.89 ±0.05 [0.08] (2) |
| slang | presend_warning | 1.00 ±0.00 [0.00] (1) | – | – | 1.00 ±0.00 [0.00] (1) | 1.00 ±0.00 [0.00] (1) |
| slang | annotation_recall | 1.00 ±0.00 [0.00] (4) | 0.00 ±0.00 [0.00] (4) | 0.00 ±0.00 [0.00] (4) | 0.92 ±0.14 [0.25] (4) | 0.83 ±0.14 [0.25] (4) |
| slang | meaning | 1.00 ±0.00 [0.00] (4) | 0.73 ±0.04 [0.06] (4) | 0.73 ±0.07 [0.13] (4) | 0.98 ±0.04 [0.06] (4) | 0.79 ±0.07 [0.13] (4) |

## overall checks
| presend_warning | 0.85 ±0.13 (5) | – | – | 0.93 ±0.12 (5) | 0.80 ±0.00 (5) |
| annotation_recall | 0.97 ±0.04 (13) | 0.00 ±0.00 (13) | 0.00 ±0.00 (13) | 0.94 ±0.06 (13) | 0.95 ±0.04 (13) |
| meaning | 0.91 ±0.04 (28) | 0.58 ±0.07 (28) | 0.54 ±0.03 (28) | 0.95 ±0.05 (28) | 0.93 ±0.03 (28) |
| glossary | 0.66 ±0.07 (5) | 0.00 ±0.00 (5) | 0.00 ±0.00 (5) | 0.62 ±0.02 (5) | 0.46 ±0.07 (5) |
| register | 1.00 ±0.00 (5) | 0.80 ±0.00 (5) | 0.78 ±0.03 (5) | 1.00 ±0.00 (5) | 1.00 ±0.00 (5) |
| multiple_readings | 1.00 ±0.00 (3) | 0.00 ±0.00 (3) | 0.00 ±0.00 (3) | 1.00 ±0.00 (3) | 1.00 ±0.00 (3) |
| misunderstanding | 1.00 ±0.00 (3) | 0.33 ±0.00 (3) | 0.33 ±0.00 (3) | 1.00 ±0.00 (3) | 0.39 ±0.10 (3) |
| hint_targets | 1.00 ±0.00 (2) | – | – | 1.00 ±0.00 (2) | 0.00 ±0.00 (2) |
| must_remove | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) |
| must_keep | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) | 1.00 ±0.00 (4) |

## paired tests
- B vs B': units n=40 mean 0.906 vs 0.642; sign +20/-4/=16 p=1.544e-3; wilcoxon n=24 W+=275 W-=25 p=1.010e-4
  cases n=28: sign +19/-3/=6 p=8.554e-4; wilcoxon p=2.451e-4
  main3 units n=22: sign +14/-0/=8 p=1.221e-4; wilcoxon p=1.221e-4
- B vs A: units n=40 mean 0.906 vs 0.581; sign +22/-5/=13 p=1.514e-3; wilcoxon n=27 W+=349.5 W-=28.5 p=2.131e-5
  cases n=28: sign +19/-5/=4 p=6.611e-3; wilcoxon p=3.695e-5
  main3 units n=22: sign +17/-0/=5 p=1.526e-5; wilcoxon p=1.526e-5
- B' vs A: units n=40 mean 0.642 vs 0.581; sign +12/-6/=22 p=2.379e-1; wilcoxon n=18 W+=119 W-=52 p=1.478e-1
  cases n=28: sign +9/-6/=13 p=6.072e-1; wilcoxon p=3.944e-1
  main3 units n=22: sign +10/-2/=10 p=3.857e-2; wilcoxon p=3.369e-2
- B vs B-nopersona: units n=40 mean 0.906 vs 0.938; sign +2/-8/=30 p=1.094e-1; wilcoxon n=10 W+=12.5 W-=42.5 p=1.367e-1
  cases n=28: sign +2/-8/=18 p=1.094e-1; wilcoxon p=9.961e-2
  main3 units n=22: sign +0/-2/=20 p=5.000e-1; wilcoxon p=5.000e-1
- B vs B-nocontext: units n=40 mean 0.906 vs 0.915; sign +2/-5/=33 p=4.531e-1; wilcoxon n=7 W+=8 W-=20 p=3.594e-1
  cases n=28: sign +2/-5/=21 p=4.531e-1; wilcoxon p=3.594e-1
  main3 units n=22: sign +0/-2/=20 p=5.000e-1; wilcoxon p=5.000e-1

## subsets
- persona_cases (4: zh-en-008,zh-ko-006,zh-en-009,zh-en-010): B 1.000 ±0.000 [1.00,1.00,1.00]; B' 0.250 ±0.217 [0.13,0.50,0.13]; A 0.292 ±0.072 [0.25,0.38,0.25]; B-nopersona 1.000 ±0.000 [1.00,1.00,1.00]; B-nocontext 1.000 ±0.000 [1.00,1.00,1.00]
- context_cases (26: zh-en-001,zh-en-002,zh-en-003,zh-en-005,zh-en-006,zh-en-007,en-zh-001,en-zh-002,zh-ko-001,zh-ko-002,ko-zh-001,ko-zh-002,ja-zh-001,en-ja-mis-001,zh-en-mis-001,zh-en-neg-001,zh-en-neg-002,zh-ko-003,zh-ko-004,zh-ko-005,zh-en-008,zh-ko-006,zh-en-009,zh-en-010,ja-zh-002,ja-zh-003): B 0.901 ±0.041 [0.90,0.94,0.86]; B' 0.601 ±0.076 [0.57,0.69,0.54]; A 0.551 ±0.040 [0.58,0.51,0.56]; B-nopersona 0.958 ±0.031 [0.92,0.98,0.97]; B-nocontext 0.920 ±0.034 [0.88,0.92,0.95]

## probes
- google-probe-2026-12-26T11-56-20-566Z.json started 2026-12-26T11:56:20.566Z wall 249421ms model deepseek-flash judge deepseek-v4-pro n=22 failures {"full":[],"no_profile":[],"no_context":[],"none":[]}
  counts {"full":{"是":21,"部分":1},"no_profile":{"是":21,"部分":1},"no_context":{"是":20,"部分":2},"none":{"是":15,"部分":5,"否":2}}
  by_section {"full":{"1":{"是":6},"2":{"是":3,"部分":1},"3":{"是":3},"4":{"是":3},"5":{"是":6}},"no_profile":{"1":{"是":5,"部分":1},"2":{"是":4},"3":{"是":3},"4":{"是":3},"5":{"是":6}},"no_context":{"1":{"是":5,"部分":1},"2":{"是":4},"3":{"是":3},"4":{"是":3},"5":{"是":5,"部分":1}},"none":{"1":{"是":6},"2":{"是":3,"部分":1},"3":{"部分":2,"是":1},"4":{"是":3},"5":{"是":2,"部分":2,"否":2}}}
  {"id":"wangzong-ja","section":"1","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"wangzong-ko","section":"1","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"wangzong-price-ko","section":"1","full":"是","no_profile":"部分","no_context":"部分","none":"是"}
  {"id":"buzhang-delay-ko","section":"1","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"buzhang-doc-ko","section":"1","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"shoudao-ko","section":"1","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"kezhong-en","section":"2","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"kezhong-ko","section":"2","full":"部分","no_profile":"是","no_context":"是","none":"是"}
  {"id":"xinbao-en","section":"2","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"xianliu-en","section":"2","full":"是","no_profile":"是","no_context":"是","none":"部分"}
  {"id":"kento-zh","section":"3","full":"是","no_profile":"是","no_context":"是","none":"部分"}
  {"id":"muzukashii-zh","section":"3","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"bap-zh","section":"3","full":"是","no_profile":"是","no_context":"是","none":"部分"}
  {"id":"selfcorrect-en","section":"4","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"selfcorrect-ko","section":"4","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"ramble-en","section":"4","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"chulai-ko","section":"5","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"chulai2-ko","section":"5","full":"是","no_profile":"是","no_context":"是","none":"是"}
  {"id":"kai-en","section":"5","full":"是","no_profile":"是","no_context":"是","none":"部分"}
  {"id":"kai-ko","section":"5","full":"是","no_profile":"是","no_context":"是","none":"部分"}
  {"id":"kai-ja","section":"5","full":"是","no_profile":"是","no_context":"部分","none":"否"}
  {"id":"da-en","section":"5","full":"是","no_profile":"是","no_context":"是","none":"否"}
- google-probe-v1-2026-12-16.json started 2026-12-16T01:46:52.830Z wall 125331ms model deepseek-flash judge deepseek-v4-pro n=22 failures {"yanwai_with_profile":[],"yanwai_no_profile":[]}
  counts {"yanwai_with_profile":{"是":20,"部分":2},"yanwai_no_profile":{"是":16,"部分":6}}
  {"id":"wangzong-ja","section":"1","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"wangzong-ko","section":"1","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"wangzong-price-ko","section":"1","yanwai_with_profile":"是","yanwai_no_profile":"部分"}
  {"id":"buzhang-delay-ko","section":"1","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"buzhang-doc-ko","section":"1","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"shoudao-ko","section":"1","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"kezhong-en","section":"2","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"kezhong-ko","section":"2","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"xinbao-en","section":"2","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"xianliu-en","section":"2","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"kento-zh","section":"3","yanwai_with_profile":"部分","yanwai_no_profile":"部分"}
  {"id":"muzukashii-zh","section":"3","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"bap-zh","section":"3","yanwai_with_profile":"部分","yanwai_no_profile":"是"}
  {"id":"selfcorrect-en","section":"4","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"selfcorrect-ko","section":"4","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"ramble-en","section":"4","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"chulai-ko","section":"5","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"chulai2-ko","section":"5","yanwai_with_profile":"是","yanwai_no_profile":"是"}
  {"id":"kai-en","section":"5","yanwai_with_profile":"是","yanwai_no_profile":"部分"}
  {"id":"kai-ko","section":"5","yanwai_with_profile":"是","yanwai_no_profile":"部分"}
  {"id":"kai-ja","section":"5","yanwai_with_profile":"是","yanwai_no_profile":"部分"}
  {"id":"da-en","section":"5","yanwai_with_profile":"是","yanwai_no_profile":"部分"}

## judge check
{
 "meta": {
  "script": "server/scripts/judge-check.ts",
  "at": "2026-12-26T11:50:56.599Z",
  "source_report": "2026-12-16T01-51-17-134Z-B.json",
  "source_condition": "B",
  "judge_model": "deepseek-v4-pro",
  "judge_effort": "low",
  "seed": 20261226,
  "prng": "mulberry32 + Fisher–Yates shuffle over all judged meaning units in report order; first N indices, re-sorted",
  "population_units": 40,
  "n_sampled": 20,
  "n_scored": 20,
  "original_judge_prompt": "eval-offline.ts judge(): all meaning units of a case in one call, 0 / 0.5 / 1 (see that file)"
 },
 "stats": {
  "exact_agreement": 0.95,
  "cohen_kappa": 0.8666666666666665,
  "cohen_kappa_linear_weighted": 0.9056603773584906,
  "expected_agreement": 0.6250000000000001,
  "confusion_original_to_strict": {
   "1->1": 15,
   "1->0.5": 1,
   "0->0": 2,
   "0.5->0.5": 2
  },
  "mean_original": 0.85,
  "mean_strict": 0.825
 }
}
