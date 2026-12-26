## runs
| key | file | at | model | judge | n | errors | null | fallback | judge_missing | sum_case_s | main3 | all_meaning |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A | 2026-12-26T12-41-39-763Z-A-heldout-cases.json | 2026-12-26T12:41:39.765Z | deepseek-flash | deepseek-v4-pro | 24 | 0 | 0 | 0 | 0 | 222 | 0.653 | 0.677 |
| B | 2026-12-26T12-44-05-755Z-B-heldout-cases.json | 2026-12-26T12:44:05.756Z | deepseek-flash | deepseek-v4-pro | 24 | 0 | 0 | 0 | 0 | 374 | 0.972 | 0.979 |
| B-nocontext | 2026-12-26T12-44-38-518Z-B-nocontext-heldout-cases.json | 2026-12-26T12:44:38.520Z | deepseek-flash | deepseek-v4-pro | 24 | 0 | 0 | 1 | 0 | 394 | 0.931 | 0.948 |
| B-nopersona | 2026-12-26T12-44-45-423Z-B-nopersona-heldout-cases.json | 2026-12-26T12:44:45.425Z | deepseek-flash | deepseek-v4-pro | 24 | 0 | 3 | 0 | 0 | 404 | 0.958 | 0.964 |

## main3 and all meaning per group (mean, sd, range, per run)
- B: main3 0.972 sd – range 0.000 [0.972]; all 0.979 sd – [0.979]
- A: main3 0.653 sd – range 0.000 [0.653]; all 0.677 sd – [0.677]
- B-nopersona: main3 0.958 sd – range 0.000 [0.958]; all 0.964 sd – [0.964]
- B-nocontext: main3 0.931 sd – range 0.000 [0.931]; all 0.948 sd – [0.948]

## category × check (mean over runs ± sd, [range], n_cases)
| cat | check | B | A | B-nopersona | B-nocontext |
|---|---|---|---|---|---|
| honorific | register | 0.67 ±– [0.00] (3) | 0.67 ±– [0.00] (3) | 0.67 ±– [0.00] (3) | 0.67 ±– [0.00] (3) |
| honorific | meaning | 1.00 ±– [0.00] (6) | 0.83 ±– [0.00] (6) | 0.96 ±– [0.00] (6) | 0.88 ±– [0.00] (6) |
| term | glossary | 0.92 ±– [0.00] (6) | 0.00 ±– [0.00] (6) | 1.00 ±– [0.00] (6) | 0.83 ±– [0.00] (6) |
| term | meaning | 1.00 ±– [0.00] (6) | 0.63 ±– [0.00] (6) | 0.92 ±– [0.00] (6) | 1.00 ±– [0.00] (6) |
| implicature | annotation_recall | 1.00 ±– [0.00] (6) | 0.00 ±– [0.00] (6) | 1.00 ±– [0.00] (6) | 1.00 ±– [0.00] (6) |
| implicature | multiple_readings | 1.00 ±– [0.00] (6) | 0.00 ±– [0.00] (6) | 1.00 ±– [0.00] (6) | 1.00 ±– [0.00] (6) |
| implicature | meaning | 0.92 ±– [0.00] (6) | 0.50 ±– [0.00] (6) | 1.00 ±– [0.00] (6) | 0.92 ±– [0.00] (6) |
| ellipsis | meaning | 1.00 ±– [0.00] (6) | 0.75 ±– [0.00] (6) | 1.00 ±– [0.00] (3) | 1.00 ±– [0.00] (6) |

## overall checks
| register | 0.67 ±– (3) | 0.67 ±– (3) | 0.67 ±– (3) | 0.67 ±– (3) |
| meaning | 0.98 ±– (24) | 0.68 ±– (24) | 0.96 ±– (21) | 0.95 ±– (24) |
| glossary | 0.92 ±– (6) | 0.00 ±– (6) | 1.00 ±– (6) | 0.83 ±– (6) |
| annotation_recall | 1.00 ±– (6) | 0.00 ±– (6) | 1.00 ±– (6) | 1.00 ±– (6) |
| multiple_readings | 1.00 ±– (6) | 0.00 ±– (6) | 1.00 ±– (6) | 1.00 ±– (6) |

## paired tests
- B vs A: units n=31 mean 0.984 vs 0.694; sign +13/-0/=18 p=2.441e-4; wilcoxon n=13 W+=91 W-=0 p=2.441e-4
  cases n=24: sign +12/-0/=12 p=4.883e-4; wilcoxon p=4.883e-4
  [honorific] units n=12 mean 1.000 vs 0.833 sign +3/-0/=9 p=2.500e-1 wil p=2.500e-1 | cases n=6 sign +3/-0/=3 p=2.500e-1 wil p=2.500e-1
  [term] units n=7 mean 1.000 vs 0.571 sign +4/-0/=3 p=1.250e-1 wil p=1.250e-1 | cases n=6 sign +3/-0/=3 p=2.500e-1 wil p=2.500e-1
  [implicature] units n=6 mean 0.917 vs 0.500 sign +4/-0/=2 p=1.250e-1 wil p=1.250e-1 | cases n=6 sign +4/-0/=2 p=1.250e-1 wil p=1.250e-1
  [ellipsis] units n=6 mean 1.000 vs 0.750 sign +2/-0/=4 p=5.000e-1 wil p=5.000e-1 | cases n=6 sign +2/-0/=4 p=5.000e-1 wil p=5.000e-1
  main3 units n=25: sign +11/-0/=14 p=9.766e-4; wilcoxon p=9.766e-4
- B vs B-nopersona: units n=28 mean 0.982 vs 0.964; sign +2/-1/=25 p=1.000e+0; wilcoxon n=3 W+=4 W-=2 p=1.000e+0
  cases n=21: sign +2/-1/=18 p=1.000e+0; wilcoxon p=1.000e+0
  [honorific] units n=12 mean 1.000 vs 0.958 sign +1/-0/=11 p=1.000e+0 wil p=1.000e+0 | cases n=6 sign +1/-0/=5 p=1.000e+0 wil p=1.000e+0
  [term] units n=7 mean 1.000 vs 0.929 sign +1/-0/=6 p=1.000e+0 wil p=1.000e+0 | cases n=6 sign +1/-0/=5 p=1.000e+0 wil p=1.000e+0
  [implicature] units n=6 mean 0.917 vs 1.000 sign +0/-1/=5 p=1.000e+0 wil p=1.000e+0 | cases n=6 sign +0/-1/=5 p=1.000e+0 wil p=1.000e+0
  [ellipsis] units n=3 mean 1.000 vs 1.000 sign +0/-0/=3 p=1.000e+0 wil p=1.000e+0 | cases n=3 sign +0/-0/=3 p=1.000e+0 wil p=1.000e+0
  main3 units n=25: sign +2/-1/=22 p=1.000e+0; wilcoxon p=1.000e+0
- B vs B-nocontext: units n=31 mean 0.984 vs 0.935; sign +2/-0/=29 p=5.000e-1; wilcoxon n=2 W+=3 W-=0 p=5.000e-1
  cases n=24: sign +2/-0/=22 p=5.000e-1; wilcoxon p=5.000e-1
  [honorific] units n=12 mean 1.000 vs 0.875 sign +2/-0/=10 p=5.000e-1 wil p=5.000e-1 | cases n=6 sign +2/-0/=4 p=5.000e-1 wil p=5.000e-1
  [term] units n=7 mean 1.000 vs 1.000 sign +0/-0/=7 p=1.000e+0 wil p=1.000e+0 | cases n=6 sign +0/-0/=6 p=1.000e+0 wil p=1.000e+0
  [implicature] units n=6 mean 0.917 vs 0.917 sign +0/-0/=6 p=1.000e+0 wil p=1.000e+0 | cases n=6 sign +0/-0/=6 p=1.000e+0 wil p=1.000e+0
  [ellipsis] units n=6 mean 1.000 vs 1.000 sign +0/-0/=6 p=1.000e+0 wil p=1.000e+0 | cases n=6 sign +0/-0/=6 p=1.000e+0 wil p=1.000e+0
  main3 units n=25: sign +2/-0/=23 p=5.000e-1; wilcoxon p=5.000e-1

## subsets
- persona_cases (6: ho-term-01,ho-term-02,ho-term-03,ho-term-04,ho-term-05,ho-term-06): B 1.000 ±– [1.00]; A 0.625 ±– [0.63]; B-nopersona 0.917 ±– [0.92]; B-nocontext 1.000 ±– [1.00]
- context_cases (24: ho-hon-01,ho-hon-02,ho-hon-03,ho-hon-04,ho-hon-05,ho-hon-06,ho-term-01,ho-term-02,ho-term-03,ho-term-04,ho-term-05,ho-term-06,ho-imp-01,ho-imp-02,ho-imp-03,ho-imp-04,ho-imp-05,ho-imp-06,ho-ell-01,ho-ell-02,ho-ell-03,ho-ell-04,ho-ell-05,ho-ell-06): B 0.979 ±– [0.98]; A 0.677 ±– [0.68]; B-nopersona 0.964 ±– [0.96]; B-nocontext 0.948 ±– [0.95]

## probes
