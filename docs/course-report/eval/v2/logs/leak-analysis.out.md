## eval cases
| zh-en-001 | slang | - |  |  | units 2 |
| zh-en-002 | slang | - |  |  | units 1 |
| zh-en-003 | implicature | - |  |  | units 1 |
| zh-en-004 | culture | - |  |  | units 1 |
| zh-en-005 | tone | leaked A | "嗯" |  | units 1 |
| zh-en-006 | term | - |  |  | units 3 |
| zh-en-007 | implicature | - |  |  | units 1 |
| en-zh-001 | tone | - |  |  | units 1 |
| en-zh-002 | slang | - |  |  | units 2 |
| zh-ko-001 | honorific | - |  |  | units 1 |
| zh-ko-002 | presend_risk | - |  |  | units 1 |
| ko-zh-001 | culture | leaked B | 언제 밥 한번 |  | units 3 |
| ko-zh-002 | slang | - |  |  | units 2 |
| ja-zh-001 | implicature | - |  | borderline | units 1 |
| en-ja-mis-001 | misunderstanding | - |  |  | units 1 |
| zh-en-mis-001 | misunderstanding | - |  |  | units 1 |
| zh-en-neg-001 | misunderstanding | - |  |  | units 1 |
| zh-en-neg-002 | presend_risk | - |  |  | units 1 |
| voice-zh-001 | voice_disfluency | leaked A | 三点，不对，四点, 嗯, 啊, 呃, 那个, 就是说 |  | units 2 (voice) |
| voice-zh-002 | voice_disfluency | leaked A | 嗯, 啊, 呃, 那个, 就是说 |  | units 2 (voice) |
| zh-ja-001 | honorific | leaked A | 王总 |  | units 2 |
| zh-ko-003 | honorific | leaked A | 王总 |  | units 3 |
| zh-ko-004 | honorific | leaked A | 部长 |  | units 2 |
| zh-ko-005 | honorific | leaked A | 收到 |  | units 1 |
| zh-en-008 | term | leaked A | 克重 |  | units 1 |
| zh-ko-006 | term | leaked A | 克重 |  | units 1 |
| zh-en-009 | term | leaked A | 信保 |  | units 2 |
| zh-en-010 | term | leaked A | 链接被限流 |  | units 1 |
| ja-zh-002 | implicature | leaked A | 前向きに検討させていただきます |  | units 1 |
| ja-zh-003 | implicature | leaked A | ちょっと難しいですね |  | units 1 |
| voice-zh-003 | voice_disfluency | - |  | borderline | units 1 (voice) |
| voice-zh-004 | voice_disfluency | leaked A | 嗯, 啊, 呃, 那个, 就是说 |  | units 2 (voice) |

## eval split strict: leaked 12 cases / 19 units; not leaked 16 / 21
  leaked ids zh-en-005,ko-zh-001,zh-ja-001,zh-ko-003,zh-ko-004,zh-ko-005,zh-en-008,zh-ko-006,zh-en-009,zh-en-010,ja-zh-002,ja-zh-003
  not-leaked ids zh-en-001,zh-en-002,zh-en-003,zh-en-004,zh-en-006,zh-en-007,en-zh-001,en-zh-002,zh-ko-001,zh-ko-002,ko-zh-002,ja-zh-001,en-ja-mis-001,zh-en-mis-001,zh-en-neg-001,zh-en-neg-002
  paired leaked B vs B': units 19 sign +11/-1/=7 p=6.348e-3 wilcoxon n=12 p=3.906e-3
  paired leaked B vs A: units 19 sign +13/-1/=5 p=1.831e-3 wilcoxon n=14 p=2.441e-3
  paired not_leaked B vs B': units 21 sign +9/-3/=9 p=1.460e-1 wilcoxon n=12 p=2.148e-2
  paired not_leaked B vs A: units 21 sign +9/-4/=8 p=2.668e-1 wilcoxon n=13 p=1.025e-2
  B: leaked case 0.967±0.032 unit 0.956 [0.986,0.985,0.931] | not leaked case 0.865±0.048 unit 0.865 [0.854,0.917,0.823] (runs 3)
  B': leaked case 0.547±0.111 unit 0.635 [0.493,0.674,0.472] | not leaked case 0.613±0.040 unit 0.659 [0.604,0.656,0.578] (runs 3)
  A: leaked case 0.426±0.049 unit 0.519 [0.382,0.417,0.479] | not leaked case 0.627±0.063 unit 0.635 [0.693,0.568,0.620] (runs 3)
  B-nopersona: leaked case 0.986±0.014 unit 0.974 [0.986,1.000,0.972] | not leaked case 0.922±0.086 unit 0.905 [0.823,0.964,0.979] (runs 3)
  B-nocontext: leaked case 0.981±0.008 unit 0.965 [0.986,0.986,0.972] | not leaked case 0.884±0.061 unit 0.880 [0.823,0.885,0.944] (runs 3)

## eval split tierA_only: leaked 11 cases / 16 units; not leaked 17 / 24
  leaked ids zh-en-005,zh-ja-001,zh-ko-003,zh-ko-004,zh-ko-005,zh-en-008,zh-ko-006,zh-en-009,zh-en-010,ja-zh-002,ja-zh-003
  not-leaked ids zh-en-001,zh-en-002,zh-en-003,zh-en-004,zh-en-006,zh-en-007,en-zh-001,en-zh-002,zh-ko-001,zh-ko-002,ko-zh-001,ko-zh-002,ja-zh-001,en-ja-mis-001,zh-en-mis-001,zh-en-neg-001,zh-en-neg-002
  paired leaked B vs B': units 16 sign +10/-0/=6 p=1.953e-3 wilcoxon n=10 p=1.953e-3
  paired leaked B vs A: units 16 sign +12/-0/=4 p=4.883e-4 wilcoxon n=12 p=4.883e-4
  paired not_leaked B vs B': units 24 sign +10/-4/=10 p=1.796e-1 wilcoxon n=14 p=3.015e-2
  paired not_leaked B vs A: units 24 sign +10/-5/=9 p=3.018e-1 wilcoxon n=15 p=2.728e-2
  B: leaked case 0.985±0.026 unit 0.990 [1.000,1.000,0.955] | not leaked case 0.859±0.049 unit 0.854 [0.853,0.912,0.814] (runs 3)
  B': leaked case 0.526±0.130 unit 0.609 [0.462,0.675,0.439] | not leaked case 0.623±0.032 unit 0.674 [0.618,0.657,0.593] (runs 3)
  A: leaked case 0.388±0.054 unit 0.456 [0.341,0.375,0.447] | not leaked case 0.639±0.059 unit 0.660 [0.701,0.583,0.632] (runs 3)
  B-nopersona: leaked case 1.000±0.000 unit 1.000 [1.000,1.000,1.000] | not leaked case 0.917±0.081 unit 0.896 [0.824,0.966,0.961] (runs 3)
  B-nocontext: leaked case 1.000±0.000 unit 1.000 [1.000,1.000,1.000] | not leaked case 0.878±0.052 unit 0.867 [0.824,0.882,0.927] (runs 3)

## eval split strict_plus_borderline: leaked 13 cases / 20 units; not leaked 15 / 20
  leaked ids zh-en-005,ko-zh-001,ja-zh-001,zh-ja-001,zh-ko-003,zh-ko-004,zh-ko-005,zh-en-008,zh-ko-006,zh-en-009,zh-en-010,ja-zh-002,ja-zh-003
  not-leaked ids zh-en-001,zh-en-002,zh-en-003,zh-en-004,zh-en-006,zh-en-007,en-zh-001,en-zh-002,zh-ko-001,zh-ko-002,ko-zh-002,en-ja-mis-001,zh-en-mis-001,zh-en-neg-001,zh-en-neg-002
  paired leaked B vs B': units 20 sign +12/-1/=7 p=3.418e-3 wilcoxon n=13 p=1.953e-3
  paired leaked B vs A: units 20 sign +14/-1/=5 p=9.766e-4 wilcoxon n=15 p=1.587e-3
  paired not_leaked B vs B': units 20 sign +8/-3/=9 p=2.266e-1 wilcoxon n=11 p=4.492e-2
  paired not_leaked B vs A: units 20 sign +8/-4/=8 p=3.877e-1 wilcoxon n=12 p=1.953e-2
  B: leaked case 0.970±0.029 unit 0.958 [0.987,0.986,0.936] | not leaked case 0.856±0.051 unit 0.858 [0.844,0.911,0.811] (runs 3)
  B': leaked case 0.543±0.102 unit 0.629 [0.494,0.660,0.474] | not leaked case 0.620±0.042 unit 0.667 [0.611,0.667,0.583] (runs 3)
  A: leaked case 0.432±0.045 unit 0.518 [0.391,0.424,0.481] | not leaked case 0.635±0.067 unit 0.642 [0.706,0.572,0.628] (runs 3)
  B-nopersona: leaked case 0.987±0.013 unit 0.975 [0.987,1.000,0.974] | not leaked case 0.917±0.092 unit 0.900 [0.811,0.961,0.978] (runs 3)
  B-nocontext: leaked case 0.983±0.007 unit 0.967 [0.987,0.987,0.974] | not leaked case 0.876±0.065 unit 0.874 [0.811,0.878,0.940] (runs 3)

## probe items
| wangzong-ja | §1 | leaked A | 王总 |  |
| wangzong-ko | §1 | leaked A | 王总 |  |
| wangzong-price-ko | §1 | leaked A | 王总 |  |
| buzhang-delay-ko | §1 | leaked A | 部长 |  |
| buzhang-doc-ko | §1 | leaked A | 部长 |  |
| shoudao-ko | §1 | leaked A | 收到 |  |
| kezhong-en | §2 | leaked A | 克重 |  |
| kezhong-ko | §2 | leaked A | 克重 |  |
| xinbao-en | §2 | leaked A | 信保 |  |
| xianliu-en | §2 | leaked A | 链接被限流 |  |
| kento-zh | §3 | leaked A | 前向きに検討させていただきます |  |
| muzukashii-zh | §3 | leaked A | ちょっと難しいですね |  |
| bap-zh | §3 | - |  | borderline |
| selfcorrect-en | §4 | - |  | borderline |
| selfcorrect-ko | §4 | - |  | borderline |
| ramble-en | §4 | leaked A | 嗯, 啊, 呃, 那个, 就是说 |  |
| chulai-ko | §5 | leaked A | 出来了没 |  |
| chulai2-ko | §5 | leaked A | 出来了没 |  |
| kai-en | §5 | leaked A | 那个开了没 |  |
| kai-ko | §5 | leaked A | 那个开了没 |  |
| kai-ja | §5 | leaked A | 那个开了没 |  |
| da-en | §5 | leaked B | 你打了没 |  |

## probe google-probe-2026-12-26T11-56-20-566Z.json
  strict: leaked n=19 {"full":{"是":18,"部分":1},"no_profile":{"是":18,"部分":1},"no_context":{"是":17,"部分":2},"none":{"是":13,"部分":4,"否":2}} | not leaked n=3 {"full":{"是":3},"no_profile":{"是":3},"no_context":{"是":3},"none":{"部分":1,"是":2}} ids bap-zh,selfcorrect-en,selfcorrect-ko
  tierA_only: leaked n=18 {"full":{"是":17,"部分":1},"no_profile":{"是":17,"部分":1},"no_context":{"是":16,"部分":2},"none":{"是":13,"部分":4,"否":1}} | not leaked n=4 {"full":{"是":4},"no_profile":{"是":4},"no_context":{"是":4},"none":{"部分":1,"是":2,"否":1}} ids bap-zh,selfcorrect-en,selfcorrect-ko,da-en
  strict_plus_borderline: leaked n=22 {"full":{"是":21,"部分":1},"no_profile":{"是":21,"部分":1},"no_context":{"是":20,"部分":2},"none":{"是":15,"部分":5,"否":2}} | not leaked n=0 {"full":{},"no_profile":{},"no_context":{},"none":{}} ids 

## probe google-probe-v1-2026-12-16.json
  strict: leaked n=19 {"yanwai_with_profile":{"是":18,"部分":1},"yanwai_no_profile":{"是":13,"部分":6}} | not leaked n=3 {"yanwai_with_profile":{"部分":1,"是":2},"yanwai_no_profile":{"是":3}} ids bap-zh,selfcorrect-en,selfcorrect-ko
  tierA_only: leaked n=18 {"yanwai_with_profile":{"是":17,"部分":1},"yanwai_no_profile":{"是":13,"部分":5}} | not leaked n=4 {"yanwai_with_profile":{"部分":1,"是":3},"yanwai_no_profile":{"是":3,"部分":1}} ids bap-zh,selfcorrect-en,selfcorrect-ko,da-en
  strict_plus_borderline: leaked n=22 {"yanwai_with_profile":{"是":20,"部分":2},"yanwai_no_profile":{"是":16,"部分":6}} | not leaked n=0 {"yanwai_with_profile":{},"yanwai_no_profile":{}} ids 
